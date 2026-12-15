-- Opt-in review of confirmed wholesale sales before dispatch.
ALTER TABLE public.sales_orders
  ADD COLUMN IF NOT EXISTS commercial_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS commercial_approved_by uuid REFERENCES auth.users(id);

INSERT INTO public.permissions (key, description)
VALUES ('sales.commercial.approve', 'Aprobar comercialmente ventas confirmadas antes del despacho')
ON CONFLICT (key) DO NOTHING;

-- Enforce the gate for every dispatch path, including RPCs and bulk operations.
CREATE OR REPLACE FUNCTION public.require_commercial_approval_before_dispatch()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.commercial_approved_at IS DISTINCT FROM OLD.commercial_approved_at
    AND NEW.commercial_approved_at IS NOT NULL
  THEN
    IF NEW.status <> 'CONFIRMED'
      OR NEW.sales_channel <> 'WHOLESALE'
      OR NEW.document_type <> 'STANDARD'
      OR NEW.commercial_approved_by IS DISTINCT FROM auth.uid()
      OR NOT EXISTS (
        SELECT 1 FROM public.organization_members om
        LEFT JOIN public.role_permissions rp ON rp.role_id = om.role_id
        LEFT JOIN public.permissions p ON p.id = rp.permission_id
        WHERE om.organization_id = NEW.organization_id
          AND om.user_id = auth.uid() AND om.is_active = true
          AND (om.is_owner = true OR p.key IN ('organization.admin', 'sales.commercial.approve'))
      )
    THEN
      RAISE EXCEPTION 'No tenés permiso para aprobar comercialmente esta venta';
    END IF;
  END IF;
  -- Changes to a confirmed sale require a fresh review. The approval update
  -- itself is excluded because its timestamp changes.
  IF OLD.status = 'CONFIRMED' AND NEW.status = 'CONFIRMED'
    AND OLD.commercial_approved_at IS NOT NULL
    AND NEW.commercial_approved_at IS NOT DISTINCT FROM OLD.commercial_approved_at
    AND (to_jsonb(NEW) - 'commercial_approved_at' - 'commercial_approved_by' - 'updated_at')
      IS DISTINCT FROM
      (to_jsonb(OLD) - 'commercial_approved_at' - 'commercial_approved_by' - 'updated_at')
  THEN
    NEW.commercial_approved_at := NULL;
    NEW.commercial_approved_by := NULL;
  END IF;
  IF NEW.status = 'DISPATCH' AND OLD.status = 'CONFIRMED'
    AND NEW.sales_channel = 'WHOLESALE' AND NEW.document_type = 'STANDARD'
    AND NEW.commercial_approved_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.organization_settings s
      WHERE s.organization_id = NEW.organization_id
        AND (s.settings->>'commercial_sale_review_enabled') = 'true'
    )
  THEN
    RAISE EXCEPTION 'La venta requiere aprobación comercial antes del despacho';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sales_orders_commercial_dispatch_gate ON public.sales_orders;
CREATE TRIGGER sales_orders_commercial_dispatch_gate
BEFORE UPDATE ON public.sales_orders
FOR EACH ROW EXECUTE FUNCTION public.require_commercial_approval_before_dispatch();

-- The approval must cover the lines/taxes the reviewer actually saw.
CREATE OR REPLACE FUNCTION public.invalidate_commercial_approval_on_sale_line_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_sale_id uuid;
  v_item_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'sales_order_item_extras' THEN
    IF TG_OP = 'DELETE' THEN
      v_item_id := OLD.sales_order_item_id;
    ELSE
      v_item_id := NEW.sales_order_item_id;
    END IF;
    SELECT sales_order_id INTO v_sale_id
    FROM public.sales_order_items WHERE id = v_item_id;
  ELSIF TG_OP = 'DELETE' THEN
    v_sale_id := OLD.sales_order_id;
  ELSE
    v_sale_id := NEW.sales_order_id;
  END IF;

  UPDATE public.sales_orders
  SET commercial_approved_at = NULL, commercial_approved_by = NULL
  WHERE id = v_sale_id AND status = 'CONFIRMED'
    AND commercial_approved_at IS NOT NULL;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER sales_order_items_invalidate_commercial_approval
AFTER INSERT OR UPDATE OR DELETE ON public.sales_order_items
FOR EACH ROW EXECUTE FUNCTION public.invalidate_commercial_approval_on_sale_line_change();

CREATE TRIGGER sales_order_item_extras_invalidate_commercial_approval
AFTER INSERT OR UPDATE OR DELETE ON public.sales_order_item_extras
FOR EACH ROW EXECUTE FUNCTION public.invalidate_commercial_approval_on_sale_line_change();

CREATE TRIGGER sales_order_item_taxes_invalidate_commercial_approval
AFTER INSERT OR UPDATE OR DELETE ON public.sales_order_item_taxes
FOR EACH ROW EXECUTE FUNCTION public.invalidate_commercial_approval_on_sale_line_change();

CREATE TRIGGER sales_order_taxes_invalidate_commercial_approval
AFTER INSERT OR UPDATE OR DELETE ON public.sales_order_taxes
FOR EACH ROW EXECUTE FUNCTION public.invalidate_commercial_approval_on_sale_line_change();
