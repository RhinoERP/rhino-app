-- Tablero de Reportes: objetivos específicos y clientes volumétricos.
-- Independiente de IA Comercial; los reportes solo los leen mediante acciones
-- autenticadas y acotadas a la organización.
CREATE TABLE public.report_dashboard_kpi_goals (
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
CREATE INDEX report_dashboard_kpi_goals_period_idx
  ON public.report_dashboard_kpi_goals (organization_id, period_month);

CREATE TABLE public.report_dashboard_customer_flags (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  volumetric boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, customer_id)
);

ALTER TABLE public.report_dashboard_kpi_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_dashboard_customer_flags ENABLE ROW LEVEL SECURITY;
-- Solo el servidor, después de validar membresía y permisos, usa la clave de
-- servicio para acceder a estas tablas; no exponerlas directamente al cliente.
REVOKE ALL ON public.report_dashboard_kpi_goals, public.report_dashboard_customer_flags
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.report_dashboard_kpi_goals, public.report_dashboard_customer_flags
  TO service_role;
