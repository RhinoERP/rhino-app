BEGIN;

-- Do not change fiscal history. Inconsistent notes require reconciliation.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.credit_notes
    WHERE sales_channel = 'MERCADO_LIBRE'
      AND arca_status IN ('pending', 'authorized')
      AND status IS DISTINCT FROM 'CONFIRMED'
  ) THEN
    RAISE EXCEPTION 'Hay notas de crédito Meli no confirmadas con emisión pendiente o autorizada; conciliá esos comprobantes antes de aplicar la migración';
  END IF;
END;
$$;

ALTER TABLE public.credit_notes
  ADD CONSTRAINT credit_notes_meli_fiscal_requires_confirmed
  CHECK (
    sales_channel <> 'MERCADO_LIBRE'
    OR arca_status NOT IN ('pending', 'authorized')
    OR status IS NOT DISTINCT FROM 'CONFIRMED'
  );

COMMIT;
