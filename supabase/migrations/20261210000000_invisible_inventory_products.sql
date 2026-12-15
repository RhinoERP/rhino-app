-- Los documentos históricos conservan sus renglones; los catálogos y las
-- lecturas directas de productos se limitan por usuario y organización.
BEGIN;

ALTER TABLE public.products
  ADD COLUMN is_invisible boolean NOT NULL DEFAULT false;

INSERT INTO public.permissions (key, description)
VALUES (
  'inventory.invisible',
  'Ver productos invisibles y, junto con Gestionar inventario, cambiar su visibilidad'
)
ON CONFLICT (key) DO NOTHING;

CREATE FUNCTION public.can_view_invisible_products(p_org_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT (SELECT auth.role()) = 'service_role'
    OR public.has_warehouse_admin_access(p_org_id) OR EXISTS (
    SELECT 1
    FROM public.organization_members m
    JOIN public.roles r ON r.id = m.role_id
      AND r.organization_id = m.organization_id
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE m.organization_id = p_org_id
      AND m.user_id = (SELECT auth.uid())
      AND m.is_active
      AND p.key = 'inventory.invisible'
  );
$$;
REVOKE ALL ON FUNCTION public.can_view_invisible_products(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_invisible_products(uuid)
  TO authenticated, service_role;

-- Política restrictiva: ninguna política permisiva existente puede dejar
-- escapar una fila oculta mediante consultas directas o búsquedas por ID.
DO $$
DECLARE v_table text;
DECLARE v_rls_enabled boolean;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['products', 'product_variants'] LOOP
    SELECT c.relrowsecurity INTO v_rls_enabled
    FROM pg_class c WHERE c.oid = format('public.%I', v_table)::regclass;
    EXECUTE format(
      'ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_table
    );
    IF NOT v_rls_enabled THEN
      -- Preservar DML autenticado en instalaciones cuya tabla no tenía RLS.
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated
         USING (EXISTS (
           SELECT 1 FROM public.organization_members m
           WHERE m.organization_id = %I.organization_id
             AND m.user_id = (SELECT auth.uid()) AND m.is_active
         ))
         WITH CHECK (EXISTS (
           SELECT 1 FROM public.organization_members m
           WHERE m.organization_id = %I.organization_id
             AND m.user_id = (SELECT auth.uid()) AND m.is_active
         ))',
        v_table || '_member_access', v_table, v_table, v_table
      );
    ELSIF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = v_table
        AND permissive = 'PERMISSIVE' AND cmd IN ('SELECT', 'ALL')
        AND ('authenticated' = ANY(roles) OR 'public' = ANY(roles))
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated
         USING (EXISTS (
           SELECT 1 FROM public.organization_members m
           WHERE m.organization_id = %I.organization_id
             AND m.user_id = (SELECT auth.uid()) AND m.is_active
         ))',
        v_table || '_member_read', v_table, v_table
      );
    END IF;
  END LOOP;
END;
$$;
CREATE POLICY products_invisible_read
  ON public.products AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT is_invisible OR public.can_view_invisible_products(organization_id));

-- Variantes y lotes pueden consultarse por ID sin pasar por el catálogo.
ALTER TABLE public.product_lots ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_variants_invisible_read
  ON public.product_variants AS RESTRICTIVE FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = product_variants.product_id
      AND p.organization_id = product_variants.organization_id
  ));
CREATE POLICY product_lots_invisible_read
  ON public.product_lots AS RESTRICTIVE FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = product_lots.product_id
      AND p.organization_id = product_lots.organization_id
  ));
CREATE POLICY stock_movements_invisible_read
  ON public.stock_movements AS RESTRICTIVE FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.product_lots l
    WHERE l.id = stock_movements.lot_id
      AND l.organization_id = stock_movements.organization_id
  ));
CREATE POLICY stock_transfer_items_invisible_read
  ON public.stock_transfer_items AS RESTRICTIVE FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = stock_transfer_items.product_id
      AND p.organization_id = stock_transfer_items.organization_id
  ));

-- Las listas de precios son otro catálogo: sus renglones contienen IDs y
-- costos aun cuando la relación anidada con products se vuelva NULL.
DO $$
DECLARE v_rls_enabled boolean;
BEGIN
  SELECT c.relrowsecurity INTO v_rls_enabled
  FROM pg_class c WHERE c.oid = 'public.price_list_items'::regclass;
  ALTER TABLE public.price_list_items ENABLE ROW LEVEL SECURITY;
  -- Si la instancia aún no tiene una política permisiva, agregar la lectura
  -- mínima para miembros activos sin sustituir políticas preexistentes.
  IF NOT v_rls_enabled THEN
    -- La tabla antes no usaba RLS: conservar las escrituras para miembros de
    -- la organización al activar la protección del catálogo.
    CREATE POLICY price_list_items_member_access
      ON public.price_list_items FOR ALL TO authenticated
      USING (EXISTS (
        SELECT 1 FROM public.price_lists pl
        JOIN public.organization_members m
          ON m.organization_id = pl.organization_id
        WHERE pl.id = price_list_items.price_list_id
          AND m.user_id = (SELECT auth.uid()) AND m.is_active
      ))
      WITH CHECK (EXISTS (
        SELECT 1 FROM public.price_lists pl
        JOIN public.organization_members m
          ON m.organization_id = pl.organization_id
        WHERE pl.id = price_list_items.price_list_id
          AND m.user_id = (SELECT auth.uid()) AND m.is_active
      ));
  ELSIF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'price_list_items'
      AND permissive = 'PERMISSIVE' AND cmd IN ('SELECT', 'ALL')
      AND (
        'authenticated' = ANY(roles)
        OR 'public' = ANY(roles)
      )
  ) THEN
    CREATE POLICY price_list_items_member_read
      ON public.price_list_items FOR SELECT TO authenticated
      USING (EXISTS (
        SELECT 1 FROM public.price_lists pl
        WHERE pl.id = price_list_items.price_list_id
          AND EXISTS (
            SELECT 1 FROM public.organization_members m
            WHERE m.organization_id = pl.organization_id
              AND m.user_id = (SELECT auth.uid()) AND m.is_active
          )
      ));
  END IF;
END;
$$;
CREATE POLICY price_list_items_invisible_read
  ON public.price_list_items AS RESTRICTIVE FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = price_list_items.product_id
  ));

-- Las políticas anteriores se aplican a authenticated; una sesión anónima
-- no debe poder saltear el filtro mediante privilegios heredados de PUBLIC.
REVOKE SELECT ON public.products, public.product_variants,
  public.price_list_items, public.products_with_price FROM PUBLIC, anon;
GRANT SELECT ON public.products, public.product_variants,
  public.price_list_items, public.products_with_price
  TO authenticated, service_role;

-- También proteger las escrituras directas a PostgREST: inventory.manage
-- por sí solo no alcanza para ocultar o volver visible un producto.
CREATE FUNCTION public.can_manage_invisible_products(p_org_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.has_warehouse_admin_access(p_org_id) OR
    (public.can_view_invisible_products(p_org_id) AND EXISTS (
      SELECT 1 FROM public.organization_members m
      JOIN public.roles r ON r.id = m.role_id
        AND r.organization_id = m.organization_id
      JOIN public.role_permissions rp ON rp.role_id = r.id
      JOIN public.permissions p ON p.id = rp.permission_id
      WHERE m.organization_id = p_org_id
        AND m.user_id = (SELECT auth.uid()) AND m.is_active
        AND p.key = 'inventory.manage'
    ));
$$;
REVOKE ALL ON FUNCTION public.can_manage_invisible_products(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_invisible_products(uuid)
  TO authenticated, service_role;

CREATE FUNCTION public.guard_invisible_product_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_changed := NEW.is_invisible;
  ELSE
    v_changed := NEW.is_invisible IS DISTINCT FROM OLD.is_invisible;
  END IF;
  IF v_changed AND (SELECT auth.role()) IS DISTINCT FROM 'service_role'
    AND NOT public.can_manage_invisible_products(NEW.organization_id) THEN
    RAISE EXCEPTION 'No tenés permiso para cambiar la visibilidad del producto'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_invisible_product_change()
  FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_invisible_product_change
  BEFORE INSERT OR UPDATE OF is_invisible ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.guard_invisible_product_change();

-- products_with_price es una vista de propietario; RLS en products no filtra
-- sus resultados. Envolver su definición sin modificar precios ni columnas.
DO $$
DECLARE v_definition text;
BEGIN
  -- pg_get_viewdef puede incluir ";" al final: dentro de FROM (...) no es SQL válido.
  v_definition := regexp_replace(
    pg_get_viewdef('public.products_with_price'::regclass, true),
    ';[[:space:]]*$',
    ''
  );
  EXECUTE format(
    'CREATE OR REPLACE VIEW public.products_with_price AS
       SELECT catalog.* FROM (%s) catalog
       JOIN public.products visibility ON visibility.id = catalog.id
       WHERE NOT visibility.is_invisible
         OR public.can_view_invisible_products(visibility.organization_id)',
    v_definition
  );
END;
$$;

-- Esta vista ya es security_invoker: usa la política restrictiva de products.
ALTER VIEW public.view_stock_detail SET (security_invoker = true);

COMMIT;
