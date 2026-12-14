-- Preserve the separate VAT 10.5% and RG 5329 amounts from CHESS historical
-- sales exports. These are read-only historical fields; they do not affect
-- operational invoices, ARCA, tax calculations, or accounting entries.
ALTER TABLE public.historical_sales_documents
  ADD COLUMN IF NOT EXISTS vat_105_amount numeric(18, 4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS perception_5329_amount numeric(18, 4) NOT NULL DEFAULT 0;

ALTER TABLE public.historical_sales_document_items
  ADD COLUMN IF NOT EXISTS tax_iva_105 numeric(18, 6) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS perception_5329_amount numeric(18, 6) NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.historical_sales_documents.vat_105_amount IS
  'CHESS historical VAT 10.5% total; retained separately from the 21% and 27% buckets.';
COMMENT ON COLUMN public.historical_sales_documents.perception_5329_amount IS
  'CHESS historical perception RG 5329 total.';
COMMENT ON COLUMN public.historical_sales_document_items.tax_iva_105 IS
  'CHESS historical line VAT 10.5%; retained separately.';
COMMENT ON COLUMN public.historical_sales_document_items.perception_5329_amount IS
  'CHESS historical line perception RG 5329.';
