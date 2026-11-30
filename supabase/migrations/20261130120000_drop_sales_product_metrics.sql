DROP FUNCTION IF EXISTS public.get_historical_sales_product_metrics(uuid, date, date, integer);

DROP VIEW IF EXISTS public.historical_sales_product_report;

NOTIFY pgrst, 'reload schema';
