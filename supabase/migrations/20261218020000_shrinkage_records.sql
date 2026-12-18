-- Merma: motivos por empresa, registro de cada merma (con aprobación) y
-- configuración (monto que pide aprobación, objetivo de merma, aviso).

CREATE TABLE IF NOT EXISTS public.shrinkage_motives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code text,
  name text NOT NULL,
  -- normal: parte del negocio (vencido, degustación) → costo de ventas.
  -- anormal: evitable (rotura, robo) → pérdida.
  kind text NOT NULL DEFAULT 'anormal' CHECK (kind IN ('normal', 'anormal')),
  -- Solo un administrador lo carga sin aprobación (ej. faltante o robo).
  restricted boolean NOT NULL DEFAULT false,
  -- Monto propio desde el que pide aprobación (null = el general).
  approval_threshold numeric,
  sort integer NOT NULL DEFAULT 100,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS shrinkage_motives_org_name
  ON public.shrinkage_motives (organization_id, lower(name));

CREATE TABLE IF NOT EXISTS public.shrinkage_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  lot_id uuid NOT NULL REFERENCES public.product_lots(id) ON DELETE CASCADE,
  warehouse_id uuid,
  motive_id uuid REFERENCES public.shrinkage_motives(id) ON DELETE SET NULL,
  motive_name text NOT NULL,
  kind text NOT NULL DEFAULT 'anormal' CHECK (kind IN ('normal', 'anormal')),
  quantity numeric NOT NULL CHECK (quantity > 0),
  unit_quantity numeric,
  unit_cost numeric NOT NULL DEFAULT 0,
  value numeric NOT NULL DEFAULT 0,
  note text,
  origin text NOT NULL DEFAULT 'manual',
  status text NOT NULL DEFAULT 'aprobada'
    CHECK (status IN ('pendiente', 'aprobada', 'rechazada')),
  stock_movement_id uuid REFERENCES public.stock_movements(id) ON DELETE SET NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid,
  decided_at timestamptz,
  decision_note text
);

CREATE INDEX IF NOT EXISTS shrinkage_records_org_status
  ON public.shrinkage_records (organization_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS shrinkage_records_movement
  ON public.shrinkage_records (stock_movement_id);

CREATE TABLE IF NOT EXISTS public.shrinkage_settings (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  -- Mermas de este valor o más quedan pendientes (0 = nunca).
  approval_threshold numeric NOT NULL DEFAULT 0,
  -- Objetivo de merma como % de las ventas.
  target_pct numeric NOT NULL DEFAULT 1,
  notify_whatsapp boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

ALTER TABLE public.shrinkage_motives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shrinkage_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shrinkage_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "shrinkage_motives read" ON public.shrinkage_motives;
CREATE POLICY "shrinkage_motives read" ON public.shrinkage_motives
  FOR SELECT USING (
    public.user_has_org_permission('organization.admin', organization_id)
    OR public.user_has_org_permission('inventory.manage', organization_id)
    OR public.user_has_org_permission('columns.view_cost', organization_id)
  );

DROP POLICY IF EXISTS "shrinkage_records read" ON public.shrinkage_records;
CREATE POLICY "shrinkage_records read" ON public.shrinkage_records
  FOR SELECT USING (
    public.user_has_org_permission('organization.admin', organization_id)
    OR public.user_has_org_permission('inventory.manage', organization_id)
    OR public.user_has_org_permission('columns.view_cost', organization_id)
  );

DROP POLICY IF EXISTS "shrinkage_settings read" ON public.shrinkage_settings;
CREATE POLICY "shrinkage_settings read" ON public.shrinkage_settings
  FOR SELECT USING (
    public.user_has_org_permission('organization.admin', organization_id)
    OR public.user_has_org_permission('inventory.manage', organization_id)
    OR public.user_has_org_permission('columns.view_cost', organization_id)
  );

GRANT SELECT ON public.shrinkage_motives, public.shrinkage_records,
  public.shrinkage_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shrinkage_motives,
  public.shrinkage_records, public.shrinkage_settings TO service_role;
