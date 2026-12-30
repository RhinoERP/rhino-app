import type { SalesOrderWithCustomer } from "../service/sales.service";

export function canDownloadSaleDetailPdf(
  sale: Pick<
    SalesOrderWithCustomer,
    "sales_channel" | "document_type" | "is_historical"
  >
): boolean {
  return (
    sale.sales_channel === "WHOLESALE" &&
    sale.document_type === "STANDARD" &&
    !sale.is_historical
  );
}
