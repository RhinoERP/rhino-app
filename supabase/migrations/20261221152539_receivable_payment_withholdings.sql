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
  ADD COLUMN IF NOT EXISTS accounting_pending boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT receivable_payment_withholdings_match CHECK (withholding_total = public.receivable_withholding_total(withholdings));

ALTER TABLE public.payable_payments ADD COLUMN IF NOT EXISTS accounting_pending boolean NOT NULL DEFAULT false;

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
    relevant := true;
    payment_id := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    relevant := OLD.withholding_total > 0;
    payment_id := OLD.id;
  ELSE
    relevant := (to_jsonb(OLD) - ARRAY['receipt_number','receipt_pdf_url','accounting_informal_entry_id','accounting_journal_entry_id']) IS DISTINCT FROM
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

-- One transaction for all collections, including ordinary payments. The locked
-- receivable and its credits are the only source used to settle the balance.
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
  credit_row public.customer_credits%ROWTYPE;
  source_credit public.customer_credits%ROWTYPE;
  items jsonb := coalesce(p_payment->'withholdings', '[]'::jsonb);
  withheld numeric := public.receivable_withholding_total(items);
  cash_amount numeric := coalesce((p_payment->>'amount')::numeric, 0);
  credit_amount numeric := coalesce((p_payment->>'credit_amount')::numeric, 0);
  supplier_scope uuid := (p_payment->>'credit_supplier_id')::uuid;
  selected_credit uuid := (p_payment->>'selected_credit_id')::uuid;
  supplier_scoped boolean;
  remaining_credit numeric;
  used_credit numeric;
  first_application boolean := true;
  available numeric;
  pending_before numeric;
  credit_generated numeric := 0;
  previous_credit numeric := 0;
  new_pending numeric;
  new_status public.receivable_status;
  method public.payment_method_type;
  rate numeric := (p_payment->>'exchange_rate')::numeric;
  cash_ars numeric;
  has_payment boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.user_has_org_permission('collections.manage', p_org_id), false) THEN
    RAISE EXCEPTION 'Sin permisos para gestionar cobranzas' USING ERRCODE = '42501';
  END IF;
  IF p_action NOT IN ('create', 'update', 'delete') OR cardinality(p_credit_ids) <> 0 THEN
    RAISE EXCEPTION 'Operación inválida';
  END IF;
  SELECT * INTO account_row FROM public.accounts_receivable
    WHERE id = p_account_id AND organization_id = p_org_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cuenta por cobrar no encontrada'; END IF;
  pending_before := trunc(account_row.pending_balance, 2);
  PERFORM set_config('rhino.withholding_mutation', p_payment_id::text, true);

  IF p_action IN ('create', 'update') THEN
    IF p_expected_pending IS DISTINCT FROM account_row.pending_balance THEN
      RAISE EXCEPTION 'El saldo cambió. Actualizá la cobranza antes de continuar';
    END IF;
    IF cash_amount < 0 OR credit_amount < 0 OR cash_amount <> trunc(cash_amount, 2)
       OR credit_amount <> trunc(credit_amount, 2)
       OR coalesce(p_payment->>'currency', '') <> account_row.currency
       OR cash_amount + withheld + credit_amount <= 0 THEN
      RAISE EXCEPTION 'Importes o moneda inválidos';
    END IF;
    method := (p_payment->>'payment_method')::public.payment_method_type;
    has_payment := cash_amount + withheld > 0;
    IF account_row.currency = 'USD' AND has_payment AND (rate IS NULL OR rate <= 0) THEN
      RAISE EXCEPTION 'La cobranza en USD requiere cotización';
    END IF;
    cash_ars := CASE WHEN account_row.currency = 'USD' THEN trunc(cash_amount * rate, 2) ELSE cash_amount END;
    IF method IN ('cheque', 'e-cheq') THEN
      IF p_action <> 'create' OR cash_amount <= 0 OR NOT coalesce(public.user_has_org_permission('treasury.checks.manage', p_org_id), false)
         OR jsonb_typeof(p_payment->'received_check') IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Gestioná el cheque desde Tesorería' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  IF p_action = 'create' THEN
    IF EXISTS (SELECT 1 FROM public.receivable_payments WHERE id = p_payment_id)
       OR EXISTS (SELECT 1 FROM public.customer_credit_applications WHERE id = p_payment_id) THEN
      RAISE EXCEPTION 'Esta cobranza ya fue registrada';
    END IF;
    IF credit_amount > pending_before
       OR (withheld > 0 AND cash_amount + withheld + credit_amount > pending_before) THEN
      RAISE EXCEPTION 'La cobranza y las retenciones superan el saldo pendiente';
    END IF;
    credit_generated := greatest(0, cash_amount + withheld + credit_amount - pending_before);
    IF has_payment THEN
      INSERT INTO public.receivable_payments (
        id, organization_id, account_receivable_id, amount, amount_ars, currency, exchange_rate,
        payment_method, payment_date, reference_number, notes, withholdings, withholding_total, payment_group_id,
        accounting_pending, created_by
      ) VALUES (
        p_payment_id, p_org_id, p_account_id, cash_amount, cash_ars, account_row.currency, rate,
        method, (p_payment->>'payment_date')::date, p_payment->>'reference_number', p_payment->>'notes',
        items, withheld, (p_payment->>'payment_group_id')::uuid,
        coalesce((p_payment->>'accounting_pending')::boolean, false), auth.uid()
      ) RETURNING * INTO payment_row;
      IF method IN ('cheque', 'e-cheq') THEN
        -- Installed by the accounting migration. The linked cheque is created
        -- in the same transaction, so a receipt cannot exist without it.
        PERFORM public.register_collection_received_check(p_org_id, p_payment_id, p_payment->'received_check');
      END IF;
    END IF;
    IF credit_amount > 0 THEN
      SELECT supplier_differentiated_credits INTO supplier_scoped FROM public.organizations WHERE id = p_org_id;
      IF supplier_scoped THEN
        -- Resolve the supplier from the sale snapshot, just as the server UI
        -- does. A caller cannot select credits belonging to another supplier.
        SELECT CASE WHEN count(DISTINCT product_supplier_id_snapshot) = 1
          THEN min(product_supplier_id_snapshot::text)::uuid ELSE NULL END INTO supplier_scope
        FROM public.sales_order_items
        WHERE sales_order_id = account_row.sales_order_id AND product_id IS NOT NULL;
        IF supplier_scope IS NULL THEN
          RAISE EXCEPTION 'No se pudo determinar el proveedor para aplicar créditos';
        END IF;
      END IF;
      remaining_credit := credit_amount;
      FOR credit_row IN SELECT * FROM public.customer_credits
        WHERE organization_id = p_org_id AND customer_id = account_row.customer_id
          AND currency = account_row.currency AND remaining_amount > 0
          AND (selected_credit IS NULL OR id = selected_credit)
          AND (NOT coalesce(supplier_scoped, false) OR supplier_id = supplier_scope)
        ORDER BY created_at, id FOR UPDATE
      LOOP
        EXIT WHEN remaining_credit <= 0;
        used_credit := least(remaining_credit, trunc(credit_row.remaining_amount, 2));
        CONTINUE WHEN used_credit <= 0;
        UPDATE public.customer_credits SET remaining_amount = remaining_amount - used_credit WHERE id = credit_row.id;
        INSERT INTO public.customer_credit_applications (
          id, organization_id, customer_id, customer_credit_id, account_receivable_id, receivable_payment_id,
          amount, payment_date, reference_number, notes
        ) VALUES (
          CASE WHEN NOT has_payment AND first_application THEN p_payment_id ELSE gen_random_uuid() END,
          p_org_id, account_row.customer_id, credit_row.id, p_account_id,
          CASE WHEN has_payment THEN p_payment_id ELSE NULL END, used_credit, (p_payment->>'payment_date')::date,
          p_payment->>'reference_number', p_payment->>'notes'
        );
        first_application := false;
        remaining_credit := remaining_credit - used_credit;
      END LOOP;
      IF remaining_credit > 0 THEN RAISE EXCEPTION 'Crédito insuficiente'; END IF;
    END IF;
    new_pending := greatest(0, pending_before - cash_amount - withheld - credit_amount);
  ELSE
    SELECT * INTO payment_row FROM public.receivable_payments
      WHERE id = p_payment_id AND organization_id = p_org_id AND account_receivable_id = p_account_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cobranza no encontrada'; END IF;
    IF payment_row.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'La cobranza fue anulada'; END IF;
    IF payment_row.payment_method IN ('cheque', 'e-cheq') THEN
      RAISE EXCEPTION 'Gestioná los cheques desde Tesorería';
    END IF;
    SELECT * INTO source_credit FROM public.customer_credits
      WHERE organization_id = p_org_id AND source_payment_id = p_payment_id FOR UPDATE;
    IF FOUND THEN
      IF source_credit.remaining_amount <> source_credit.amount OR EXISTS (
        SELECT 1 FROM public.customer_credit_applications WHERE customer_credit_id = source_credit.id
      ) THEN RAISE EXCEPTION 'El saldo a favor de esta cobranza ya fue utilizado'; END IF;
      previous_credit := source_credit.amount;
      supplier_scope := source_credit.supplier_id;
    END IF;
    available := trunc(least(account_row.total_amount, pending_before + payment_row.amount + payment_row.withholding_total - previous_credit), 2);
    IF p_action = 'update' THEN
      IF credit_amount <> 0 OR NOT has_payment OR (withheld > 0 AND cash_amount + withheld > available) THEN
        RAISE EXCEPTION 'La cobranza y las retenciones superan el saldo disponible';
      END IF;
      credit_generated := greatest(0, cash_amount + withheld - available);
      UPDATE public.receivable_payments SET
        amount = cash_amount, amount_ars = cash_ars, exchange_rate = rate,
        currency = account_row.currency, payment_method = method,
        payment_date = (p_payment->>'payment_date')::date,
        reference_number = p_payment->>'reference_number', notes = p_payment->>'notes',
        withholdings = items, withholding_total = withheld, receipt_pdf_url = NULL
      WHERE id = p_payment_id AND organization_id = p_org_id RETURNING * INTO payment_row;
      new_pending := greatest(0, available - cash_amount - withheld);
    ELSE
      -- Cancel the payment and its generated credit. Pre-existing credit
      -- applications are independent settlements and remain applied.
      IF source_credit.id IS NOT NULL THEN
        DELETE FROM public.customer_credits WHERE id = source_credit.id;
        source_credit.id := NULL;
      END IF;
      UPDATE public.customer_credit_applications SET receivable_payment_id = NULL
        WHERE receivable_payment_id = payment_row.id AND organization_id = p_org_id;
      DELETE FROM public.receivable_payments WHERE id = p_payment_id AND organization_id = p_org_id;
      new_pending := available;
    END IF;
  END IF;

  IF credit_generated > 0 THEN
    IF source_credit.id IS NULL THEN
      INSERT INTO public.customer_credits (
        organization_id, customer_id, supplier_id, amount, remaining_amount, currency, source_payment_id, notes
      ) VALUES (
        p_org_id, account_row.customer_id, supplier_scope, credit_generated, credit_generated, account_row.currency,
        p_payment_id, 'Saldo a favor por sobrepago'
      );
    ELSE
      UPDATE public.customer_credits SET amount = credit_generated, remaining_amount = credit_generated
        WHERE id = source_credit.id;
    END IF;
  ELSIF source_credit.id IS NOT NULL THEN
    DELETE FROM public.customer_credits WHERE id = source_credit.id;
  END IF;

  new_status := CASE WHEN new_pending <= 0 THEN 'PAID'::public.receivable_status
    WHEN new_pending < account_row.total_amount THEN 'PARTIALLY_PAID'::public.receivable_status
    ELSE 'PENDING'::public.receivable_status END;
  UPDATE public.accounts_receivable SET pending_balance = new_pending, status = new_status,
    updated_at = now() WHERE id = p_account_id AND organization_id = p_org_id;
  PERFORM set_config('rhino.withholding_mutation', '', true);
  RETURN jsonb_build_object('payment', CASE WHEN p_action = 'create' AND NOT has_payment THEN NULL ELSE to_jsonb(payment_row) END,
    'pendingBalance', new_pending, 'creditGenerated', credit_generated,
    'status', CASE WHEN new_status = 'PARTIALLY_PAID' THEN 'PARTIAL' ELSE new_status::text END);
END;
$$;

REVOKE ALL ON FUNCTION public.mutate_receivable_withholding_payment(uuid,uuid,uuid,text,jsonb,uuid[],numeric) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.mutate_receivable_withholding_payment(uuid,uuid,uuid,text,jsonb,uuid[],numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.register_bulk_withholding_payments(
  p_org_id uuid, p_customer_id uuid, p_group_id uuid, p_payments jsonb,
  p_excess_amount numeric DEFAULT 0, p_notes text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  item jsonb;
  result jsonb := '[]'::jsonb;
  mutation jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.user_has_org_permission('collections.manage', p_org_id), false) THEN
    RAISE EXCEPTION 'Sin permisos para gestionar cobranzas' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_payments) <> 'array' OR jsonb_array_length(p_payments) < 1 OR p_excess_amount < 0 THEN
    RAISE EXCEPTION 'Distribución inválida';
  END IF;
  IF EXISTS (SELECT 1 FROM public.receivable_payments WHERE organization_id = p_org_id AND payment_group_id = p_group_id) THEN
    RAISE EXCEPTION 'La cobranza masiva ya fue registrada';
  END IF;
  -- Acquire locks in a repeatable order before settlement.
  FOR item IN SELECT value FROM jsonb_array_elements(p_payments) ORDER BY value->>'accountId' LOOP
    IF (item->'payment'->>'payment_method') IN ('cheque', 'e-cheq')
       OR (p_excess_amount > 0 AND public.receivable_withholding_total(coalesce(item->'payment'->'withholdings','[]'::jsonb)) > 0)
       OR NOT EXISTS (SELECT 1 FROM public.accounts_receivable
      WHERE id = (item->>'accountId')::uuid AND organization_id = p_org_id AND customer_id = p_customer_id AND currency = 'ARS') THEN
      RAISE EXCEPTION 'Cuenta por cobrar inválida';
    END IF;
    mutation := public.mutate_receivable_withholding_payment(
      p_org_id, (item->>'accountId')::uuid, (item->>'paymentId')::uuid, 'create',
      (item->'payment') || jsonb_build_object('payment_group_id', p_group_id), ARRAY[]::uuid[],
      (item->>'expectedPending')::numeric);
    result := result || jsonb_build_array(mutation->'payment');
  END LOOP;
  IF p_excess_amount > 0 THEN
    INSERT INTO public.customer_credits (
      organization_id, customer_id, amount, remaining_amount, currency, notes
    ) VALUES (p_org_id, p_customer_id, p_excess_amount, p_excess_amount, 'ARS',
      concat_ws(' — ', 'Crédito generado por pago masivo', p_notes));
  END IF;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.register_bulk_withholding_payments(uuid,uuid,uuid,jsonb,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_bulk_withholding_payments(uuid,uuid,uuid,jsonb,numeric,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.guard_payable_settlement_mutation()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE relevant boolean; payment_id uuid;
BEGIN
  IF current_user NOT IN ('authenticated','anon','service_role') THEN
    IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF TG_OP='INSERT' THEN relevant:=true; payment_id:=NEW.id;
  ELSIF TG_OP='DELETE' THEN relevant:=true; payment_id:=OLD.id;
  ELSE
    relevant:=(to_jsonb(OLD)-ARRAY['invoice_pdf_url','invoice_filename','accounting_informal_entry_id','accounting_journal_entry_id'])
      IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['invoice_pdf_url','invoice_filename','accounting_informal_entry_id','accounting_journal_entry_id']);
    payment_id:=OLD.id;
  END IF;
  IF relevant AND current_setting('rhino.payable_mutation',true) IS DISTINCT FROM payment_id::text THEN
    RAISE EXCEPTION 'Gestioná los pagos desde el flujo de cobranzas' USING ERRCODE='42501';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;
CREATE TRIGGER guard_payable_settlement_mutation BEFORE INSERT OR UPDATE OR DELETE ON public.payable_payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_payable_settlement_mutation();

-- Ordinary supplier payments must use the same payable row lock as cheque
-- endorsements. Otherwise an older transfer can overwrite an endorsed balance.
CREATE OR REPLACE FUNCTION public.mutate_payable_settlement(
  p_org_id uuid, p_account_id uuid, p_payment_id uuid, p_action text,
  p_payment jsonb DEFAULT '{}'::jsonb, p_expected_pending numeric DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  account_row public.accounts_payable%ROWTYPE;
  payment_row public.payable_payments%ROWTYPE;
  credit_row public.supplier_credits%ROWTYPE;
  source_credit public.supplier_credits%ROWTYPE;
  cash numeric := coalesce((p_payment->>'amount')::numeric,0);
  credit_amount numeric := coalesce((p_payment->>'credit_amount')::numeric,0);
  remaining_credit numeric;
  used_credit numeric;
  first_application boolean := true;
  rate numeric := (p_payment->>'exchange_rate')::numeric;
  cash_ars numeric;
  method public.payment_method_type;
  pending_before numeric;
  available numeric;
  prior_credit numeric := 0;
  generated_credit numeric := 0;
  new_pending numeric;
  new_status text;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.user_has_org_permission('collections.manage',p_org_id),false) THEN
    RAISE EXCEPTION 'Sin permisos para gestionar pagos' USING ERRCODE = '42501';
  END IF;
  IF p_action NOT IN ('create','update','delete') THEN RAISE EXCEPTION 'Operación inválida'; END IF;
  SELECT * INTO account_row FROM public.accounts_payable WHERE id=p_account_id AND organization_id=p_org_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cuenta por pagar no encontrada'; END IF;
  pending_before := trunc(account_row.pending_balance,2);
  PERFORM set_config('rhino.payable_mutation',p_payment_id::text,true);
  IF p_action IN ('create','update') THEN
    IF p_expected_pending IS DISTINCT FROM account_row.pending_balance THEN
      RAISE EXCEPTION 'El saldo cambió. Actualizá el pago antes de continuar';
    END IF;
    IF cash < 0 OR credit_amount < 0 OR cash + credit_amount <= 0 OR cash <> trunc(cash,2) OR credit_amount <> trunc(credit_amount,2)
       OR coalesce(p_payment->>'currency','') <> account_row.currency THEN RAISE EXCEPTION 'Importes o moneda inválidos'; END IF;
    IF account_row.currency = 'USD' AND cash > 0 AND (rate IS NULL OR rate <= 0) THEN RAISE EXCEPTION 'El pago en USD requiere cotización'; END IF;
    cash_ars := CASE WHEN account_row.currency = 'USD' THEN trunc(cash*rate,2) ELSE cash END;
    method := (p_payment->>'payment_method')::public.payment_method_type;
    IF method IN ('cheque','e-cheq') AND (
      p_action <> 'create' OR cash <= 0 OR NOT coalesce(public.user_has_org_permission('treasury.checks.manage',p_org_id),false)
      OR jsonb_typeof(p_payment->'issued_check') IS DISTINCT FROM 'object'
    ) THEN RAISE EXCEPTION 'Gestioná el cheque desde Tesorería' USING ERRCODE = '42501'; END IF;
  END IF;
  IF p_action='create' THEN
    IF EXISTS (SELECT 1 FROM public.payable_payments WHERE id=p_payment_id)
      OR EXISTS (SELECT 1 FROM public.supplier_credit_applications WHERE id=p_payment_id) THEN RAISE EXCEPTION 'Este pago ya fue registrado'; END IF;
    IF credit_amount > pending_before THEN RAISE EXCEPTION 'El crédito excede la deuda'; END IF;
    IF cash > 0 THEN
      INSERT INTO public.payable_payments (
        id,organization_id,account_payable_id,amount,amount_ars,currency,exchange_rate,payment_method,payment_date,
        reference_number,notes,payment_group_id,accounting_pending,status
      ) VALUES (
        p_payment_id,p_org_id,p_account_id,cash,cash_ars,account_row.currency,rate,method,(p_payment->>'payment_date')::date,
        p_payment->>'reference_number',p_payment->>'notes',(p_payment->>'payment_group_id')::uuid,
        coalesce((p_payment->>'accounting_pending')::boolean,false),'active'
      ) RETURNING * INTO payment_row;
      IF method IN ('cheque','e-cheq') THEN
        PERFORM public.register_settlement_issued_check(p_org_id,p_payment_id,p_payment->'issued_check');
      END IF;
    END IF;
    remaining_credit := credit_amount;
    IF remaining_credit > 0 THEN
      FOR credit_row IN SELECT * FROM public.supplier_credits
        WHERE organization_id=p_org_id AND supplier_id=account_row.supplier_id AND currency=account_row.currency AND remaining_amount>0
        ORDER BY created_at,id FOR UPDATE
      LOOP
        EXIT WHEN remaining_credit <= 0;
        used_credit := least(remaining_credit,trunc(credit_row.remaining_amount,2));
        CONTINUE WHEN used_credit <= 0;
        UPDATE public.supplier_credits SET remaining_amount=remaining_amount-used_credit,updated_at=now() WHERE id=credit_row.id;
        INSERT INTO public.supplier_credit_applications (
          id,organization_id,supplier_id,supplier_credit_id,account_payable_id,payable_payment_id,amount,payment_date,reference_number,notes
        ) VALUES (
          CASE WHEN cash=0 AND first_application THEN p_payment_id ELSE gen_random_uuid() END,
          p_org_id,account_row.supplier_id,credit_row.id,p_account_id,CASE WHEN cash>0 THEN p_payment_id ELSE NULL END,
          used_credit,(p_payment->>'payment_date')::date,p_payment->>'reference_number',p_payment->>'notes'
        );
        first_application := false;
        remaining_credit := remaining_credit-used_credit;
      END LOOP;
      IF remaining_credit > 0 THEN RAISE EXCEPTION 'Crédito insuficiente'; END IF;
    END IF;
    new_pending := greatest(0,pending_before-cash-credit_amount);
    generated_credit := greatest(0,cash+credit_amount-pending_before);
  ELSE
    SELECT * INTO payment_row FROM public.payable_payments WHERE id=p_payment_id AND organization_id=p_org_id AND account_payable_id=p_account_id FOR UPDATE;
    IF NOT FOUND OR payment_row.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'Pago no encontrado o anulado'; END IF;
    IF payment_row.payment_method IN ('cheque','e-cheq') THEN RAISE EXCEPTION 'Gestioná los cheques desde Tesorería'; END IF;
    SELECT * INTO source_credit FROM public.supplier_credits WHERE organization_id=p_org_id AND source_payment_id=p_payment_id FOR UPDATE;
    IF FOUND THEN
      IF source_credit.amount <> source_credit.remaining_amount OR EXISTS (SELECT 1 FROM public.supplier_credit_applications WHERE supplier_credit_id=source_credit.id) THEN
        RAISE EXCEPTION 'El crédito generado por este pago ya fue utilizado';
      END IF;
      prior_credit := source_credit.amount;
    END IF;
    available := trunc(least(account_row.total_amount,pending_before+payment_row.amount-prior_credit),2);
    IF p_action='update' THEN
      IF cash<=0 OR credit_amount<>0 THEN RAISE EXCEPTION 'Importe inválido'; END IF;
      UPDATE public.payable_payments SET amount=cash,amount_ars=cash_ars,exchange_rate=rate,payment_method=method,
        payment_date=(p_payment->>'payment_date')::date,reference_number=p_payment->>'reference_number',notes=p_payment->>'notes'
        WHERE id=p_payment_id AND organization_id=p_org_id RETURNING * INTO payment_row;
      new_pending := greatest(0,available-cash);
      generated_credit := greatest(0,cash-available);
    ELSE
      UPDATE public.supplier_credit_applications SET payable_payment_id=NULL WHERE payable_payment_id=p_payment_id AND organization_id=p_org_id;
      IF source_credit.id IS NOT NULL THEN DELETE FROM public.supplier_credits WHERE id=source_credit.id; source_credit.id:=NULL; END IF;
      DELETE FROM public.payable_payments WHERE id=p_payment_id AND organization_id=p_org_id;
      new_pending := available;
    END IF;
  END IF;
  IF generated_credit>0 THEN
    IF source_credit.id IS NULL THEN
      INSERT INTO public.supplier_credits (organization_id,supplier_id,currency,amount,remaining_amount,source_payment_id,notes)
        VALUES(p_org_id,account_row.supplier_id,account_row.currency,generated_credit,generated_credit,p_payment_id,'Saldo a favor por sobrepago');
    ELSE
      UPDATE public.supplier_credits SET amount=generated_credit,remaining_amount=generated_credit,updated_at=now() WHERE id=source_credit.id;
    END IF;
  ELSIF source_credit.id IS NOT NULL THEN DELETE FROM public.supplier_credits WHERE id=source_credit.id;
  END IF;
  new_status := CASE WHEN new_pending<=0 THEN 'PAID' WHEN new_pending<account_row.total_amount THEN 'PARTIALLY_PAID' ELSE 'PENDING' END;
  UPDATE public.accounts_payable SET pending_balance=new_pending,status=new_status WHERE id=p_account_id AND organization_id=p_org_id;
  PERFORM set_config('rhino.payable_mutation','',true);
  RETURN jsonb_build_object('payment',CASE WHEN p_action='create' AND cash=0 THEN NULL ELSE to_jsonb(payment_row) END,
    'pendingBalance',new_pending,'creditGenerated',generated_credit,'status',CASE WHEN new_status='PARTIALLY_PAID' THEN 'PARTIAL' ELSE new_status END);
END;
$$;
REVOKE ALL ON FUNCTION public.mutate_payable_settlement(uuid,uuid,uuid,text,jsonb,numeric) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.mutate_payable_settlement(uuid,uuid,uuid,text,jsonb,numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.register_bulk_payable_settlements(
  p_org_id uuid,p_supplier_id uuid,p_group_id uuid,p_payments jsonb,p_excess_amount numeric DEFAULT 0
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE item jsonb; mutation jsonb; result jsonb:='[]'::jsonb; batch_currency text;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.user_has_org_permission('collections.manage',p_org_id),false) THEN
    RAISE EXCEPTION 'Sin permisos para gestionar pagos' USING ERRCODE='42501';
  END IF;
  IF jsonb_typeof(p_payments)<>'array' OR jsonb_array_length(p_payments)<1 OR p_excess_amount<0 THEN RAISE EXCEPTION 'Distribución inválida'; END IF;
  IF EXISTS(SELECT 1 FROM public.payable_payments WHERE organization_id=p_org_id AND payment_group_id=p_group_id) THEN RAISE EXCEPTION 'Este pago masivo ya fue registrado'; END IF;
  batch_currency:=p_payments->0->'payment'->>'currency';
  FOR item IN SELECT value FROM jsonb_array_elements(p_payments) ORDER BY value->>'accountId' LOOP
    IF (item->'payment'->>'payment_method') IN ('cheque','e-cheq') OR (item->'payment'->>'currency')<>batch_currency
      OR NOT EXISTS(SELECT 1 FROM public.accounts_payable WHERE id=(item->>'accountId')::uuid AND organization_id=p_org_id AND supplier_id=p_supplier_id) THEN
      RAISE EXCEPTION 'Cuenta por pagar inválida';
    END IF;
    mutation:=public.mutate_payable_settlement(p_org_id,(item->>'accountId')::uuid,(item->>'paymentId')::uuid,'create',
      (item->'payment')||jsonb_build_object('payment_group_id',p_group_id),(item->>'expectedPending')::numeric);
    result:=result||jsonb_build_array(mutation->'payment');
  END LOOP;
  IF p_excess_amount>0 THEN
    INSERT INTO public.supplier_credits(organization_id,supplier_id,currency,amount,remaining_amount,notes)
      VALUES(p_org_id,p_supplier_id,batch_currency,p_excess_amount,p_excess_amount,'Crédito por pago masivo');
  END IF;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.register_bulk_payable_settlements(uuid,uuid,uuid,jsonb,numeric) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.register_bulk_payable_settlements(uuid,uuid,uuid,jsonb,numeric) TO authenticated;

COMMIT;
