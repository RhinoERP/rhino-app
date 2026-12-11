-- Para bases de desarrollo donde ya se aplicó la migración inicial antes de
-- agregar la política. También es seguro ejecutarla después de la versión nueva.
BEGIN;

ALTER TABLE public.credit_note_reason_codes ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.credit_note_reason_codes TO authenticated, service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'credit_note_reason_codes'
      AND policyname = 'credit_note_reason_codes_authenticated_read'
  ) THEN
    CREATE POLICY credit_note_reason_codes_authenticated_read
      ON public.credit_note_reason_codes FOR SELECT TO authenticated
      USING (true);
  END IF;
END;
$$;

COMMIT;
