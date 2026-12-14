-- Archival CHESS purchase reconciliation. Requires the purchase-history schema.
-- No changes to operational AP, payments, inventory or accounting.
BEGIN;

CREATE TABLE IF NOT EXISTS public.historical_purchase_payment_imports (
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  dataset_key text NOT NULL,
  fingerprint text NOT NULL,
  manifest jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, dataset_key),
  UNIQUE (id, organization_id)
);

CREATE TABLE IF NOT EXISTS public.historical_purchase_payment_orders (
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL,
  import_id uuid NOT NULL,
  source_key text NOT NULL,
  company_code text NOT NULL,
  supplier_chess_code text NOT NULL,
  order_number text NOT NULL,
  issue_date date NOT NULL,
  source_status text NOT NULL CHECK (source_status IN ('CANCELADA','EMITIDO')),
  currency text NOT NULL CHECK (currency = 'ARS'),
  total_amount numeric NOT NULL CHECK (total_amount >= 0),
  exchange_rate numeric NOT NULL CHECK (exchange_rate > 0),
  total_local numeric NOT NULL,
  net_delivery numeric NOT NULL,
  FOREIGN KEY (import_id, organization_id)
    REFERENCES public.historical_purchase_payment_imports(id, organization_id),
  UNIQUE (organization_id, source_key),
  UNIQUE (id, organization_id)
);

CREATE TABLE IF NOT EXISTS public.historical_purchase_payment_applications (
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL,
  order_id uuid NOT NULL,
  historical_document_id uuid,
  document_source_key text,
  document_code text NOT NULL CHECK (document_code IN ('FC','ND','ME','NC','MI','AN')),
  document_letter text NOT NULL,
  document_series text NOT NULL,
  document_number text NOT NULL,
  delivery_amount numeric NOT NULL CHECK (delivery_amount >= 0),
  match_status text NOT NULL CHECK (match_status IN
    ('MATCHED','NO_DOCUMENT','EXCLUDED','AMBIGUOUS','ADVANCE','INVALID_KEY')),
  source_file text NOT NULL,
  source_sha256 text NOT NULL,
  source_row integer NOT NULL CHECK (source_row > 1),
  raw_data jsonb NOT NULL,
  CHECK ((match_status = 'MATCHED') = (historical_document_id IS NOT NULL)),
  FOREIGN KEY (order_id, organization_id)
    REFERENCES public.historical_purchase_payment_orders(id, organization_id),
  FOREIGN KEY (historical_document_id, organization_id)
    REFERENCES public.historical_purchase_documents(id, organization_id),
  UNIQUE (organization_id, source_file, source_row),
  UNIQUE (id, organization_id)
);
CREATE INDEX IF NOT EXISTS historical_purchase_payment_apps_document
  ON public.historical_purchase_payment_applications(organization_id, historical_document_id);
CREATE INDEX IF NOT EXISTS historical_purchase_payment_apps_order
  ON public.historical_purchase_payment_applications(organization_id, order_id);

CREATE TABLE IF NOT EXISTS public.historical_purchase_reconciliations (
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL,
  import_id uuid NOT NULL,
  historical_document_id uuid NOT NULL,
  document_source_key text NOT NULL,
  currency text NOT NULL CHECK (currency = 'ARS'),
  original_total numeric NOT NULL,
  settled_amount numeric NOT NULL CHECK (settled_amount >= 0),
  issued_amount numeric NOT NULL CHECK (issued_amount >= 0),
  unexplained_amount numeric,
  status text NOT NULL CHECK (status IN
    ('SETTLED','PARTIAL','UNVERIFIED','ZERO_TOTAL','CREDIT_APPLIED',
     'CREDIT_PARTIAL','CREDIT_UNVERIFIED','OVERAPPLIED','REVIEW')),
  evidence jsonb NOT NULL,
  FOREIGN KEY (import_id, organization_id)
    REFERENCES public.historical_purchase_payment_imports(id, organization_id),
  FOREIGN KEY (historical_document_id, organization_id)
    REFERENCES public.historical_purchase_documents(id, organization_id),
  UNIQUE (organization_id, historical_document_id)
);

-- Same read scope as the existing purchase archive. Clients cannot mutate it.
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'historical_purchase_payment_imports', 'historical_purchase_payment_orders',
    'historical_purchase_payment_applications', 'historical_purchase_reconciliations'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('DROP POLICY IF EXISTS history_payment_read ON public.%I', table_name);
    EXECUTE format('CREATE POLICY history_payment_read ON public.%I FOR SELECT TO authenticated USING (public.can_read_chess_purchase_history(organization_id))', table_name);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', table_name);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', table_name);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', table_name);
  END LOOP;
END $$;

COMMENT ON COLUMN public.historical_purchase_reconciliations.settled_amount IS
  'Historical Entrega applied to this document. Includes settlements using credits; not necessarily cash paid.';
COMMENT ON COLUMN public.historical_purchase_reconciliations.unexplained_amount IS
  'Unexplained difference in source files, not a confirmed collectible/payable balance. NULL without evidence.';
COMMENT ON TABLE public.historical_purchase_payment_applications IS
  'One row per original payment-export line. AN is a historical advance, not proof of current available credit.';
NOTIFY pgrst, 'reload schema';
COMMIT;
