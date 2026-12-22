BEGIN;

SET search_path TO accounting, public;

INSERT INTO accounting.chart_of_accounts (org_id, codigo, nombre, account_code, tipo, naturaleza, permite_movimientos)
SELECT organizations.org_id, withholding.codigo, withholding.nombre, withholding.account_code, 'ACTIVO', 'DEUDORA', true
FROM (SELECT DISTINCT org_id FROM accounting.chart_of_accounts) organizations
CROSS JOIN (VALUES
  ('1.1.04.01', 'Retenciones sufridas de Ganancias', 'RETENCIONES_GANANCIAS'),
  ('1.1.04.02', 'Retenciones sufridas de IVA', 'RETENCIONES_IVA'),
  ('1.1.04.03', 'Retenciones IIBB', 'RETENCIONES_IIBB'),
  ('1.1.04.04', 'Retenciones sufridas de Seguridad Social', 'RETENCIONES_SEGURIDAD_SOCIAL')
) AS withholding(codigo, nombre, account_code)
WHERE NOT EXISTS (SELECT 1 FROM accounting.chart_of_accounts existing
  WHERE existing.org_id = organizations.org_id AND existing.account_code = withholding.account_code)
ON CONFLICT DO NOTHING;

-- Missing optional event fields evaluate to zero, so ordinary cobros keep their
-- original accounting lines. Existing bank selection and cheque rules apply.
UPDATE accounting.accounting_rule_lines line
SET formula = 'datos.montoCobrado+datos.montoRetGanancias+datos.montoRetIva+datos.montoRetIibb+datos.montoRetSeguridadSocial'
FROM accounting.accounting_rules rule
WHERE rule.id = line.rule_id AND rule.tipo_evento = 'COBRO'
  AND line.lado = 'HABER' AND line.account_code = 'AR_DEUDORES_VENTAS'
  AND line.formula = 'datos.montoCobrado';

INSERT INTO accounting.accounting_rule_lines (rule_id, account_code, lado, formula, es_seleccionable, opciones_cuenta)
SELECT rule.id, retention.account_code, 'DEBE', retention.formula, false, NULL
FROM accounting.accounting_rules rule
CROSS JOIN (VALUES
  ('RETENCIONES_GANANCIAS', 'datos.montoRetGanancias'),
  ('RETENCIONES_IVA', 'datos.montoRetIva'),
  ('RETENCIONES_IIBB', 'datos.montoRetIibb'),
  ('RETENCIONES_SEGURIDAD_SOCIAL', 'datos.montoRetSeguridadSocial')
) AS retention(account_code, formula)
WHERE rule.tipo_evento = 'COBRO' AND EXISTS (SELECT 1 FROM accounting.accounting_rule_lines line
  WHERE line.rule_id = rule.id AND line.lado = 'HABER' AND line.account_code = 'AR_DEUDORES_VENTAS')
AND NOT EXISTS (SELECT 1 FROM accounting.accounting_rule_lines line
  WHERE line.rule_id = rule.id AND line.account_code = retention.account_code AND line.formula = retention.formula);

-- Correct already-posted collections by posting the difference on the same
-- transaction that updates the receivable. Keep the original journal and post
-- only the difference to the original cash account and taxes.
CREATE OR REPLACE FUNCTION accounting.adjust_receivable_withholding_journal()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  original_id uuid;
  tax record;
  old_amount numeric;
  new_amount numeric;
  delta numeric;
  total_delta numeric := 0;
  account_id uuid;
  cash_account_count integer;
  lines jsonb := '[]'::jsonb;
  entry record;
  old_rate numeric;
  new_rate numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF auth.uid() IS NULL THEN RETURN OLD; END IF;
    IF OLD.withholding_total <= 0 AND NOT OLD.accounting_pending AND OLD.accounting_journal_entry_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM accounting.journal_entries j WHERE j.org_id = OLD.organization_id
         AND j.referencia_id = OLD.id AND j.referencia_tabla = 'receivable_payments' AND j.tipo_evento = 'COBRO') THEN
      RETURN OLD;
    END IF;
    IF NOT coalesce(public.user_has_org_permission('collections.manage', OLD.organization_id), false) THEN
      RAISE EXCEPTION 'Sin permisos para anular la cobranza' USING ERRCODE = '42501';
    END IF;
    FOR entry IN SELECT j.id FROM accounting.journal_entries j
      WHERE j.org_id = OLD.organization_id AND j.referencia_id = OLD.id
        AND j.referencia_tabla = 'receivable_payments' AND j.tipo_evento IN ('COBRO','COBRO_RETENCION_AJUSTE') AND j.estado = 'ACTIVO'
        AND NOT EXISTS (SELECT 1 FROM accounting.journal_entries r WHERE r.org_id = j.org_id
          AND r.tipo_evento = 'CONTRA_ASIENTO' AND r.referencia_tabla = 'accounting.journal_entries' AND r.referencia_id = j.id)
      FOR UPDATE LOOP
      PERFORM accounting.create_contra_entry(entry.id, 'Anulación de cobranza',
        'COBRO_RETENCION_ANULACION_' || entry.id::text, auth.uid());
    END LOOP;
    UPDATE accounting.informal_entries SET estado_formalizacion = 'CANCELADO'
      WHERE org_id = OLD.organization_id AND referencia_id = OLD.id AND referencia_tabla = 'receivable_payments'
        AND source_type = 'COBRO' AND estado_formalizacion = 'PENDIENTE';
    RETURN OLD;
  END IF;

  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF OLD.withholdings = NEW.withholdings AND ROW(OLD.amount, OLD.amount_ars, OLD.currency, OLD.exchange_rate, OLD.payment_method, OLD.payment_date) IS NOT DISTINCT FROM ROW(NEW.amount, NEW.amount_ars, NEW.currency, NEW.exchange_rate, NEW.payment_method, NEW.payment_date) THEN RETURN NEW; END IF;
  IF NOT coalesce(public.user_has_org_permission('collections.manage', OLD.organization_id), false) THEN
    RAISE EXCEPTION 'Sin permisos para modificar retenciones' USING ERRCODE = '42501';
  END IF;
  SELECT j.id INTO original_id FROM accounting.journal_entries j
    WHERE j.org_id = OLD.organization_id AND j.referencia_id = OLD.id
      AND j.referencia_tabla = 'receivable_payments' AND j.tipo_evento = 'COBRO' AND j.estado = 'ACTIVO'
      AND NOT EXISTS (SELECT 1 FROM accounting.journal_entries r WHERE r.org_id = j.org_id
        AND r.tipo_evento = 'CONTRA_ASIENTO' AND r.referencia_tabla = 'accounting.journal_entries' AND r.referencia_id = j.id)
    ORDER BY j.creado_at LIMIT 1 FOR UPDATE;

  IF original_id IS NULL THEN
    IF EXISTS (SELECT 1 FROM accounting.informal_entries i WHERE i.org_id = OLD.organization_id
      AND i.referencia_id = OLD.id AND i.referencia_tabla = 'receivable_payments'
      AND i.source_type = 'COBRO' AND i.estado_formalizacion = 'PENDIENTE') THEN
      RAISE EXCEPTION 'Revisá el asiento pendiente de la cobranza antes de modificar sus retenciones';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(OLD.currency, OLD.exchange_rate, OLD.payment_method, OLD.payment_date) IS DISTINCT FROM
     ROW(NEW.currency, NEW.exchange_rate, NEW.payment_method, NEW.payment_date) THEN
    RAISE EXCEPTION 'La cobranza está contabilizada. Anulá y registrá otra para cambiar la fecha, moneda o medio de pago';
  END IF;

  old_rate := CASE WHEN OLD.currency = 'USD' THEN OLD.exchange_rate ELSE 1 END;
  new_rate := CASE WHEN NEW.currency = 'USD' THEN NEW.exchange_rate ELSE 1 END;
  delta := coalesce(NEW.amount_ars, trunc(NEW.amount * new_rate, 2))
    - coalesce(OLD.amount_ars, trunc(OLD.amount * old_rate, 2));
  IF delta <> 0 THEN
    SELECT count(DISTINCT line.cuenta_id), min(line.cuenta_id::text)::uuid
      INTO cash_account_count, account_id
    FROM accounting.journal_entry_lines line
    JOIN accounting.chart_of_accounts account ON account.id = line.cuenta_id
    WHERE line.journal_entry_id = original_id AND line.debe > 0 AND account.org_id = OLD.organization_id
      AND account.activa AND account.permite_movimientos
      AND coalesce(account.account_code, '') NOT IN ('RETENCIONES_GANANCIAS','RETENCIONES_IVA','RETENCIONES_IIBB','RETENCIONES_SEGURIDAD_SOCIAL','AR_DEUDORES_VENTAS');
    IF cash_account_count <> 1 THEN
      RAISE EXCEPTION 'El asiento original no tiene una única cuenta de cobro. Anulá y registrá la cobranza nuevamente';
    END IF;
    lines := lines || jsonb_build_array(jsonb_build_object('cuenta_id', account_id, 'debe', greatest(delta,0), 'haber', greatest(-delta,0)));
    total_delta := total_delta + delta;
  END IF;
  FOR tax IN SELECT * FROM (VALUES
      ('ganancias', 'RETENCIONES_GANANCIAS'), ('iva', 'RETENCIONES_IVA'),
      ('iibb', 'RETENCIONES_IIBB'), ('seguridad_social', 'RETENCIONES_SEGURIDAD_SOCIAL')
    ) AS tax_types(tax_type, account_code) LOOP
    SELECT trunc(coalesce(sum((item->>'amount')::numeric),0) * old_rate, 2) INTO old_amount
      FROM jsonb_array_elements(OLD.withholdings) item WHERE item->>'type' = tax.tax_type;
    SELECT trunc(coalesce(sum((item->>'amount')::numeric),0) * new_rate, 2) INTO new_amount
      FROM jsonb_array_elements(NEW.withholdings) item WHERE item->>'type' = tax.tax_type;
    delta := new_amount - old_amount;
    IF delta <> 0 THEN
      SELECT id INTO account_id FROM accounting.chart_of_accounts WHERE org_id = OLD.organization_id
        AND account_code = tax.account_code AND activa AND permite_movimientos;
      IF account_id IS NULL THEN RAISE EXCEPTION 'Falta la cuenta contable %', tax.account_code; END IF;
      lines := lines || jsonb_build_array(jsonb_build_object('cuenta_id', account_id,
        'debe', greatest(delta,0), 'haber', greatest(-delta,0)));
      total_delta := total_delta + delta;
    END IF;
  END LOOP;
  IF jsonb_array_length(lines) = 0 THEN RETURN NEW; END IF;
  IF total_delta <> 0 THEN
    SELECT id INTO account_id FROM accounting.chart_of_accounts WHERE org_id = OLD.organization_id
      AND account_code = 'AR_DEUDORES_VENTAS' AND activa AND permite_movimientos;
    IF account_id IS NULL THEN RAISE EXCEPTION 'Falta la cuenta de deudores por ventas'; END IF;
    lines := lines || jsonb_build_array(jsonb_build_object('cuenta_id', account_id,
      'debe', greatest(-total_delta,0), 'haber', greatest(total_delta,0)));
  END IF;
  PERFORM accounting.create_journal_entry_transactional(OLD.organization_id, 'COBRO_RETENCION_AJUSTE', OLD.id,
    'receivable_payments', CURRENT_DATE, 'Ajuste de cobranza y retenciones', lines,
    'COBRO_RETENCION_AJUSTE_' || gen_random_uuid()::text, auth.uid());
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION accounting.adjust_receivable_withholding_journal() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS adjust_receivable_withholding_journal ON public.receivable_payments;
CREATE TRIGGER adjust_receivable_withholding_journal AFTER UPDATE OF withholdings OR DELETE ON public.receivable_payments
FOR EACH ROW EXECUTE FUNCTION accounting.adjust_receivable_withholding_journal();


-- The collection and the physical cheque must be inserted atomically. This
-- narrow function writes the private accounting schema after checking the
-- caller's organization permissions and the linked collection.
CREATE OR REPLACE FUNCTION public.register_collection_received_check(
  p_org_id uuid, p_payment_id uuid, p_check jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  payment_row public.receivable_payments%ROWTYPE;
  customer uuid;
  check_id uuid;
  op_id uuid;
  issue_date date := (p_check->>'fechaEmision')::date;
  due_date date := (p_check->>'fechaVencimiento')::date;
  number text := trim(p_check->>'numeroCheque');
  bank text := trim(p_check->>'bancoEmisor');
BEGIN
  IF auth.uid() IS NULL
     OR NOT coalesce(public.user_has_org_permission('collections.manage', p_org_id), false)
     OR NOT coalesce(public.user_has_org_permission('treasury.checks.manage', p_org_id), false) THEN
    RAISE EXCEPTION 'Sin permisos para gestionar cheques' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO payment_row FROM public.receivable_payments
    WHERE id = p_payment_id AND organization_id = p_org_id FOR UPDATE;
  IF NOT FOUND OR payment_row.payment_method NOT IN ('cheque', 'e-cheq')
    OR payment_row.cancelled_at IS NOT NULL OR payment_row.amount_ars <= 0 THEN
    RAISE EXCEPTION 'Cobranza de cheque inválida';
  END IF;
  SELECT customer_id INTO customer FROM public.accounts_receivable
    WHERE id = payment_row.account_receivable_id AND organization_id = p_org_id;
  IF customer IS NULL OR number IS NULL OR length(number) NOT BETWEEN 1 AND 50
    OR bank IS NULL OR length(bank) NOT BETWEEN 1 AND 100
    OR issue_date IS NULL OR due_date IS NULL OR issue_date > due_date
    OR length(coalesce(p_check->>'librador', '')) > 200 OR length(coalesce(p_check->>'notas', '')) > 500 THEN
    RAISE EXCEPTION 'Datos del cheque inválidos';
  END IF;
  IF EXISTS (SELECT 1 FROM accounting.received_checks WHERE receivable_payment_id = p_payment_id) THEN
    RAISE EXCEPTION 'La cobranza ya tiene un cheque vinculado';
  END IF;
  INSERT INTO accounting.treasury_operations (org_id, operation_key, operation_type, request_hash)
    VALUES (p_org_id, 'received-check:receivable-payment:' || p_payment_id::text,
      'RECEIVED_CHECK_CREATE', md5(p_check::text)) RETURNING id INTO op_id;
  INSERT INTO accounting.received_checks (
    org_id, operation_id, receivable_payment_id, numero_cheque, banco_emisor, importe,
    fecha_emision, fecha_vencimiento, tipo, librador, librador_id, notas, creado_por
  ) VALUES (
    p_org_id, op_id, p_payment_id, number, bank, payment_row.amount_ars,
    issue_date, due_date, CASE WHEN payment_row.payment_method = 'e-cheq' THEN 'ECH' ELSE 'CDF' END,
    nullif(trim(p_check->>'librador'), ''), customer, nullif(trim(p_check->>'notas'), ''), auth.uid()
  ) RETURNING id INTO check_id;
  UPDATE accounting.treasury_operations SET result_table = 'received_checks', result_id = check_id WHERE id = op_id;
  RETURN check_id;
END;
$$;
REVOKE ALL ON FUNCTION public.register_collection_received_check(uuid,uuid,jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.register_collection_received_check(uuid,uuid,jsonb) TO authenticated;

-- A physical cheque is endorsed once. Its value may settle multiple payables
-- in a single supplier payment operation; each allocation remains traceable.
-- Legacy installations have UUID identifiers without unique indexes. The
-- allocation foreign keys require uniqueness; fail on duplicates rather than
-- alter historical data.
CREATE UNIQUE INDEX IF NOT EXISTS uq_payable_payments_id ON public.payable_payments(id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_supplier_credits_id ON public.supplier_credits(id);

ALTER TABLE accounting.received_check_endorsements
  ADD COLUMN IF NOT EXISTS reversed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reversal_reason text CHECK (reversal_reason IN ('RECHAZADO','DEVUELTO'));
ALTER TABLE accounting.received_check_endorsements DROP CONSTRAINT IF EXISTS uq_received_check_endorsements_check;
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_received_check_endorsement ON accounting.received_check_endorsements(received_check_id)
  WHERE reversed_at IS NULL;
CREATE TABLE IF NOT EXISTS accounting.received_check_endorsement_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  received_check_id uuid NOT NULL REFERENCES accounting.received_checks(id),
  endorsement_id uuid NOT NULL REFERENCES accounting.received_check_endorsements(id),
  payable_payment_id uuid NOT NULL REFERENCES public.payable_payments(id),
  account_payable_id uuid NOT NULL REFERENCES public.accounts_payable(id),
  amount_ars numeric(15,4) NOT NULL CHECK (amount_ars > 0),
  applied_amount numeric(15,4) NOT NULL CHECK (applied_amount >= 0 AND applied_amount <= amount_ars),
  supplier_credit_id uuid REFERENCES public.supplier_credits(id) ON DELETE SET NULL,
  UNIQUE (received_check_id, payable_payment_id)
);
CREATE INDEX IF NOT EXISTS idx_received_check_allocation_payment
  ON accounting.received_check_endorsement_allocations(payable_payment_id);
ALTER TABLE accounting.received_check_endorsement_allocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON accounting.received_check_endorsement_allocations FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.register_settlement_issued_check(p_org_id uuid,p_payment_id uuid,p_check jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  payment_row public.payable_payments%ROWTYPE;
  supplier uuid;
  bank_id uuid := (p_check->>'cuentaBancariaId')::uuid;
  check_id uuid;
  op_id uuid;
  issue_date date := (p_check->>'fechaEmision')::date;
  debit_date date := (p_check->>'fechaDebito')::date;
  number text := trim(p_check->>'numeroCheque');
  beneficiary text := trim(p_check->>'beneficiario');
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.user_has_org_permission('collections.manage',p_org_id),false)
    OR NOT coalesce(public.user_has_org_permission('treasury.checks.manage',p_org_id),false) THEN
    RAISE EXCEPTION 'Sin permisos para gestionar cheques' USING ERRCODE='42501';
  END IF;
  SELECT * INTO payment_row FROM public.payable_payments WHERE id=p_payment_id AND organization_id=p_org_id FOR UPDATE;
  IF NOT FOUND OR payment_row.payment_method NOT IN ('cheque','e-cheq') OR payment_row.cancelled_at IS NOT NULL OR coalesce(payment_row.amount_ars,0)<=0 THEN
    RAISE EXCEPTION 'Pago con cheque inválido';
  END IF;
  SELECT supplier_id INTO supplier FROM public.accounts_payable WHERE id=payment_row.account_payable_id AND organization_id=p_org_id;
  IF supplier IS NULL OR number IS NULL OR length(number) NOT BETWEEN 1 AND 50 OR beneficiary IS NULL OR length(beneficiary) NOT BETWEEN 1 AND 200
     OR issue_date IS NULL OR debit_date IS NULL OR debit_date<issue_date OR length(coalesce(p_check->>'notas',''))>500 THEN
    RAISE EXCEPTION 'Datos del cheque inválidos';
  END IF;
  PERFORM 1 FROM accounting.treasury_bank_accounts WHERE id=bank_id AND org_id=p_org_id AND moneda='ARS' AND activa FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cuenta bancaria en pesos no disponible'; END IF;
  IF EXISTS(SELECT 1 FROM accounting.issued_checks WHERE referencia_pago_id=p_payment_id AND referencia_pago_tabla='payable_payments')
     OR EXISTS(SELECT 1 FROM accounting.received_check_endorsements WHERE payable_payment_id=p_payment_id)
     OR EXISTS(SELECT 1 FROM accounting.received_check_endorsement_allocations WHERE payable_payment_id=p_payment_id) THEN
    RAISE EXCEPTION 'El pago ya tiene un cheque vinculado';
  END IF;
  INSERT INTO accounting.treasury_operations(org_id,operation_key,operation_type,request_hash)
    VALUES(p_org_id,'issued-check:payable-payment:'||p_payment_id::text,'ISSUED_CHECK_CREATE',md5(p_check::text)) RETURNING id INTO op_id;
  INSERT INTO accounting.issued_checks(org_id,operation_id,cuenta_bancaria_id,numero_cheque,importe,fecha_emision,fecha_debito,tipo,beneficiario,
    beneficiario_id,notas,referencia_pago_id,referencia_pago_tabla,creado_por)
    VALUES(p_org_id,op_id,bank_id,number,payment_row.amount_ars,issue_date,debit_date,
      CASE WHEN payment_row.payment_method='e-cheq' THEN 'ECH' ELSE 'CDF' END,beneficiary,supplier,p_check->>'notas',p_payment_id,'payable_payments',auth.uid())
    RETURNING id INTO check_id;
  UPDATE accounting.treasury_operations SET result_table='issued_checks',result_id=check_id WHERE id=op_id;
  RETURN check_id;
END;
$$;
REVOKE ALL ON FUNCTION public.register_settlement_issued_check(uuid,uuid,jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.register_settlement_issued_check(uuid,uuid,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION accounting.adjust_payable_settlement_journal()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE original_id uuid; entry record; delta numeric; account_count integer; cash_account uuid; payable_account uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  SELECT id INTO original_id FROM accounting.journal_entries j
    WHERE org_id=OLD.organization_id AND referencia_id=OLD.id AND referencia_tabla='payable_payments'
      AND tipo_evento='ORDEN_PAGO' AND estado='ACTIVO'
      AND NOT EXISTS (SELECT 1 FROM accounting.journal_entries r WHERE r.org_id=j.org_id AND r.tipo_evento='CONTRA_ASIENTO'
        AND r.referencia_tabla='accounting.journal_entries' AND r.referencia_id=j.id)
    LIMIT 1 FOR UPDATE;
  IF TG_OP='DELETE' THEN
    IF original_id IS NULL AND NOT OLD.accounting_pending THEN RETURN OLD; END IF;
    IF NOT coalesce(public.user_has_org_permission('collections.manage',OLD.organization_id),false) THEN RAISE EXCEPTION 'Sin permisos para anular el pago'; END IF;
    FOR entry IN SELECT j.id FROM accounting.journal_entries j WHERE org_id=OLD.organization_id AND referencia_id=OLD.id
      AND referencia_tabla='payable_payments' AND tipo_evento IN ('ORDEN_PAGO','ORDEN_PAGO_AJUSTE') AND estado='ACTIVO'
      AND NOT EXISTS(SELECT 1 FROM accounting.journal_entries r WHERE r.org_id=j.org_id AND r.tipo_evento='CONTRA_ASIENTO'
        AND r.referencia_tabla='accounting.journal_entries' AND r.referencia_id=j.id) FOR UPDATE
    LOOP
      PERFORM accounting.create_contra_entry(entry.id,'Anulación de pago a proveedor','ORDEN_PAGO_ANULACION_'||entry.id::text,auth.uid());
    END LOOP;
    UPDATE accounting.informal_entries SET estado_formalizacion='CANCELADO' WHERE org_id=OLD.organization_id AND referencia_id=OLD.id
      AND referencia_tabla='payable_payments' AND source_type='ORDEN_PAGO' AND estado_formalizacion='PENDIENTE';
    RETURN OLD;
  END IF;
  IF original_id IS NULL OR ROW(OLD.amount,OLD.amount_ars,OLD.currency,OLD.exchange_rate,OLD.payment_method,OLD.payment_date)
    IS NOT DISTINCT FROM ROW(NEW.amount,NEW.amount_ars,NEW.currency,NEW.exchange_rate,NEW.payment_method,NEW.payment_date) THEN RETURN NEW; END IF;
  IF NOT coalesce(public.user_has_org_permission('collections.manage',OLD.organization_id),false) THEN RAISE EXCEPTION 'Sin permisos para modificar el pago'; END IF;
  IF ROW(OLD.currency,OLD.exchange_rate,OLD.payment_method,OLD.payment_date) IS DISTINCT FROM ROW(NEW.currency,NEW.exchange_rate,NEW.payment_method,NEW.payment_date) THEN
    RAISE EXCEPTION 'El pago está contabilizado. Anulá y registrá otro para cambiar fecha, moneda o medio de pago';
  END IF;
  delta:=coalesce(NEW.amount_ars,NEW.amount)-coalesce(OLD.amount_ars,OLD.amount);
  IF delta=0 THEN RETURN NEW; END IF;
  SELECT count(DISTINCT line.cuenta_id),min(line.cuenta_id::text)::uuid INTO account_count,cash_account
    FROM accounting.journal_entry_lines line JOIN accounting.chart_of_accounts account ON account.id=line.cuenta_id
    WHERE line.journal_entry_id=original_id AND line.haber>0 AND account.org_id=OLD.organization_id AND account.activa AND account.permite_movimientos;
  SELECT id INTO payable_account FROM accounting.chart_of_accounts WHERE org_id=OLD.organization_id AND account_code='AP_PROVEEDORES' AND activa AND permite_movimientos;
  IF account_count<>1 OR payable_account IS NULL THEN RAISE EXCEPTION 'El asiento no tiene una contrapartida única. Anulá y registrá el pago nuevamente'; END IF;
  PERFORM accounting.create_journal_entry_transactional(OLD.organization_id,'ORDEN_PAGO_AJUSTE',OLD.id,'payable_payments',CURRENT_DATE,
    'Ajuste de pago a proveedor',jsonb_build_array(
      jsonb_build_object('cuenta_id',payable_account,'debe',greatest(delta,0),'haber',greatest(-delta,0)),
      jsonb_build_object('cuenta_id',cash_account,'debe',greatest(-delta,0),'haber',greatest(delta,0))
    ),'ORDEN_PAGO_AJUSTE_'||gen_random_uuid()::text,auth.uid());
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION accounting.adjust_payable_settlement_journal() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER adjust_payable_settlement_journal AFTER UPDATE OF amount,amount_ars,currency,exchange_rate,payment_method,payment_date OR DELETE
  ON public.payable_payments FOR EACH ROW EXECUTE FUNCTION accounting.adjust_payable_settlement_journal();

COMMIT;
