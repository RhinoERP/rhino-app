-- Costos (Kardex): configuración por empresa, gastos de compra que se suman
-- al costo y registro de cada actualización automática del costo.
-- Se puede correr más de una vez sin error.

CREATE TABLE IF NOT EXISTS public.cost_settings (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  -- PPP = promedio ponderado; PEPS = primero en entrar, primero en salir.
  method text NOT NULL DEFAULT 'PPP' CHECK (method IN ('PPP', 'PEPS')),
  -- Suma flete y gastos de la compra, repartidos por valor.
  include_extra_costs boolean NOT NULL DEFAULT false,
  -- Impuestos de compra que no se recuperan (percepciones, internos…).
  non_recoverable_tax_ids uuid[] NOT NULL DEFAULT '{}',
  -- Al recibir una compra, el costo del producto pasa a ser el del Kardex.
  auto_update_cost boolean NOT NULL DEFAULT true,
  -- % de diferencia entre compras que dispara la alerta de salto de costo.
  cost_jump_pct numeric(6, 2) NOT NULL DEFAULT 15 CHECK (cost_jump_pct BETWEEN 1 AND 500),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

CREATE TABLE IF NOT EXISTS public.purchase_extra_costs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  concept text NOT NULL CHECK (length(trim(concept)) > 0),
  -- En pesos.
  amount numeric(18, 2) NOT NULL CHECK (amount > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid
);

CREATE INDEX IF NOT EXISTS purchase_extra_costs_order_idx
  ON public.purchase_extra_costs (organization_id, purchase_order_id);

CREATE TABLE IF NOT EXISTS public.product_cost_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  price_list_item_id uuid,
  previous_cost numeric(18, 4),
  new_cost numeric(18, 4) NOT NULL,
  method text NOT NULL,
  -- 'compra' (automático al recibir) o 'manual' (botón en Costos).
  origin text NOT NULL DEFAULT 'compra',
  purchase_receipt_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid
);

CREATE INDEX IF NOT EXISTS product_cost_updates_product_idx
  ON public.product_cost_updates (organization_id, product_id, created_at DESC);

ALTER TABLE public.cost_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_extra_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_cost_updates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cost_settings read" ON public.cost_settings;
CREATE POLICY "cost_settings read" ON public.cost_settings
  FOR SELECT USING (
    public.user_has_org_permission('organization.admin', organization_id)
    OR public.user_has_org_permission('inventory.manage', organization_id)
    OR public.user_has_org_permission('columns.view_cost', organization_id)
  );

DROP POLICY IF EXISTS "purchase_extra_costs read" ON public.purchase_extra_costs;
CREATE POLICY "purchase_extra_costs read" ON public.purchase_extra_costs
  FOR SELECT USING (
    public.user_has_org_permission('organization.admin', organization_id)
    OR public.user_has_org_permission('inventory.manage', organization_id)
    OR public.user_has_org_permission('columns.view_cost', organization_id)
  );

DROP POLICY IF EXISTS "product_cost_updates read" ON public.product_cost_updates;
CREATE POLICY "product_cost_updates read" ON public.product_cost_updates
  FOR SELECT USING (
    public.user_has_org_permission('organization.admin', organization_id)
    OR public.user_has_org_permission('inventory.manage', organization_id)
    OR public.user_has_org_permission('columns.view_cost', organization_id)
  );

-- Las escrituras van por el servidor (clave de servicio) con el permiso
-- chequeado en código.
GRANT SELECT ON
  public.cost_settings,
  public.purchase_extra_costs,
  public.product_cost_updates
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.cost_settings,
  public.purchase_extra_costs,
  public.product_cost_updates
TO service_role;
