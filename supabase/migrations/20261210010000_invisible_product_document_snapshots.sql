-- Conservar el nombre/SKU/unidad de cada renglón de documento aunque luego
-- el producto pase a invisible (la consulta directa de products obedece RLS).
BEGIN;

DO $$
DECLARE v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'sales_order_items', 'quote_items', 'pos_sale_items',
    'purchase_order_items', 'credit_note_items', 'sales_return_items'
  ] LOOP
    EXECUTE format(
      'ALTER TABLE public.%I
         ADD COLUMN product_name_snapshot text,
         ADD COLUMN product_sku_snapshot text,
         ADD COLUMN product_unit_snapshot public.unit_of_measure_type,
         ADD COLUMN product_supplier_id_snapshot uuid',
      v_table
    );
  END LOOP;
END;
$$;

ALTER TABLE public.sales_order_items
  ADD COLUMN product_units_per_box_snapshot numeric,
  ADD COLUMN product_tracks_stock_units_snapshot boolean;

-- El backfill sólo completa snapshots históricos. Los triggers de edición
-- comercial bloquean preventas facturadas/Meli o invalidan aprobaciones aun
-- cuando no cambian los datos comerciales. ALTER TABLE retiene el lock hasta
-- el COMMIT, por lo que ninguna escritura concurrente puede eludirlos.
ALTER TABLE public.sales_order_items
  DISABLE TRIGGER lock_invoiced_preventa_items;
ALTER TABLE public.sales_order_items
  DISABLE TRIGGER sales_order_items_meli_fiscal_guard;
ALTER TABLE public.sales_order_items
  DISABLE TRIGGER sales_order_items_invalidate_commercial_approval;

DO $$
DECLARE v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'sales_order_items', 'quote_items', 'pos_sale_items'
  ] LOOP
    EXECUTE format(
      'ALTER TABLE public.%I
         ADD COLUMN variant_talle_snapshot text,
         ADD COLUMN variant_color_snapshot text',
      v_table
    );
    EXECUTE format(
      'UPDATE public.%I i SET
         variant_talle_snapshot = v.talle,
         variant_color_snapshot = v.color
       FROM public.product_variants v
       WHERE i.product_variant_id = v.id AND i.product_id = v.product_id',
      v_table
    );
  END LOOP;
END;
$$;

UPDATE public.sales_order_items i SET
  product_name_snapshot = p.name,
  product_sku_snapshot = p.sku,
  product_unit_snapshot = p.unit_of_measure,
  product_supplier_id_snapshot = p.supplier_id,
  product_units_per_box_snapshot = p.units_per_box,
  product_tracks_stock_units_snapshot = p.tracks_stock_units
FROM public.products p
WHERE i.product_id = p.id AND i.organization_id = p.organization_id;

ALTER TABLE public.sales_order_items
  ENABLE TRIGGER lock_invoiced_preventa_items;
ALTER TABLE public.sales_order_items
  ENABLE TRIGGER sales_order_items_meli_fiscal_guard;
ALTER TABLE public.sales_order_items
  ENABLE TRIGGER sales_order_items_invalidate_commercial_approval;

UPDATE public.quote_items i SET
  description = COALESCE(i.description, p.name),
  product_name_snapshot = p.name,
  product_sku_snapshot = p.sku,
  product_unit_snapshot = p.unit_of_measure,
  product_supplier_id_snapshot = p.supplier_id
FROM public.products p, public.quotes q
WHERE i.product_id = p.id AND i.quote_id = q.id
  AND q.organization_id = p.organization_id;

UPDATE public.pos_sale_items i SET
  product_name_snapshot = p.name,
  product_sku_snapshot = p.sku,
  product_unit_snapshot = p.unit_of_measure,
  product_supplier_id_snapshot = p.supplier_id
FROM public.products p, public.pos_sales s
WHERE i.product_id = p.id AND i.pos_sale_id = s.id
  AND s.organization_id = p.organization_id;

UPDATE public.purchase_order_items i SET
  product_name_snapshot = p.name,
  product_sku_snapshot = p.sku,
  product_unit_snapshot = p.unit_of_measure,
  product_supplier_id_snapshot = p.supplier_id
FROM public.products p
WHERE i.product_id = p.id AND i.organization_id = p.organization_id;

-- Las notas Meli autorizadas tampoco admiten escrituras de detalle normales.
ALTER TABLE public.credit_note_items DISABLE TRIGGER credit_note_items_meli_guard;

UPDATE public.credit_note_items i SET
  product_name_snapshot = p.name,
  product_sku_snapshot = p.sku,
  product_unit_snapshot = p.unit_of_measure,
  product_supplier_id_snapshot = p.supplier_id
FROM public.products p
WHERE i.product_id = p.id AND i.organization_id = p.organization_id;

ALTER TABLE public.credit_note_items ENABLE TRIGGER credit_note_items_meli_guard;

UPDATE public.sales_return_items i SET
  product_name_snapshot = p.name,
  product_sku_snapshot = p.sku,
  product_unit_snapshot = p.unit_of_measure,
  product_supplier_id_snapshot = p.supplier_id
FROM public.products p
WHERE i.product_id = p.id AND i.organization_id = p.organization_id;

CREATE FUNCTION public.snapshot_document_product()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_org_id uuid;
DECLARE v_invisible boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.product_id IS NOT DISTINCT FROM OLD.product_id THEN
      IF TG_TABLE_NAME NOT IN (
        'sales_order_items', 'quote_items', 'pos_sale_items'
      ) THEN
        RETURN NEW;
      END IF;
      IF NEW.product_variant_id IS NOT DISTINCT FROM OLD.product_variant_id THEN
        RETURN NEW;
      END IF;
    END IF;
  END IF;
  IF NEW.product_id IS NULL THEN
    NEW.product_name_snapshot := NULL;
    NEW.product_sku_snapshot := NULL;
    NEW.product_unit_snapshot := NULL;
    NEW.product_supplier_id_snapshot := NULL;
    IF TG_TABLE_NAME = 'sales_order_items' THEN
      NEW.product_units_per_box_snapshot := NULL;
      NEW.product_tracks_stock_units_snapshot := NULL;
    END IF;
    IF TG_TABLE_NAME IN ('sales_order_items', 'quote_items', 'pos_sale_items') THEN
      NEW.variant_talle_snapshot := NULL;
      NEW.variant_color_snapshot := NULL;
    END IF;
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'quote_items' THEN
    SELECT q.organization_id INTO v_org_id FROM public.quotes q
    WHERE q.id = NEW.quote_id;
  ELSIF TG_TABLE_NAME = 'pos_sale_items' THEN
    SELECT s.organization_id INTO v_org_id FROM public.pos_sales s
    WHERE s.id = NEW.pos_sale_id;
  ELSE
    v_org_id := NEW.organization_id;
  END IF;

  SELECT p.name, p.sku, p.unit_of_measure, p.supplier_id, p.is_invisible
    INTO NEW.product_name_snapshot, NEW.product_sku_snapshot,
      NEW.product_unit_snapshot, NEW.product_supplier_id_snapshot,
      v_invisible
  FROM public.products p
  WHERE p.id = NEW.product_id AND p.organization_id = v_org_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El producto no pertenece a la organización'
      USING ERRCODE = '23503';
  END IF;
  IF v_invisible AND NOT public.can_view_invisible_products(v_org_id) THEN
    RAISE EXCEPTION 'El producto no está disponible para esta operación'
      USING ERRCODE = '42501';
  END IF;
  IF TG_TABLE_NAME IN ('sales_order_items', 'quote_items') THEN
    IF NEW.description IS NULL THEN
      NEW.description := NEW.product_name_snapshot;
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'sales_order_items' THEN
    SELECT p.units_per_box, p.tracks_stock_units
      INTO NEW.product_units_per_box_snapshot,
        NEW.product_tracks_stock_units_snapshot
    FROM public.products p
    WHERE p.id = NEW.product_id AND p.organization_id = v_org_id;
  END IF;
  IF TG_TABLE_NAME IN ('sales_order_items', 'quote_items', 'pos_sale_items') THEN
    NEW.variant_talle_snapshot := NULL;
    NEW.variant_color_snapshot := NULL;
    IF NEW.product_variant_id IS NOT NULL THEN
      SELECT v.talle, v.color
        INTO NEW.variant_talle_snapshot, NEW.variant_color_snapshot
      FROM public.product_variants v
      WHERE v.id = NEW.product_variant_id AND v.product_id = NEW.product_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.snapshot_document_product()
  FROM PUBLIC, anon, authenticated;

DO $$
DECLARE v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'sales_order_items', 'quote_items', 'pos_sale_items',
    'purchase_order_items', 'credit_note_items', 'sales_return_items'
  ] LOOP
    IF v_table IN ('sales_order_items', 'quote_items', 'pos_sale_items') THEN
      EXECUTE format(
        'CREATE TRIGGER snapshot_document_product
         BEFORE INSERT OR UPDATE OF product_id, product_variant_id ON public.%I
         FOR EACH ROW EXECUTE FUNCTION public.snapshot_document_product()',
        v_table
      );
    ELSE
      EXECUTE format(
        'CREATE TRIGGER snapshot_document_product
         BEFORE INSERT OR UPDATE OF product_id ON public.%I
         FOR EACH ROW EXECUTE FUNCTION public.snapshot_document_product()',
        v_table
      );
    END IF;
  END LOOP;
END;
$$;

COMMIT;
