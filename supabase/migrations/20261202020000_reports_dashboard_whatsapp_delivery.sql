-- Entrega del tablero por WhatsApp. Separada del tablero comercial porque éste
-- puede haberse aplicado antes de agregar el envío programado.
CREATE TABLE IF NOT EXISTS public.report_dashboard_delivery_settings (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  active boolean NOT NULL DEFAULT false,
  hour smallint NOT NULL DEFAULT 17 CHECK (hour BETWEEN 0 AND 23),
  last_sent_date date,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Teléfonos explícitos por organización: nunca inferirlos de clientes.
CREATE TABLE IF NOT EXISTS public.report_dashboard_delivery_phones (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  phone text NOT NULL CHECK (phone ~ '^[1-9][0-9]{7,14}$'),
  PRIMARY KEY (organization_id, user_id)
);

ALTER TABLE public.report_dashboard_delivery_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_dashboard_delivery_phones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.report_dashboard_delivery_settings,
  public.report_dashboard_delivery_phones FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.report_dashboard_delivery_settings,
  public.report_dashboard_delivery_phones TO service_role;
