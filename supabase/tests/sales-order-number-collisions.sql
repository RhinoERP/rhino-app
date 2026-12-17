-- Run against an empty disposable database with:
-- psql -v ON_ERROR_STOP=1 -f supabase/tests/sales-order-number-collisions.sql
\set ON_ERROR_STOP on
CREATE TABLE public.sales_orders (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL,
  sale_number bigint,
  is_historical boolean NOT NULL DEFAULT false,
  CONSTRAINT sales_orders_org_number_unique UNIQUE (organization_id, sale_number)
);

-- Simulate an existing, out-of-date number allocator.
CREATE FUNCTION public.fixture_assign_sale_number()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.sale_number IS NULL THEN NEW.sale_number := 1; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER assign_sale_number BEFORE INSERT ON public.sales_orders
FOR EACH ROW EXECUTE FUNCTION public.fixture_assign_sale_number();

\ir ../migrations/20261217000000_repair_sales_order_number_collisions.sql

BEGIN;
INSERT INTO public.sales_orders (organization_id, sale_number)
VALUES (md5('safe-dc')::uuid, 1), (md5('safe-dc')::uuid, 17);
INSERT INTO public.sales_orders (organization_id) VALUES (md5('safe-dc')::uuid);
INSERT INTO public.sales_orders (organization_id) VALUES (md5('safe-dc')::uuid);
INSERT INTO public.sales_orders (organization_id) VALUES (md5('other-org')::uuid);

DO $$
BEGIN
  IF (SELECT array_agg(sale_number ORDER BY sale_number)
      FROM public.sales_orders WHERE organization_id = md5('safe-dc')::uuid)
     IS DISTINCT FROM ARRAY[1, 17, 18, 19]::bigint[] THEN
    RAISE EXCEPTION 'La numeración de Safe DC no se recuperó';
  END IF;
  IF (SELECT sale_number FROM public.sales_orders
      WHERE organization_id = md5('other-org')::uuid) <> 1 THEN
    RAISE EXCEPTION 'La numeración de otra organización fue modificada';
  END IF;

  BEGIN
    INSERT INTO public.sales_orders (organization_id, sale_number, is_historical)
    VALUES (md5('safe-dc')::uuid, 1, true);
    RAISE EXCEPTION 'Se aceptó una importación histórica duplicada';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;
END;
$$;
ROLLBACK;
