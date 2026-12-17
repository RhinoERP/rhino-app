-- Existing installations assign sale_number before inserting the sales order.
-- If that allocator falls behind already-imported numbers, the unique index
-- rejects otherwise valid sales (including quotes converted to pre-sales).
-- Run after the existing BEFORE INSERT numbering trigger (trigger names are
-- evaluated alphabetically). Do not alter numbers on existing documents.
CREATE FUNCTION public.repair_sales_order_number_collision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Lock even when the proposed number is free: a concurrent insertion may
  -- commit that same number while we wait. The query below runs after the lock
  -- so READ COMMITTED sees the previous transaction's committed sale.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('sales-order-number:' || NEW.organization_id::text, 0)
  );

  -- Historical imports supply their own number. A duplicate there must still
  -- fail rather than silently changing the imported document's identity.
  IF NEW.sale_number IS NOT NULL
    AND NOT coalesce(NEW.is_historical, false)
    AND EXISTS (
      SELECT 1 FROM public.sales_orders AS existing
      WHERE existing.organization_id = NEW.organization_id
        AND existing.sale_number = NEW.sale_number
    )
  THEN
    SELECT coalesce(max(existing.sale_number), 0) + 1
      INTO NEW.sale_number
      FROM public.sales_orders AS existing
      WHERE existing.organization_id = NEW.organization_id;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.repair_sales_order_number_collision() FROM PUBLIC;

CREATE TRIGGER zzzz_repair_sales_order_number_collision
BEFORE INSERT ON public.sales_orders
FOR EACH ROW
EXECUTE FUNCTION public.repair_sales_order_number_collision();
