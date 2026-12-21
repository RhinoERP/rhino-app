BEGIN;

-- Retentions belong to the collection that settles the receivable. Keep the
-- amount received available independently for cash-flow reporting and checks.
CREATE OR REPLACE FUNCTION public.receivable_withholding_total(p_items jsonb)
RETURNS numeric LANGUAGE plpgsql IMMUTABLE STRICT SET search_path = '' AS $$
DECLARE
  item jsonb;
  total numeric := 0;
  item_amount numeric;
BEGIN
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) > 100 THEN
    RAISE EXCEPTION 'Retenciones inválidas';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    IF jsonb_typeof(item) <> 'object'
       OR coalesce(item->>'type', '') NOT IN ('ganancias', 'iva', 'iibb', 'seguridad_social')
       OR jsonb_typeof(item->'amount') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'Tipo o importe de retención inválido';
    END IF;
    item_amount := (item->>'amount')::numeric;
    IF item_amount <= 0 OR item_amount > 999999999999.99 OR item_amount <> trunc(item_amount, 2) THEN
      RAISE EXCEPTION 'Importe de retención inválido';
    END IF;
    total := total + item_amount;
  END LOOP;
  RETURN total;
END;
$$;

ALTER TABLE public.receivable_payments
  ADD COLUMN IF NOT EXISTS withholdings jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS withholding_total numeric(16,2) NOT NULL DEFAULT 0,
  ADD CONSTRAINT receivable_payment_withholdings_match CHECK (withholding_total = public.receivable_withholding_total(withholdings));

-- Some installations use a strict-positive check on the historical cash
-- amount. Permit zero only when the payment actually carries retentions.
DO $$
DECLARE old_check record;
BEGIN
  FOR old_check IN SELECT conname, pg_get_expr(conbin, conrelid) AS expression
    FROM pg_constraint WHERE conrelid = 'public.receivable_payments'::regclass AND contype = 'c'
  LOOP
    IF regexp_replace(old_check.expression, '[[:space:]()]', '', 'g') IN ('amount>0', 'amount>0::numeric', 'amount>0::doubleprecision') THEN
      EXECUTE format('ALTER TABLE public.receivable_payments DROP CONSTRAINT %I', old_check.conname);
      EXECUTE format('ALTER TABLE public.receivable_payments ADD CONSTRAINT %I CHECK (amount > 0 OR (amount = 0 AND withholding_total > 0))', old_check.conname);
    END IF;
  END LOOP;
END $$;

-- Keep the new settlement details and the balance transaction together. The
-- existing flows can still update receipt links and accounting references.
CREATE OR REPLACE FUNCTION public.guard_receivable_withholding_mutation()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  relevant boolean;
  payment_id uuid;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon', 'service_role') THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF TG_OP = 'INSERT' THEN
    relevant := NEW.withholding_total > 0;
    payment_id := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    relevant := OLD.withholding_total > 0;
    payment_id := OLD.id;
  ELSE
    relevant := (OLD.withholding_total > 0 OR NEW.withholding_total > 0) AND
      (to_jsonb(OLD) - ARRAY['receipt_number','receipt_pdf_url','accounting_informal_entry_id','accounting_journal_entry_id']) IS DISTINCT FROM
      (to_jsonb(NEW) - ARRAY['receipt_number','receipt_pdf_url','accounting_informal_entry_id','accounting_journal_entry_id']);
    payment_id := OLD.id;
  END IF;
  IF relevant AND current_setting('rhino.withholding_mutation', true) IS DISTINCT FROM payment_id::text THEN
    RAISE EXCEPTION 'Gestioná las retenciones desde el flujo de cobranzas' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;
CREATE TRIGGER guard_receivable_withholding_mutation BEFORE INSERT OR UPDATE OR DELETE ON public.receivable_payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_receivable_withholding_mutation();

-- Serialize mutations involving retentions on the receivable row. Existing
-- collections permissions and RLS remain in force (SECURITY INVOKER).
CREATE OR REPLACE FUNCTION public.mutate_receivable_withholding_payment(
  p_org_id uuid, p_account_id uuid, p_payment_id uuid, p_action text,
  p_payment jsonb DEFAULT '{}'::jsonb,
  p_credit_ids uuid[] DEFAULT ARRAY[]::uuid[],
  p_expected_pending numeric DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  account_row public.accounts_receivable%ROWTYPE;
  payment_row public.receivable_payments%ROWTYPE;
  items jsonb := coalesce(p_payment->'withholdings', '[]'::jsonb);
  withheld numeric := public.receivable_withholding_total(items);
  cash_amount numeric := coalesce((p_payment->>'amount')::numeric, 0);
  credit_amount numeric := 0;
  credit_count integer := 0;
  available numeric;
  new_pending numeric;
  new_status public.receivable_status;
BEGIN
  IF (p_action = 'rollback' AND current_user <> 'service_role')
     OR (p_action <> 'rollback' AND (auth.uid() IS NULL OR NOT coalesce(public.user_has_org_permission('collections.manage', p_org_id), false))) THEN
    RAISE EXCEPTION 'Sin permisos para gestionar cobranzas' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO account_row FROM public.accounts_receivable
  WHERE id = p_account_id AND organization_id = p_org_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cuenta por cobrar no encontrada'; END IF;
  PERFORM set_config('rhino.withholding_mutation', p_payment_id::text, true);

  IF p_action = 'create' THEN
    IF withheld + cash_amount <= 0 OR cash_amount < 0 OR coalesce(p_payment->>'currency', '') <> account_row.currency THEN
      RAISE EXCEPTION 'Importes o moneda inválidos';
    END IF;
    IF p_expected_pending IS DISTINCT FROM account_row.pending_balance THEN
      RAISE EXCEPTION 'El saldo cambió. Actualizá la cobranza antes de continuar';
    END IF;
    SELECT coalesce(sum(amount), 0), count(*) INTO credit_amount, credit_count
    FROM public.customer_credit_applications
    WHERE id = ANY(p_credit_ids) AND organization_id = p_org_id
      AND account_receivable_id = p_account_id AND customer_id = account_row.customer_id
      AND receivable_payment_id IS NULL;
    IF credit_count <> cardinality(p_credit_ids) THEN RAISE EXCEPTION 'Créditos inválidos'; END IF;
    IF cash_amount + withheld + credit_amount > account_row.pending_balance THEN
      RAISE EXCEPTION 'La cobranza y las retenciones superan el saldo pendiente';
    END IF;
    INSERT INTO public.receivable_payments (
      id, organization_id, account_receivable_id, amount, amount_ars, currency, exchange_rate,
      payment_method, payment_date, reference_number, notes, withholdings, withholding_total, payment_group_id
    ) VALUES (
      p_payment_id, p_org_id, p_account_id, cash_amount, (p_payment->>'amount_ars')::numeric,
      account_row.currency, (p_payment->>'exchange_rate')::numeric,
      (p_payment->>'payment_method')::public.payment_method_type, (p_payment->>'payment_date')::date,
      p_payment->>'reference_number', p_payment->>'notes', items, withheld, (p_payment->>'payment_group_id')::uuid
    ) RETURNING * INTO payment_row;
    UPDATE public.customer_credit_applications SET receivable_payment_id = payment_row.id
      WHERE id = ANY(p_credit_ids) AND organization_id = p_org_id;
    new_pending := account_row.pending_balance - cash_amount - withheld - credit_amount;
  ELSE
    SELECT * INTO payment_row FROM public.receivable_payments
      WHERE id = p_payment_id AND organization_id = p_org_id AND account_receivable_id = p_account_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cobranza no encontrada'; END IF;
    IF payment_row.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'La cobranza fue anulada'; END IF;
    IF p_action <> 'rollback' AND payment_row.payment_method IN ('cheque', 'e-cheq') THEN
      RAISE EXCEPTION 'Gestioná los cheques desde Tesorería';
    END IF;
    available := account_row.pending_balance + payment_row.amount + payment_row.withholding_total;
    IF p_action = 'update' THEN
      IF cash_amount < 0 OR cash_amount + withheld <= 0 OR cash_amount + withheld > available
         OR coalesce(p_payment->>'currency', '') <> account_row.currency THEN
        RAISE EXCEPTION 'La cobranza y las retenciones superan el saldo disponible';
      END IF;
      IF p_expected_pending IS DISTINCT FROM account_row.pending_balance THEN
        RAISE EXCEPTION 'El saldo cambió. Actualizá la cobranza antes de continuar';
      END IF;
      UPDATE public.receivable_payments SET
        amount = cash_amount, amount_ars = (p_payment->>'amount_ars')::numeric,
        exchange_rate = (p_payment->>'exchange_rate')::numeric,
        currency = account_row.currency,
        payment_method = (p_payment->>'payment_method')::public.payment_method_type,
        payment_date = (p_payment->>'payment_date')::date,
        reference_number = p_payment->>'reference_number', notes = p_payment->>'notes',
        withholdings = items, withholding_total = withheld, receipt_pdf_url = NULL
      WHERE id = p_payment_id AND organization_id = p_org_id
      RETURNING * INTO payment_row;
      new_pending := available - cash_amount - withheld;
    ELSIF p_action IN ('delete', 'rollback') THEN
      IF p_action = 'rollback' THEN
        -- Rollback is reserved for a failed recording of a received cheque.
        IF payment_row.payment_method NOT IN ('cheque', 'e-cheq') OR payment_row.withholding_total <= 0
          OR payment_row.accounting_journal_entry_id IS NOT NULL THEN RAISE EXCEPTION 'Reversión inválida'; END IF;
        SELECT coalesce(sum(amount),0) INTO credit_amount FROM public.customer_credit_applications
          WHERE receivable_payment_id = payment_row.id AND organization_id = p_org_id;
      END IF;
      UPDATE public.customer_credit_applications SET receivable_payment_id = NULL
        WHERE receivable_payment_id = payment_row.id AND organization_id = p_org_id;
      DELETE FROM public.receivable_payments WHERE id = p_payment_id AND organization_id = p_org_id;
      new_pending := least(account_row.total_amount, available + credit_amount);
    ELSE
      RAISE EXCEPTION 'Operación inválida';
    END IF;
  END IF;

  new_status := CASE WHEN new_pending <= 0 THEN 'PAID'::public.receivable_status
    WHEN new_pending < account_row.total_amount THEN 'PARTIALLY_PAID'::public.receivable_status
    ELSE 'PENDING'::public.receivable_status END;
  UPDATE public.accounts_receivable SET pending_balance = new_pending, status = new_status,
    updated_at = now() WHERE id = p_account_id AND organization_id = p_org_id;
  PERFORM set_config('rhino.withholding_mutation', '', true);
  RETURN jsonb_build_object('payment', to_jsonb(payment_row), 'pendingBalance', new_pending,
    'status', CASE WHEN new_status = 'PARTIALLY_PAID' THEN 'PARTIAL' ELSE new_status::text END);
END;
$$;

REVOKE ALL ON FUNCTION public.mutate_receivable_withholding_payment(uuid,uuid,uuid,text,jsonb,uuid[],numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mutate_receivable_withholding_payment(uuid,uuid,uuid,text,jsonb,uuid[],numeric) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.register_bulk_withholding_payments(
  p_org_id uuid, p_customer_id uuid, p_group_id uuid, p_payments jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  item jsonb;
  result jsonb := '[]'::jsonb;
  mutation jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.user_has_org_permission('collections.manage', p_org_id), false) THEN
    RAISE EXCEPTION 'Sin permisos para gestionar cobranzas' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_payments) <> 'array' OR jsonb_array_length(p_payments) < 1 THEN
    RAISE EXCEPTION 'Distribución inválida';
  END IF;
  IF EXISTS (SELECT 1 FROM public.receivable_payments WHERE organization_id = p_org_id AND payment_group_id = p_group_id) THEN
    RAISE EXCEPTION 'La cobranza masiva ya fue registrada';
  END IF;
  -- Acquire locks in a repeatable order before settlement.
  FOR item IN SELECT value FROM jsonb_array_elements(p_payments) ORDER BY value->>'accountId' LOOP
    IF NOT EXISTS (SELECT 1 FROM public.accounts_receivable
      WHERE id = (item->>'accountId')::uuid AND organization_id = p_org_id AND customer_id = p_customer_id AND currency = 'ARS') THEN
      RAISE EXCEPTION 'Cuenta por cobrar inválida';
    END IF;
    mutation := public.mutate_receivable_withholding_payment(
      p_org_id, (item->>'accountId')::uuid, (item->>'paymentId')::uuid, 'create',
      (item->'payment') || jsonb_build_object('payment_group_id', p_group_id), ARRAY[]::uuid[],
      (item->>'expectedPending')::numeric);
    result := result || jsonb_build_array(mutation->'payment');
  END LOOP;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.register_bulk_withholding_payments(uuid,uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_bulk_withholding_payments(uuid,uuid,uuid,jsonb) TO authenticated;
COMMIT;
