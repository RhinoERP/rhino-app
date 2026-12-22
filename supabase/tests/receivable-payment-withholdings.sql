-- Run only in an empty disposable PostgreSQL database:
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/receivable-payment-withholdings.sql
\set ON_ERROR_STOP on
CREATE ROLE authenticated;
CREATE ROLE anon;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE SCHEMA accounting;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.user', true), '')::uuid $$;
CREATE FUNCTION public.user_has_org_permission(permission text, org uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT org = md5('org')::uuid AND
    (permission = 'collections.manage' OR (permission = 'treasury.checks.manage' AND current_setting('test.treasury', true) = 'yes'))
$$;
CREATE TYPE public.receivable_status AS ENUM ('PENDING','PARTIALLY_PAID','PAID','OVERDUE');
CREATE TYPE public.payment_method_type AS ENUM ('efectivo','transferencia','cheque','e-cheq','deposito','tarjeta de credito','tarjeta de debito');
CREATE TABLE public.organizations (id uuid PRIMARY KEY, supplier_differentiated_credits boolean DEFAULT false);
CREATE TABLE public.customers (id uuid PRIMARY KEY, organization_id uuid, business_name text);
CREATE TABLE public.suppliers (id uuid PRIMARY KEY, organization_id uuid, name text);
INSERT INTO public.customers VALUES(md5('customer')::uuid,md5('org')::uuid,'Cliente de prueba');
INSERT INTO public.suppliers VALUES(md5('supplier')::uuid,md5('org')::uuid,'Proveedor de prueba');
CREATE TABLE public.accounts_receivable (
  id uuid PRIMARY KEY, organization_id uuid NOT NULL, customer_id uuid NOT NULL, currency text NOT NULL,
  total_amount numeric NOT NULL, pending_balance numeric NOT NULL, status public.receivable_status NOT NULL, updated_at timestamptz, sales_order_id uuid
);
CREATE TABLE public.receivable_payments (
  id uuid PRIMARY KEY, organization_id uuid NOT NULL, account_receivable_id uuid NOT NULL,
  amount numeric NOT NULL CHECK (amount > 0), amount_ars numeric, currency text, exchange_rate numeric,
  payment_method public.payment_method_type, payment_date date, reference_number text, notes text, payment_group_id uuid,
  cancelled_at timestamptz, receipt_number text, receipt_pdf_url text, accounting_journal_entry_id uuid,
  accounting_informal_entry_id uuid, created_by uuid
);
CREATE TABLE public.customer_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, customer_id uuid, supplier_id uuid,
  amount numeric, remaining_amount numeric, currency text, source_payment_id uuid, notes text, created_at timestamptz DEFAULT now()
);
CREATE TABLE public.customer_credit_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, account_receivable_id uuid, customer_id uuid,
  customer_credit_id uuid, amount numeric, receivable_payment_id uuid, payment_date date, reference_number text, notes text
);
CREATE TABLE public.accounts_payable (
  id uuid PRIMARY KEY, organization_id uuid, supplier_id uuid, currency text, exchange_rate numeric,
  total_amount numeric NOT NULL, pending_balance numeric NOT NULL, due_date date, status text,
  purchase_order_id uuid, supplier_invoice_id uuid, created_at timestamptz
);
CREATE TABLE public.payable_payments (
  id uuid NOT NULL DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, account_payable_id uuid NOT NULL,
  amount numeric NOT NULL CHECK(amount > 0), amount_ars numeric, currency text, exchange_rate numeric, payment_method public.payment_method_type,
  payment_date date, reference_number text, notes text, status text, accounting_informal_entry_id uuid,
  accounting_journal_entry_id uuid, payment_group_id uuid, cancelled_at timestamptz, cancelled_by uuid, cancelled_reason text,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE public.supplier_credits (
  id uuid NOT NULL DEFAULT gen_random_uuid(), organization_id uuid, supplier_id uuid, currency text, amount numeric,
  remaining_amount numeric, source_payment_id uuid, notes text, created_at timestamptz DEFAULT now(), updated_at timestamptz
);
CREATE TABLE public.supplier_credit_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, supplier_credit_id uuid, payable_payment_id uuid,
  supplier_id uuid, account_payable_id uuid, amount numeric, payment_date date, reference_number text, notes text
);
CREATE TABLE public.sales_orders (id uuid PRIMARY KEY, sub_total numeric, total_amount numeric);
CREATE TABLE public.sales_order_items (sales_order_id uuid, product_id uuid, product_supplier_id_snapshot uuid);
CREATE TABLE public.commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, receivable_payment_id uuid, sales_order_id uuid,
  paid_amount numeric, commission_amount numeric, base_commission_rate numeric, extra_commission_rate numeric, supplier_commission_rate numeric
);
CREATE TABLE accounting.chart_of_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid, codigo text, nombre text, account_code text,
  tipo text, naturaleza text, permite_movimientos boolean, activa boolean DEFAULT true
);
CREATE TABLE accounting.accounting_rules (id uuid, tipo_evento text);
CREATE TABLE accounting.accounting_rule_lines (rule_id uuid, account_code text, lado text, formula text, es_seleccionable boolean, opciones_cuenta jsonb);
CREATE TABLE accounting.journal_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid, referencia_id uuid, referencia_tabla text, tipo_evento text,
  estado text DEFAULT 'ACTIVO', creado_at timestamptz DEFAULT now(), idempotency_key text UNIQUE
);
CREATE TABLE accounting.journal_entry_lines (journal_entry_id uuid, cuenta_id uuid NOT NULL, debe numeric, haber numeric);
CREATE FUNCTION accounting.create_journal_entry_transactional(org uuid, event text, reference_id uuid, reference_table text,
  date_value date, description text, lines jsonb, key text, actor uuid) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE journal_id uuid;
BEGIN
  SELECT id INTO journal_id FROM accounting.journal_entries WHERE idempotency_key=key;
  IF FOUND THEN RETURN journal_id; END IF;
  IF (SELECT sum((line->>'debe')::numeric-(line->>'haber')::numeric) FROM jsonb_array_elements(lines) line) <> 0 THEN
    RAISE EXCEPTION 'Unbalanced test journal';
  END IF;
  INSERT INTO accounting.journal_entries (org_id, referencia_id, referencia_tabla, tipo_evento, idempotency_key)
    VALUES (org, reference_id, reference_table, event, key) RETURNING id INTO journal_id;
  INSERT INTO accounting.journal_entry_lines
    SELECT journal_id, (line->>'cuenta_id')::uuid, (line->>'debe')::numeric, (line->>'haber')::numeric FROM jsonb_array_elements(lines) line;
  RETURN journal_id;
END $$;
CREATE FUNCTION accounting.create_contra_entry(original uuid, description text, key text, actor uuid) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE original_row accounting.journal_entries%ROWTYPE;
DECLARE id_result uuid;
BEGIN
  SELECT * INTO original_row FROM accounting.journal_entries WHERE id=original;
  SELECT accounting.create_journal_entry_transactional(original_row.org_id, 'CONTRA_ASIENTO', original,
    'accounting.journal_entries', CURRENT_DATE, description, jsonb_agg(jsonb_build_object('cuenta_id', cuenta_id, 'debe', haber, 'haber', debe)), key, actor)
    INTO id_result FROM accounting.journal_entry_lines WHERE journal_entry_id=original;
  RETURN id_result;
END $$;
CREATE TABLE accounting.informal_entries (org_id uuid, referencia_id uuid, referencia_tabla text, source_type text, estado_formalizacion text);
CREATE TABLE accounting.treasury_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid, operation_key text, operation_type text,
  request_hash text, result_table text, result_id uuid, journal_entry_id uuid, movement_id uuid, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(), UNIQUE(org_id, operation_key)
);
CREATE TABLE accounting.received_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid, operation_id uuid REFERENCES accounting.treasury_operations(id),
  receivable_payment_id uuid UNIQUE REFERENCES public.receivable_payments(id) ON DELETE SET NULL, numero_cheque text, banco_emisor text,
  importe numeric CHECK(importe > 0), fecha_emision date, fecha_vencimiento date, tipo text, librador text,
  librador_id uuid, notas text, creado_por uuid, estado text DEFAULT 'EN_CARTERA',
  deposit_slip_id uuid, journal_entry_id uuid, creado_at timestamptz DEFAULT now(), actualizado_at timestamptz DEFAULT now()
);
CREATE TABLE accounting.received_check_endorsements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid, received_check_id uuid CONSTRAINT uq_received_check_endorsements_check UNIQUE REFERENCES accounting.received_checks(id),
  payable_payment_id uuid, account_payable_id uuid, supplier_id uuid, operation_id uuid,
  endorsement_date date, amount_snapshot numeric, created_by uuid, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
);
CREATE TABLE accounting.treasury_bank_accounts (id uuid PRIMARY KEY, org_id uuid, moneda text, activa boolean);
CREATE TABLE accounting.issued_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid, operation_id uuid, cuenta_bancaria_id uuid,
  numero_cheque text, importe numeric CHECK(importe>0), fecha_emision date, fecha_debito date, tipo text,
  beneficiario text, beneficiario_id uuid, notas text, referencia_pago_id uuid, referencia_pago_tabla text, creado_por uuid
);
INSERT INTO accounting.chart_of_accounts (org_id,codigo,nombre,account_code,tipo,naturaleza,permite_movimientos) VALUES
  (md5('org')::uuid,'1','Deudores','AR_DEUDORES_VENTAS','ACTIVO','DEUDORA',true),
  (md5('org')::uuid,'2','Valores a depositar','VALORES_A_DEPOSITAR','ACTIVO','DEUDORA',true),
  (md5('org')::uuid,'3','Proveedores','AP_PROVEEDORES','PASIVO','ACREEDORA',true);
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
INSERT INTO public.organizations(id) VALUES (md5('org')::uuid), (md5('another-org')::uuid);
INSERT INTO public.accounts_receivable(id, organization_id, customer_id, currency, total_amount, pending_balance, status, updated_at)
SELECT md5('account-'||n)::uuid, md5('org')::uuid, md5('customer')::uuid, 'ARS', 1000, 1000, 'PENDING', now()
FROM generate_series(1, 8) n;

\ir ../migrations/20261221152539_receivable_payment_withholdings.sql
\ir ../../services/accounting/migrations/034_receivable_withholdings.sql

DO $$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class
      WHERE oid = 'accounting.received_check_endorsement_allocations'::regclass)
    OR has_table_privilege('anon', 'accounting.received_check_endorsement_allocations', 'SELECT,INSERT,UPDATE,DELETE')
    OR has_table_privilege('authenticated', 'accounting.received_check_endorsement_allocations', 'SELECT,INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION 'Endorsement allocations must be private to the accounting service';
  END IF;
END $$;

CREATE FUNCTION public.fixture_settle(account_no int, payment_name text, cash numeric, retained numeric, expected numeric, extra jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.mutate_receivable_withholding_payment(md5('org')::uuid, md5('account-'||account_no)::uuid,
    md5(payment_name)::uuid, 'create', jsonb_build_object('amount', cash, 'currency', 'ARS', 'payment_method', 'transferencia',
    'payment_date','2026-12-21', 'withholdings', CASE WHEN retained > 0 THEN jsonb_build_array(jsonb_build_object('type','iibb','amount',retained)) ELSE '[]'::jsonb END) || extra,
    '{}', expected)
$$;

SELECT set_config('test.user', md5('user')::uuid::text, false);
SET ROLE authenticated;
DO $$
DECLARE result jsonb;
BEGIN
  -- The ordinary collection and the retained collection use the same balance lock.
  PERFORM public.fixture_settle(1, 'ordinary', 800, 0, 1000);
  BEGIN
    PERFORM public.fixture_settle(1, 'stale', 300, 100, 1000);
    RAISE EXCEPTION 'A stale payment unexpectedly succeeded';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'El saldo cambió%' THEN RAISE; END IF;
  END;
  PERFORM public.fixture_settle(1, 'retained', 100, 100, 200);
  IF (SELECT pending_balance FROM accounts_receivable WHERE id = md5('account-1')::uuid) <> 0
    OR (SELECT sum(amount + withholding_total) FROM receivable_payments WHERE account_receivable_id = md5('account-1')::uuid) <> 1000
  THEN RAISE EXCEPTION 'The combined collections failed to settle the account'; END IF;

  -- A direct cheque RPC without the permission/physical cheque is rejected.
  BEGIN
    PERFORM public.fixture_settle(2, 'unauthorized-check', 900, 100, 1000, '{"payment_method":"cheque"}');
    RAISE EXCEPTION 'Unauthorized cheque unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('test.treasury', 'yes', true);
  BEGIN
    PERFORM public.fixture_settle(2, 'invalid-check', 900, 100, 1000,
      '{"payment_method":"cheque","received_check":{"numeroCheque":"1","fechaEmision":"2026-12-21","fechaVencimiento":"2026-12-21"}}');
    RAISE EXCEPTION 'Invalid cheque unexpectedly succeeded';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Datos del cheque inválidos' THEN RAISE; END IF;
  END;
  IF EXISTS (SELECT 1 FROM receivable_payments WHERE account_receivable_id = md5('account-2')::uuid) THEN
    RAISE EXCEPTION 'Invalid cheque left a receipt';
  END IF;
  PERFORM public.fixture_settle(2, 'valid-check', 900, 100, 1000,
    '{"payment_method":"cheque","received_check":{"numeroCheque":"1","bancoEmisor":"Test","fechaEmision":"2026-12-21","fechaVencimiento":"2026-12-22","librador":"Third party"}}');

  -- A credit and withholding settle the remaining balance atomically.
  INSERT INTO customer_credits (id,organization_id,customer_id,amount,remaining_amount,currency)
    VALUES(md5('credit')::uuid,md5('org')::uuid,md5('customer')::uuid,100,100,'ARS');
  PERFORM public.fixture_settle(3,'combined',800,100,1000,'{"credit_amount":100}');
  IF (SELECT remaining_amount FROM customer_credits WHERE id = md5('credit')::uuid) <> 0 THEN
    RAISE EXCEPTION 'Credit not consumed';
  END IF;
  BEGIN
    PERFORM public.fixture_settle(4,'credit-duplicated',800,100,1000,'{"credit_amount":100}');
    RAISE EXCEPTION 'Credit unexpectedly reused';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Crédito insuficiente' THEN RAISE; END IF;
  END;
  IF EXISTS (SELECT 1 FROM receivable_payments WHERE id = md5('credit-duplicated')::uuid) THEN
    RAISE EXCEPTION 'Failed credit application left a payment';
  END IF;

  -- Retention-only receipt, edit, deletion and ordinary overpayment credit.
  PERFORM public.fixture_settle(4,'retention-only',0,200,1000);
  SELECT public.mutate_receivable_withholding_payment(md5('org')::uuid,md5('account-4')::uuid,md5('retention-only')::uuid,'update',
    '{"amount":0,"currency":"ARS","payment_method":"transferencia","payment_date":"2026-12-21","withholdings":[{"type":"iva","amount":300}]}','{}',800) INTO result;
  IF (result->>'pendingBalance')::numeric <> 700 THEN RAISE EXCEPTION 'Incorrect edited balance'; END IF;
  SELECT public.mutate_receivable_withholding_payment(md5('org')::uuid,md5('account-4')::uuid,md5('retention-only')::uuid,'delete') INTO result;
  IF (result->>'pendingBalance')::numeric <> 1000 THEN RAISE EXCEPTION 'Incorrect reopened balance'; END IF;
  SELECT public.fixture_settle(5,'overpayment',1200,0,1000) INTO result;
  IF (result->>'creditGenerated')::numeric <> 200 THEN RAISE EXCEPTION 'Incorrect overpayment'; END IF;
  SELECT public.mutate_receivable_withholding_payment(md5('org')::uuid,md5('account-5')::uuid,md5('overpayment')::uuid,'delete') INTO result;
  IF (result->>'pendingBalance')::numeric <> 1000 OR EXISTS (SELECT 1 FROM customer_credits WHERE source_payment_id = md5('overpayment')::uuid)
    THEN RAISE EXCEPTION 'Overpayment credit left behind'; END IF;

  -- A multi-invoice operation must roll back in its entirety on a stale row.
  BEGIN
    PERFORM public.register_bulk_withholding_payments(md5('org')::uuid, md5('customer')::uuid,md5('bulk')::uuid,
      jsonb_build_array(
        jsonb_build_object('accountId',md5('account-6')::uuid,'paymentId',md5('bulk-6')::uuid,'expectedPending',1000,'payment','{"amount":100,"currency":"ARS","payment_method":"transferencia","payment_date":"2026-12-21"}'::jsonb),
        jsonb_build_object('accountId',md5('account-7')::uuid,'paymentId',md5('bulk-7')::uuid,'expectedPending',999,'payment','{"amount":100,"currency":"ARS","payment_method":"transferencia","payment_date":"2026-12-21"}'::jsonb)
      ));
    RAISE EXCEPTION 'Stale bulk payment unexpectedly succeeded';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'El saldo cambió%' THEN RAISE; END IF;
  END;
  IF EXISTS (SELECT 1 FROM receivable_payments WHERE payment_group_id = md5('bulk')::uuid) THEN
    RAISE EXCEPTION 'Bulk payment partially persisted';
  END IF;
END $$;
RESET ROLE;
SELECT set_config('test.user', '', false);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM accounting.received_checks WHERE receivable_payment_id = md5('valid-check')::uuid
    AND importe = 900 AND librador_id = md5('customer')::uuid) THEN
    RAISE EXCEPTION 'Missing or incorrect linked cheque';
  END IF;
END $$;


-- Corrections after a journal was posted, including removal of the last
-- withholding and cancellation afterwards, must reverse all ledger entries.
SELECT set_config('test.user', md5('user')::uuid::text, false);
SET ROLE authenticated;
SELECT public.fixture_settle(4, 'posted-receipt', 800, 100, 1000);
RESET ROLE;
SELECT accounting.create_journal_entry_transactional(md5('org')::uuid, 'COBRO', md5('posted-receipt')::uuid,
  'receivable_payments', CURRENT_DATE, 'Test posted collection',
  jsonb_build_array(
    jsonb_build_object('cuenta_id',(SELECT id FROM accounting.chart_of_accounts WHERE account_code='VALORES_A_DEPOSITAR'),'debe',800,'haber',0),
    jsonb_build_object('cuenta_id',(SELECT id FROM accounting.chart_of_accounts WHERE account_code='RETENCIONES_IIBB'),'debe',100,'haber',0),
    jsonb_build_object('cuenta_id',(SELECT id FROM accounting.chart_of_accounts WHERE account_code='AR_DEUDORES_VENTAS'),'debe',0,'haber',900)
  ), 'posted-test', md5('user')::uuid);
SET ROLE authenticated;
DO $$
DECLARE result jsonb;
BEGIN
  SELECT public.mutate_receivable_withholding_payment(md5('org')::uuid,md5('account-4')::uuid,md5('posted-receipt')::uuid,'update',
    '{"amount":900,"currency":"ARS","payment_method":"transferencia","payment_date":"2026-12-21","withholdings":[]}','{}',100) INTO result;
  IF (result->>'pendingBalance')::numeric <> 100 THEN RAISE EXCEPTION 'Incorrect balance after cash correction'; END IF;
  SELECT public.mutate_receivable_withholding_payment(md5('org')::uuid,md5('account-4')::uuid,md5('posted-receipt')::uuid,'delete') INTO result;
  IF (result->>'pendingBalance')::numeric <> 1000 THEN RAISE EXCEPTION 'Incorrect balance after posted cancellation'; END IF;
END $$;
RESET ROLE;
SELECT set_config('test.user', '', false);
DO $$
BEGIN
  IF (SELECT count(*) FROM accounting.journal_entries WHERE tipo_evento='COBRO_RETENCION_AJUSTE' AND referencia_id=md5('posted-receipt')::uuid) <> 1
     OR (SELECT count(*) FROM accounting.journal_entries WHERE tipo_evento='CONTRA_ASIENTO') <> 2
     OR EXISTS (SELECT cuenta_id FROM accounting.journal_entry_lines GROUP BY cuenta_id HAVING sum(debe-haber) <> 0)
  THEN RAISE EXCEPTION 'Incorrect correction or cancellation journal'; END IF;
END $$;

-- Used by the accounting service integration test after the SQL assertions.
INSERT INTO public.accounts_payable(id, organization_id, supplier_id, currency, total_amount, pending_balance, due_date, status) VALUES
  (md5('payable-1')::uuid, md5('org')::uuid, md5('supplier')::uuid, 'ARS',700,700,'2026-12-01','PENDING'),
  (md5('payable-2')::uuid, md5('org')::uuid, md5('supplier')::uuid, 'ARS',300,300,'2026-12-02','PENDING');
INSERT INTO accounting.treasury_operations(id,org_id,operation_key,operation_type,request_hash)
  VALUES(md5('manual-operation')::uuid,md5('org')::uuid,'fixture-manual','RECEIVED_CHECK_CREATE','fixture');
INSERT INTO accounting.received_checks(id,org_id,operation_id,numero_cheque,banco_emisor,importe,fecha_emision,fecha_vencimiento,tipo)
  VALUES(md5('manual-check')::uuid,md5('org')::uuid,md5('manual-operation')::uuid,'manual','Test',200,'2026-12-01','2026-12-22','CDF');


INSERT INTO public.accounts_payable(id,organization_id,supplier_id,currency,total_amount,pending_balance,due_date,status) VALUES
  (md5('payable-own')::uuid,md5('org')::uuid,md5('own-supplier')::uuid,'USD',100,100,'2026-12-01','PENDING'),
  (md5('payable-race')::uuid,md5('org')::uuid,md5('race-supplier')::uuid,'ARS',1000,1000,'2026-12-01','PENDING');
INSERT INTO accounting.treasury_bank_accounts VALUES(md5('test-bank')::uuid,md5('org')::uuid,'ARS',true);
INSERT INTO accounting.treasury_operations(id,org_id,operation_key,operation_type,request_hash)
  VALUES(md5('race-check-operation')::uuid,md5('org')::uuid,'fixture-race','RECEIVED_CHECK_CREATE','fixture');
INSERT INTO accounting.received_checks(id,org_id,operation_id,numero_cheque,banco_emisor,importe,fecha_emision,fecha_vencimiento,tipo)
  VALUES(md5('race-check')::uuid,md5('org')::uuid,md5('race-check-operation')::uuid,'race','Test',400,'2026-12-01','2026-12-22','CDF');

SELECT set_config('test.user',md5('user')::uuid::text,false);
SELECT set_config('test.treasury','yes',false);
SET ROLE authenticated;
SELECT public.mutate_payable_settlement(md5('org')::uuid,md5('payable-own')::uuid,md5('own-cheque')::uuid,'create',
 jsonb_build_object('amount',50,'currency','USD','exchange_rate',1200,'payment_method','e-cheq','payment_date','2026-12-21',
   'issued_check',jsonb_build_object('cuentaBancariaId',md5('test-bank')::uuid,'numeroCheque','own','fechaEmision','2026-12-21',
   'fechaDebito','2026-12-22','beneficiario','Supplier')),100);
RESET ROLE;
SELECT set_config('test.user','',false);
DO $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM accounting.issued_checks WHERE referencia_pago_id=md5('own-cheque')::uuid AND importe=60000 AND tipo='ECH')
    OR (SELECT pending_balance FROM public.accounts_payable WHERE id=md5('payable-own')::uuid)<>50 THEN
    RAISE EXCEPTION 'Invalid own cheque settlement';
  END IF;
END $$;
