BEGIN;

-- Meli can be applied after CAJA in an existing database. In that order its
-- stock metrics RPC restores the catalog's cost per box, but stock is in units.
DO $$
DECLARE
  v_function regprocedure := to_regprocedure('public.get_inventory_stock_metrics(uuid,uuid)');
  v_definition text;
  v_catalog_source constant text := '\mFROM\s+public\.products_with_price\s+pw\M';
  v_unit_source constant text := '\mFROM\s+public\.products_with_price_base_unit_cost\s+pw\M';
  v_catalog_matches integer;
  v_unit_matches integer;
BEGIN
  IF to_regclass('public.products_with_price_base_unit_cost') IS NULL THEN
    RAISE EXCEPTION 'Falta public.products_with_price_base_unit_cost; aplicá primero la migración de costos por unidad de CAJA';
  END IF;

  IF v_function IS NULL THEN
    RAISE EXCEPTION 'Falta public.get_inventory_stock_metrics(uuid,uuid); aplicá primero las migraciones de inventario de Mercado Libre';
  END IF;

  v_definition := pg_get_functiondef(v_function);
  IF v_definition !~* '\mpublic\.resolve_inventory_stock_warehouse\s*\(\s*p_org_id\s*,\s*p_warehouse_id\s*\)'
    OR (SELECT p.prosecdef FROM pg_proc p WHERE p.oid = v_function) THEN
    RAISE EXCEPTION 'La RPC de métricas de stock no tiene la definición de alcance por depósito de Mercado Libre esperada';
  END IF;

  SELECT count(*) INTO v_catalog_matches FROM regexp_matches(v_definition, v_catalog_source, 'gi');
  SELECT count(*) INTO v_unit_matches FROM regexp_matches(v_definition, v_unit_source, 'gi');

  IF v_catalog_matches = 0 AND v_unit_matches = 1 THEN
    RETURN;
  END IF;

  IF v_catalog_matches <> 1 OR v_unit_matches <> 0 THEN
    RAISE EXCEPTION 'La fuente de costos de get_inventory_stock_metrics difiere de la esperada; revisá la definición antes de aplicar';
  END IF;

  EXECUTE regexp_replace(v_definition, v_catalog_source, 'FROM public.products_with_price_base_unit_cost pw', 'i');
END;
$$;

COMMIT;
