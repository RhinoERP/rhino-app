-- Datos comerciales requeridos por el formato de sell-out de Moët Hennessy.
-- Opcionales en Rhinos: sólo se exigen para los clientes exportados a Moët.
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS postal_code text,
  ADD COLUMN IF NOT EXISTS rubro text;

ALTER TABLE public.customers
  ADD CONSTRAINT customers_postal_code_length CHECK (postal_code IS NULL OR length(postal_code) <= 10),
  ADD CONSTRAINT customers_rubro_length CHECK (rubro IS NULL OR length(rubro) <= 100);
