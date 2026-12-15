-- Reuse the reservation triggers on all fiscal document writers.
BEGIN;

CREATE OR REPLACE FUNCTION public.guard_meli_fiscal_reservation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_new jsonb := to_jsonb(NEW);
  v_old jsonb;
  v_snapshot jsonb := v_new->'arca_request_json';
  v_request jsonb := v_snapshot->'wsfeRequest';
  v_state text := coalesce(v_new->>'arca_status', v_new->>'status');
  v_is_meli boolean := coalesce(v_new->>'sales_channel' = 'MERCADO_LIBRE', false);
  v_guarded boolean := v_is_meli OR coalesce(v_snapshot->>'fiscalReservation' = 'true', false);
  v_org uuid := (v_new->>'organization_id')::uuid;
  v_issuer text;
  v_environment text := v_snapshot->>'arcaEnvironment';
  v_point text := v_request->>'PtoVta';
  v_type text := v_request->>'CbteTipo';
  v_number text := v_request->>'CbteDesde';
  v_table text;
  v_status_column text;
  v_row jsonb;
  v_other_snapshot jsonb;
  v_other_request jsonb;
  v_other_state text;
  v_other_guarded boolean;
BEGIN
  IF v_state NOT IN ('pending', 'verifying') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD);
    IF coalesce(v_old->>'arca_status', v_old->>'status') IN ('pending', 'verifying') THEN
      IF (v_guarded OR coalesce(v_old->'arca_request_json'->>'fiscalReservation' = 'true', false))
        AND (v_request IS DISTINCT FROM v_old->'arca_request_json'->'wsfeRequest'
          OR v_snapshot->>'issuerCuit' IS DISTINCT FROM v_old->'arca_request_json'->>'issuerCuit'
          OR v_environment IS DISTINCT FROM v_old->'arca_request_json'->>'arcaEnvironment') THEN
        RAISE EXCEPTION 'No se puede reemplazar la solicitud de una emisión fiscal pendiente';
      END IF;
      RETURN NEW;
    END IF;
  END IF;

  IF v_guarded AND (v_number IS NULL OR v_number IS DISTINCT FROM v_request->>'CbteHasta') THEN
    RAISE EXCEPTION 'La emisión debe reservar un número fiscal antes de enviar a ARCA';
  END IF;
  IF v_point IS NULL OR v_type IS NULL THEN
    IF v_guarded THEN RAISE EXCEPTION 'Falta la identidad de la reserva fiscal'; END IF;
    RETURN NEW;
  END IF;

  v_issuer := v_snapshot->>'issuerCuit';
  IF v_issuer IS NULL THEN
    SELECT nullif(pg_catalog.regexp_replace(o.cuit::text, '[^0-9]', '', 'g'), '')
      INTO v_issuer FROM public.organizations o WHERE o.id = v_org;
  END IF;

  -- Keep legacy writers and reservations on the same transaction lock.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'fiscal-voucher:' || coalesce(v_issuer, v_org::text) || ':' || v_point || ':' || v_type, 0
  ));

  FOREACH v_table IN ARRAY ARRAY['sales_orders', 'credit_notes', 'pos_sales', 'manual_fiscal_invoices', 'debit_notes'] LOOP
    IF pg_catalog.to_regclass('public.' || v_table) IS NULL THEN CONTINUE; END IF;
    v_status_column := CASE WHEN v_table IN ('manual_fiscal_invoices', 'debit_notes') THEN 'status' ELSE 'arca_status' END;
    FOR v_row IN EXECUTE pg_catalog.format(
      'SELECT to_jsonb(d) FROM public.%I d WHERE
        (d.organization_id = $1 OR d.organization_id IN (
          SELECT o.id FROM public.organizations o
          WHERE pg_catalog.regexp_replace(o.cuit::text, ''[^0-9]'', '''', ''g'') = $2
        ) OR d.arca_request_json->>''issuerCuit'' = $2)
        AND (d.%I IN (''pending'', ''verifying'') OR (d.%I = ''authorized''
          AND d.arca_point_of_sale = $3::integer AND d.arca_voucher_type_code = $4::integer
          AND d.arca_voucher_number = $5::integer))', v_table, v_status_column, v_status_column
    ) USING v_org, v_issuer, v_point, v_type, v_number LOOP
      IF v_table = TG_TABLE_NAME AND v_row->>'id' = v_new->>'id' THEN CONTINUE; END IF;
      v_other_state := coalesce(v_row->>'arca_status', v_row->>'status');
      v_other_snapshot := v_row->'arca_request_json';
      v_other_request := v_other_snapshot->'wsfeRequest';
      v_other_guarded := coalesce(v_row->>'sales_channel' = 'MERCADO_LIBRE', false)
        OR coalesce(v_other_snapshot->>'fiscalReservation' = 'true', false);

      IF (v_issuer IS NOT NULL AND v_other_snapshot->>'issuerCuit' IS NOT NULL
          AND v_issuer <> v_other_snapshot->>'issuerCuit')
        OR (v_environment IS NOT NULL AND v_other_snapshot->>'arcaEnvironment' IS NOT NULL
          AND v_environment <> v_other_snapshot->>'arcaEnvironment') THEN CONTINUE; END IF;

      IF v_other_state = 'authorized' THEN
        -- Legacy authorizations without environment cannot identify a numbered series across environments.
        IF v_is_meli OR ((v_guarded OR v_other_guarded)
          AND (v_environment IS NULL OR v_other_snapshot->>'arcaEnvironment' IS NOT NULL)) THEN
          RAISE EXCEPTION USING ERRCODE = 'PCA02',
            MESSAGE = 'El número fiscal ya fue utilizado. Se debe consultar la numeración actual.';
        END IF;
        CONTINUE;
      END IF;
      IF v_is_meli AND (v_other_request->>'PtoVta' IS NULL OR v_other_request->>'CbteTipo' IS NULL) THEN
        RAISE EXCEPTION 'Hay una emisión pendiente sin identidad fiscal completa. Revisala antes de emitir Meli';
      END IF;
      IF v_other_request->>'PtoVta' IS DISTINCT FROM v_point
        OR v_other_request->>'CbteTipo' IS DISTINCT FROM v_type THEN CONTINUE; END IF;
      IF v_guarded OR v_other_guarded THEN
        IF nullif(v_row->>'arca_last_error', '') IS NOT NULL THEN
          RAISE EXCEPTION 'Hay una emisión fiscal pendiente para este punto de venta y tipo. Conciliá ese intento antes de emitir otro';
        END IF;
        RAISE EXCEPTION USING ERRCODE = 'PCA01',
          MESSAGE = 'Hay una emisión fiscal en curso para este punto de venta y tipo.';
      END IF;
    END LOOP;
  END LOOP;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_meli_fiscal_reservation() FROM PUBLIC, anon, authenticated, service_role;

DO $$
DECLARE
  v_table text;
  v_relation regclass;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['sales_orders', 'credit_notes', 'pos_sales', 'manual_fiscal_invoices', 'debit_notes'] LOOP
    v_relation := pg_catalog.to_regclass('public.' || v_table);
    IF v_relation IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_trigger t
      WHERE t.tgrelid = v_relation AND t.tgname = 'meli_fiscal_reservation_guard'
    ) THEN
      EXECUTE pg_catalog.format('CREATE TRIGGER meli_fiscal_reservation_guard BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.guard_meli_fiscal_reservation()', v_table);
    END IF;
  END LOOP;
END;
$$;

COMMIT;
