-- Motivos explícitos: no se infieren de visitas sin venta.
CREATE TABLE public.molinos_no_purchase_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id),
  seller_id uuid NOT NULL,
  visit_date date NOT NULL,
  reason char(3) NOT NULL CHECK (reason IN ('001','002','003','004','005')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, customer_id, seller_id, visit_date)
);
CREATE INDEX molinos_no_purchase_events_period_idx
  ON public.molinos_no_purchase_events (organization_id, visit_date);
ALTER TABLE public.molinos_no_purchase_events ENABLE ROW LEVEL SECURITY;
-- Sin políticas públicas: sólo se accede desde rutas admin, mediante cliente de servicio
-- y siempre filtrando por organización.
