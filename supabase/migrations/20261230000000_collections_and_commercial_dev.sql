-- Tablero de cobranzas (compromisos de pago, objetivos, etapas) y precios de
-- la competencia. Se leen con la clave de servicio, siempre por organización.

CREATE TABLE IF NOT EXISTS public.collection_promises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  amount numeric NOT NULL CHECK (amount > 0),
  promised_date date NOT NULL,
  note text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz
);

CREATE INDEX IF NOT EXISTS collection_promises_org_date
  ON public.collection_promises (organization_id, promised_date);

CREATE TABLE IF NOT EXISTS public.collection_settings (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  overdue_max numeric,
  overdue_pct_max numeric,
  dso_max numeric,
  stages jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

CREATE TABLE IF NOT EXISTS public.competitor_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  competitor text NOT NULL,
  price numeric NOT NULL CHECK (price > 0),
  -- Precio por unidad o por kilo, igual que nuestra lista.
  observed_at date NOT NULL DEFAULT current_date,
  place text,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  note text,
  source text NOT NULL DEFAULT 'web',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS competitor_prices_org_product
  ON public.competitor_prices (organization_id, product_id, observed_at DESC);

ALTER TABLE public.collection_promises ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collection_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitor_prices ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_promises,
  public.collection_settings, public.competitor_prices TO service_role;

-- Rentabilidad: impuestos sobre la venta y costo financiero de los plazos.
ALTER TABLE public.cost_settings
  ADD COLUMN IF NOT EXISTS iibb_pct numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS bank_tax_pct numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS monthly_rate_pct numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS supplier_days numeric;
