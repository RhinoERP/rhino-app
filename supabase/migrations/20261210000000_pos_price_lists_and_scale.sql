-- Venta directa (caja): listas de precio que se cambian con F3 y etiquetas de
-- balanza. Se puede correr más de una vez sin error.

-- Lista 1 es la general de siempre (direct_sale_prices / recargo). Estas son
-- las listas 2, 3, … (ej.: "Horma entera", "Media horma").
CREATE TABLE IF NOT EXISTS public.pos_price_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position BETWEEN 2 AND 9),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  -- % sobre el precio general para los productos sin precio propio.
  adjustment_percent numeric(6, 2) NOT NULL DEFAULT 0
    CHECK (adjustment_percent BETWEEN -90 AND 500),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, position)
);

CREATE TABLE IF NOT EXISTS public.pos_price_list_items (
  list_id uuid NOT NULL REFERENCES public.pos_price_lists(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  price numeric(18, 2) NOT NULL CHECK (price > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (list_id, product_id)
);

CREATE INDEX IF NOT EXISTS pos_price_list_items_org_idx
  ON public.pos_price_list_items (organization_id);

-- Formato de las etiquetas de balanza (EAN-13 con PLU y peso o importe).
CREATE TABLE IF NOT EXISTS public.pos_scale_settings (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  label_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.pos_price_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_price_list_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_scale_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pos_price_lists read" ON public.pos_price_lists;
CREATE POLICY "pos_price_lists read" ON public.pos_price_lists
  FOR SELECT USING (
    public.user_has_org_permission('pos.manage', organization_id)
    OR public.user_has_org_permission('organization.admin', organization_id)
  );

DROP POLICY IF EXISTS "pos_price_list_items read" ON public.pos_price_list_items;
CREATE POLICY "pos_price_list_items read" ON public.pos_price_list_items
  FOR SELECT USING (
    public.user_has_org_permission('pos.manage', organization_id)
    OR public.user_has_org_permission('organization.admin', organization_id)
  );

DROP POLICY IF EXISTS "pos_scale_settings read" ON public.pos_scale_settings;
CREATE POLICY "pos_scale_settings read" ON public.pos_scale_settings
  FOR SELECT USING (
    public.user_has_org_permission('pos.manage', organization_id)
    OR public.user_has_org_permission('organization.admin', organization_id)
  );

-- Las escrituras van por el servidor (clave de servicio) con el permiso
-- chequeado en código.
GRANT SELECT ON
  public.pos_price_lists,
  public.pos_price_list_items,
  public.pos_scale_settings
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.pos_price_lists,
  public.pos_price_list_items,
  public.pos_scale_settings
TO service_role;
