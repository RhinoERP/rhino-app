-- Private Storage path for the CHESS reprint of an already-issued historical
-- voucher. The application stores no public URL and never issues documents.
ALTER TABLE public.historical_sales_documents
  ADD COLUMN IF NOT EXISTS pdf_storage_path text;

COMMENT ON COLUMN public.historical_sales_documents.pdf_storage_path IS
  'Private documents bucket path for the stored CHESS reprint PDF of this existing historical voucher.';
