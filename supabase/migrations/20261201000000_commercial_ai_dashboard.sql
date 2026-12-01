-- IA Comercial · Tablero comercial (avance del vendedor, comprador / no
-- comprador, proveedores clave). Se puede correr más de una vez sin error.

-- ============ Objetivos del tablero ============
-- Además del objetivo en pesos (commercial_ai_goals), cada vendedor puede tener:
--   unidades            → unidades del mes
--   puntos_venta        → clientes distintos con compra en el mes
--   categoria           → unidades de una categoría (ref = categoría)
--   proveedor_clientes  → clientes distintos que compran algo del proveedor
--   marca_clientes      → clientes que compran la marca/producto (ref)
--   marca_unidades      → unidades de la marca/producto (ref)
CREATE TABLE IF NOT EXISTS public.commercial_ai_kpi_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  period_month date NOT NULL CHECK (extract(day FROM period_month) = 1),
  seller_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN (
    'unidades', 'puntos_venta', 'categoria',
    'proveedor_clientes', 'marca_clientes', 'marca_unidades'
  )),
  supplier text NOT NULL DEFAULT '',
  ref text NOT NULL DEFAULT '',
  target numeric(18, 2) NOT NULL CHECK (target >= 0),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (organization_id, period_month, seller_id, kind, supplier, ref)
);

CREATE INDEX IF NOT EXISTS commercial_ai_kpi_goals_period_idx
  ON public.commercial_ai_kpi_goals (organization_id, period_month);

-- ============ Clientes volumétricos (subdistribuidores) ============
-- Suman a la facturación del vendedor, pero no a unidades ni puntos de venta.
CREATE TABLE IF NOT EXISTS public.commercial_ai_customer_flags (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  volumetric boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, customer_id)
);

-- ============ Mensajes de WhatsApp esperando el botón "Ver reporte" ============
CREATE TABLE IF NOT EXISTS public.commercial_ai_whatsapp_pending (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS commercial_ai_whatsapp_pending_user_idx
  ON public.commercial_ai_whatsapp_pending (organization_id, user_id);

-- ============ RLS ============
ALTER TABLE public.commercial_ai_kpi_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_ai_customer_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_ai_whatsapp_pending ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "commercial_ai_kpi_goals read" ON public.commercial_ai_kpi_goals;
CREATE POLICY "commercial_ai_kpi_goals read" ON public.commercial_ai_kpi_goals
  FOR SELECT USING (public.can_use_commercial_ai(organization_id));
DROP POLICY IF EXISTS "commercial_ai_kpi_goals manage" ON public.commercial_ai_kpi_goals;
CREATE POLICY "commercial_ai_kpi_goals manage" ON public.commercial_ai_kpi_goals
  FOR ALL USING (public.can_manage_commercial_ai(organization_id))
  WITH CHECK (public.can_manage_commercial_ai(organization_id));

DROP POLICY IF EXISTS "commercial_ai_customer_flags read" ON public.commercial_ai_customer_flags;
CREATE POLICY "commercial_ai_customer_flags read" ON public.commercial_ai_customer_flags
  FOR SELECT USING (public.can_use_commercial_ai(organization_id));
DROP POLICY IF EXISTS "commercial_ai_customer_flags manage" ON public.commercial_ai_customer_flags;
CREATE POLICY "commercial_ai_customer_flags manage" ON public.commercial_ai_customer_flags
  FOR ALL USING (public.can_manage_commercial_ai(organization_id))
  WITH CHECK (public.can_manage_commercial_ai(organization_id));

-- Los pendientes solo los usa el servidor (clave de servicio).

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.commercial_ai_kpi_goals,
  public.commercial_ai_customer_flags
TO authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.commercial_ai_whatsapp_pending
TO service_role;
