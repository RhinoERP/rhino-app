-- Net shipping is a commercial charge, not a stock item. Its VAT joins the
-- fiscal aggregate while product-only tax snapshots remain attributable to stock.
BEGIN;

DO $migration$
DECLARE
  v_definition text;
  v_source text;
  v_replacement text;
BEGIN
  IF to_regprocedure('public.commit_mercadolibre_sale_internal(uuid,uuid,uuid,jsonb)') IS NULL
    OR to_regprocedure('public.commit_mercadolibre_sale(uuid,uuid,uuid,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Aplicá primero las migraciones de ventas y documentos fiscales Meli';
  END IF;

  v_definition := replace(pg_get_functiondef(
    'public.commit_mercadolibre_sale_internal(uuid,uuid,uuid,jsonb)'::regprocedure), E'\r\n', E'\n');
  IF strpos(v_definition, 'v_shipping_taxes jsonb') > 0 THEN
    RAISE EXCEPTION 'La ampliación de cargos Meli ya está aplicada';
  END IF;
  v_source := '  v_global_discount numeric;';
  IF strpos(v_definition, v_source) = 0 THEN
    RAISE EXCEPTION 'Cambió la declaración del escritor atómico Meli';
  END IF;
  v_definition := replace(v_definition, v_source, E'  v_shipping numeric;\n  v_shipping_taxes jsonb;\n' || v_source);

  v_source := '  v_global_discount := coalesce((p_payload->>''global_discount_amount'')::numeric, 0);';
  v_replacement := $shipping$
  v_shipping := coalesce((p_payload->>'shipping_amount')::numeric, 0);
  v_shipping_taxes := coalesce(p_payload->'shipping_taxes', '[]'::jsonb);
  IF v_shipping < 0 OR v_shipping <> trunc(v_shipping, 2)
    OR v_shipping::text IN ('NaN', 'Infinity', '-Infinity')
    OR v_shipping > 90071992547409.91
    OR jsonb_typeof(v_shipping_taxes) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Importe o impuestos del envío inválidos';
  END IF;
  IF (v_shipping = 0 AND jsonb_array_length(v_shipping_taxes) <> 0)
    OR (v_shipping > 0 AND p_payload->>'invoice_type' <> 'FACTURA_C'
      AND jsonb_array_length(v_shipping_taxes) <> 1)
    OR (p_payload->>'invoice_type' = 'FACTURA_C'
      AND jsonb_array_length(v_shipping_taxes) <> 0) THEN
    RAISE EXCEPTION 'El envío debe conservar el IVA de los productos';
  END IF;
  FOR v_item_tax IN SELECT value FROM jsonb_array_elements(v_shipping_taxes) LOOP
    SELECT * INTO v_tax FROM public.taxes
      WHERE id = (v_item_tax->>'tax_id')::uuid AND organization_id = p_org_id FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Impuesto de envío ajeno a la organización'; END IF;
    v_tax_base := (v_item_tax->>'base_amount')::numeric;
    v_tax_amount := (v_item_tax->>'tax_amount')::numeric;
    v_tax_rate := (v_item_tax->>'rate')::numeric;
    IF v_tax_base IS NULL OR v_tax_base < 0 OR v_tax_base > v_shipping
      OR v_tax_base <> trunc(v_tax_base, 2)
      OR v_tax_amount IS NULL OR v_tax_amount < 0 OR v_tax_amount <> trunc(v_tax_amount, 2)
      OR v_tax_rate IS NULL OR v_tax_rate < 0 OR v_tax_rate > 100
      OR v_tax_base::text IN ('NaN', 'Infinity', '-Infinity')
      OR v_tax_amount::text IN ('NaN', 'Infinity', '-Infinity')
      OR v_tax_rate::text IN ('NaN', 'Infinity', '-Infinity')
      OR nullif(btrim(v_item_tax->>'name'), '') IS NULL
      OR coalesce(v_item_tax->>'tax_code_snapshot', '') NOT LIKE 'IVA\_%' ESCAPE '\' THEN
      RAISE EXCEPTION 'Snapshot de IVA del envío inválido';
    END IF;
    v_total_tax := v_total_tax + v_tax_amount;
  END LOOP;
  v_total_net := v_total_net + v_shipping;
  v_total_gross := v_total_gross + v_shipping;
  v_global_discount := coalesce((p_payload->>'global_discount_amount')::numeric, 0);
$shipping$;
  -- Dollar-quoted literals preserve the editor's line endings. Normalize
  -- replacements too, so subsequent matches still see the normalized function.
  v_replacement := replace(v_replacement, E'\r\n', E'\n');
  IF strpos(v_definition, v_source) = 0 THEN
    RAISE EXCEPTION 'Cambió el cálculo de descuentos del escritor Meli';
  END IF;
  v_definition := replace(v_definition, v_source, v_replacement);

  v_source := $original$
    FROM public.sales_order_item_taxes t WHERE t.sales_order_id = v_sale.id
    GROUP BY t.tax_id, t.name, t.rate, t.tax_code_snapshot;
$original$;
  v_replacement := $aggregate$
    FROM (
      SELECT tax_id, name, rate, base_amount, tax_amount, tax_code_snapshot
      FROM public.sales_order_item_taxes WHERE sales_order_id = v_sale.id
      UNION ALL
      SELECT tax_id, name, rate, base_amount, tax_amount, tax_code_snapshot
      FROM jsonb_to_recordset(v_shipping_taxes) AS shipping_tax(
        tax_id uuid, name text, rate numeric, base_amount numeric,
        tax_amount numeric, tax_code_snapshot text)
    ) t
    GROUP BY t.tax_id, t.name, t.rate, t.tax_code_snapshot;
$aggregate$;
  -- Both sides must use LF even when this script was pasted with CRLF.
  v_source := replace(v_source, E'\r\n', E'\n');
  v_replacement := replace(v_replacement, E'\r\n', E'\n');
  IF strpos(v_definition, v_source) = 0 THEN
    RAISE EXCEPTION 'Cambió la agregación fiscal del escritor Meli';
  END IF;
  v_definition := replace(v_definition, v_source, v_replacement);

  v_source := '  UPDATE public.sales_orders SET sub_total = v_total_gross,';
  v_replacement := $snapshot$
  UPDATE public.sales_orders SET sub_total = v_total_gross,
    commercial_snapshot = coalesce(commercial_snapshot, '{}'::jsonb)
      || jsonb_build_object('meli_charges', jsonb_build_object(
        'version', 1, 'shipping_amount', v_shipping)),
$snapshot$;
  v_replacement := replace(v_replacement, E'\r\n', E'\n');
  IF strpos(v_definition, v_source) = 0 THEN
    RAISE EXCEPTION 'Cambió la persistencia del encabezado Meli';
  END IF;
  v_definition := replace(v_definition, v_source, v_replacement);
  EXECUTE v_definition;

  -- Preserve the existing public replay wrapper and header normalization. New
  -- charges must survive that normalization, including idempotent retries.
  v_definition := replace(pg_get_functiondef(
    'public.commit_mercadolibre_sale(uuid,uuid,uuid,jsonb)'::regprocedure), E'\r\n', E'\n');
  v_source := 'SET sub_total = t.net';
  v_replacement := 'SET sub_total = t.net + coalesce((s.commercial_snapshot #>> ''{meli_charges,shipping_amount}'')::numeric, 0)';
  IF strpos(v_definition, v_source) = 0 THEN
    RAISE EXCEPTION 'Cambió la normalización del encabezado de venta Meli';
  END IF;
  v_definition := replace(v_definition, v_source, v_replacement);
  v_source := 's.sub_total IS DISTINCT FROM t.net';
  v_replacement := 's.sub_total IS DISTINCT FROM (t.net + coalesce((s.commercial_snapshot #>> ''{meli_charges,shipping_amount}'')::numeric, 0))';
  IF strpos(v_definition, v_source) = 0 THEN
    RAISE EXCEPTION 'Cambió la condición de normalización del encabezado Meli';
  END IF;
  v_definition := replace(v_definition, v_source, v_replacement);
  EXECUTE v_definition;
END;
$migration$;

COMMIT;
