-- Costos: cierre de mes. Foto fija del stock valuado al último día del mes,
-- que no cambia aunque después se carguen movimientos atrasados.
-- Se puede correr más de una vez sin error.

CREATE TABLE IF NOT EXISTS public.cost_closings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  -- 'YYYY-MM'
  period text NOT NULL CHECK (period ~ '^\d{4}-\d{2}$'),
  as_of date NOT NULL,
  method text NOT NULL CHECK (method IN ('PPP', 'PEPS')),
  total_qty numeric(20, 4) NOT NULL DEFAULT 0,
  total_value numeric(20, 2) NOT NULL DEFAULT 0,
  total_replacement numeric(20, 2) NOT NULL DEFAULT 0,
  products integer NOT NULL DEFAULT 0,
  -- Costo de lo vendido, venta neta y merma del mes (para comparar meses).
  cogs numeric(20, 2) NOT NULL DEFAULT 0,
  net_sales numeric(20, 2) NOT NULL DEFAULT 0,
  shrinkage numeric(20, 2) NOT NULL DEFAULT 0,
  notes text,
  closed_at timestamptz NOT NULL DEFAULT now(),
  closed_by uuid,
  UNIQUE (organization_id, period)
);

CREATE TABLE IF NOT EXISTS public.cost_closing_items (
  closing_id uuid NOT NULL REFERENCES public.cost_closings(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id uuid NOT NULL,
  product_name text NOT NULL,
  category text,
  supplier text,
  qty numeric(20, 4) NOT NULL,
  unit_cost numeric(18, 4) NOT NULL,
  value numeric(20, 2) NOT NULL,
  replacement_cost numeric(18, 4),
  PRIMARY KEY (closing_id, product_id)
);

CREATE INDEX IF NOT EXISTS cost_closing_items_org_idx
  ON public.cost_closing_items (organization_id);

ALTER TABLE public.cost_closings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cost_closing_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cost_closings read" ON public.cost_closings;
CREATE POLICY "cost_closings read" ON public.cost_closings
  FOR SELECT USING (
    public.user_has_org_permission('organization.admin', organization_id)
    OR public.user_has_org_permission('inventory.manage', organization_id)
    OR public.user_has_org_permission('columns.view_cost', organization_id)
  );

DROP POLICY IF EXISTS "cost_closing_items read" ON public.cost_closing_items;
CREATE POLICY "cost_closing_items read" ON public.cost_closing_items
  FOR SELECT USING (
    public.user_has_org_permission('organization.admin', organization_id)
    OR public.user_has_org_permission('inventory.manage', organization_id)
    OR public.user_has_org_permission('columns.view_cost', organization_id)
  );

GRANT SELECT ON public.cost_closings, public.cost_closing_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.cost_closings,
  public.cost_closing_items
TO service_role;
