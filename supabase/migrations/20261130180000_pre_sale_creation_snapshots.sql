-- Estado de la preventa al crearla. Las preventas anteriores no tienen un
-- original comprobable y por eso no se les inventa una referencia histórica.
CREATE TABLE public.pre_sale_creation_snapshots (
  sales_order_id uuid PRIMARY KEY REFERENCES public.sales_orders(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  sale_date date NOT NULL,
  expiration_date date,
  credit_days integer,
  items jsonb NOT NULL CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) > 0),
  captured_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX pre_sale_creation_snapshots_org_idx
  ON public.pre_sale_creation_snapshots (organization_id);

-- Evita que una preventa antigua ya editada se registre como si fuera nueva.
CREATE TABLE public.pre_sale_snapshot_activation (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  activated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.pre_sale_snapshot_activation (id) VALUES (true);

ALTER TABLE public.pre_sale_creation_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pre_sale_snapshot_activation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pre_sale_snapshot_activation FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.pre_sale_creation_snapshots FROM PUBLIC, anon, authenticated;

CREATE POLICY pre_sale_creation_snapshots_admin_read
  ON public.pre_sale_creation_snapshots FOR SELECT TO authenticated
  USING (coalesce(public.user_has_org_permission('organization.admin', organization_id), false));

GRANT SELECT ON public.pre_sale_creation_snapshots TO authenticated;

-- La captura se hace en el servidor después de persistir todas las líneas.
-- El cliente no puede escribir ni modificar el original; la RPC lee la venta
-- real y conserva la primera versión incluso ante reintentos.
CREATE FUNCTION public.capture_pre_sale_creation_snapshot(
  p_org_id uuid,
  p_sale_id uuid
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_sale public.sales_orders%ROWTYPE;
  v_items jsonb;
BEGIN
  SELECT * INTO v_sale
  FROM public.sales_orders
  WHERE id = p_sale_id AND organization_id = p_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Preventa no encontrada';
  END IF;

  IF v_sale.created_at IS NULL
    OR v_sale.created_at < (SELECT activated_at FROM public.pre_sale_snapshot_activation) THEN
    RAISE EXCEPTION 'No se puede reconstruir el original de una preventa anterior';
  END IF;

  IF auth.role() <> 'service_role' AND NOT (
    auth.uid() = v_sale.created_by
    AND (
      coalesce(public.user_has_org_permission('sales.manage', p_org_id), false)
      OR coalesce(public.user_has_org_permission('sales.manage.all', p_org_id), false)
      OR coalesce(public.user_has_org_permission('quotes.manage', p_org_id), false)
      OR coalesce(public.user_has_org_permission('organization.admin', p_org_id), false)
    )
  ) THEN
    RAISE EXCEPTION 'No autorizado para capturar la preventa';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.pre_sale_creation_snapshots WHERE sales_order_id = p_sale_id
  ) THEN
    RETURN;
  END IF;

  IF v_sale.status NOT IN ('DRAFT', 'INCOMPLETE') THEN
    RAISE EXCEPTION 'Solo se puede capturar una preventa sin confirmar';
  END IF;

  SELECT jsonb_agg(jsonb_build_object(
    'id', item.id,
    'productId', item.product_id,
    'productVariantId', item.product_variant_id,
    'name', coalesce(product.name, item.description, 'Ajuste manual'),
    'quantity', item.quantity,
    'unitQuantity', item.unit_quantity,
    'unitOfMeasure', coalesce(product.unit_of_measure::text, 'UN')
  ) ORDER BY item.id)
  INTO v_items
  FROM public.sales_order_items item
  LEFT JOIN public.products product ON product.id = item.product_id
  WHERE item.sales_order_id = p_sale_id AND item.organization_id = p_org_id;

  IF v_items IS NULL THEN
    RAISE EXCEPTION 'La preventa no tiene productos para capturar';
  END IF;

  INSERT INTO public.pre_sale_creation_snapshots
    (sales_order_id, organization_id, sale_date, expiration_date, credit_days, items)
  VALUES (p_sale_id, p_org_id, v_sale.sale_date, v_sale.expiration_date, v_sale.credit_days, v_items)
  ON CONFLICT (sales_order_id) DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.capture_pre_sale_creation_snapshot(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.capture_pre_sale_creation_snapshot(uuid, uuid)
  TO authenticated, service_role;
