BEGIN;

SET LOCAL search_path = pg_catalog, public;

-- Check both the policies being rewritten and the rules they rely on. Stop
-- rather than apply the optimization to a different access configuration.
DO $$
DECLARE
  v_expected record;
BEGIN
  FOR v_expected IN
    SELECT * FROM (VALUES
      ('products', 'products_invisible_read', 'RESTRICTIVE', 'authenticated', 'SELECT',
       '((NOT is_invisible) OR can_view_invisible_products(organization_id))'),
      ('product_lots', 'product_lots_warehouse_scope', 'RESTRICTIVE', 'authenticated', 'ALL',
       '((organization_id, warehouse_id) IN (SELECT s.organization_id, s.warehouse_id FROM get_current_user_warehouse_scope() s(organization_id, warehouse_id)))'),
      ('product_lots', 'product_lots_invisible_read', 'RESTRICTIVE', 'authenticated', 'SELECT',
       '(EXISTS (SELECT 1 FROM products p WHERE ((p.id = product_lots.product_id) AND (p.organization_id = product_lots.organization_id))))'),
      ('product_variants', 'product_variants_invisible_read', 'RESTRICTIVE', 'authenticated', 'SELECT',
       '(EXISTS (SELECT 1 FROM products p WHERE ((p.id = product_variants.product_id) AND (p.organization_id = product_variants.organization_id))))'),
      ('product_variants', 'Org members can view product_variants', 'PERMISSIVE', 'public', 'SELECT',
       '(EXISTS (SELECT 1 FROM organization_members WHERE ((organization_members.organization_id = product_variants.organization_id) AND (organization_members.user_id = auth.uid()) AND (organization_members.is_active = true))))')
    ) AS expected(table_name, policy_name, policy_mode, policy_role, policy_command, expression)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_policies p
      WHERE p.schemaname = 'public'
        AND p.tablename = v_expected.table_name
        AND p.policyname = v_expected.policy_name
        AND p.permissive = v_expected.policy_mode
        AND p.roles = ARRAY[v_expected.policy_role::name]
        AND p.cmd = v_expected.policy_command
        AND regexp_replace(p.qual, '[[:space:]]+', '', 'g') =
            regexp_replace(v_expected.expression, '[[:space:]]+', '', 'g')
        AND regexp_replace(p.with_check, '[[:space:]]+', '', 'g') IS NOT DISTINCT FROM
            CASE WHEN v_expected.policy_command = 'ALL' THEN
              regexp_replace(v_expected.expression, '[[:space:]]+', '', 'g')
            END
    ) THEN
      RAISE EXCEPTION 'La política %.% difiere de la revisada; verificá su definición antes de aplicar',
        v_expected.table_name, v_expected.policy_name;
    END IF;
  END LOOP;
END;
$$;

-- The subqueries still run with the caller's privileges and RLS. Comparing
-- both IDs preserves the tenant boundary and permits an uncorrelated plan.
ALTER POLICY product_lots_invisible_read ON public.product_lots
  USING ((organization_id, product_id) IN (
    SELECT p.organization_id, p.id FROM public.products p
  ));

ALTER POLICY product_variants_invisible_read ON public.product_variants
  USING ((organization_id, product_id) IN (
    SELECT p.organization_id, p.id FROM public.products p
  ));

ALTER POLICY "Org members can view product_variants" ON public.product_variants
  USING (organization_id IN (
    SELECT m.organization_id FROM public.organization_members m
    WHERE m.user_id = (SELECT auth.uid()) AND m.is_active = true
  ));

COMMIT;
