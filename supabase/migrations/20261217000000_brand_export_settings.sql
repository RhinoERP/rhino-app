-- Borradores de mapeos por organización y proveedor. Acceso exclusivo del servidor
-- después de verificar organization.admin; sin políticas para clientes autenticados.
CREATE TABLE public.brand_export_settings (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('MOET', 'MOLINOS', 'PERNOD')),
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, provider)
);

ALTER TABLE public.brand_export_settings ENABLE ROW LEVEL SECURITY;
