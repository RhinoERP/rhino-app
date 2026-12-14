import "server-only";

import { toArcaUserMessage } from "../errors";
import { emitSaleInvoice } from "./sale-invoicing.service";

export type BulkArcaInvoiceResult = {
  saleId: string;
  saleNumber: string;
  ok: boolean;
  error?: string;
  invoiceNumber?: string | null;
  idempotent?: boolean;
};

export type BulkArcaInvoiceActionResult = {
  success: boolean;
  results: BulkArcaInvoiceResult[];
  error?: string;
};

export type BulkArcaInvoiceInput = {
  saleId: string;
  saleNumber: string;
  fiscalExchangeRate?: number;
};

export async function emitSaleInvoiceBatch(
  orgSlug: string,
  sales: BulkArcaInvoiceInput[],
  routeSheetId?: string
): Promise<BulkArcaInvoiceResult[]> {
  const results: BulkArcaInvoiceResult[] = [];

  for (const { saleId, saleNumber, fiscalExchangeRate } of sales) {
    try {
      const result = await emitSaleInvoice({
        orgSlug,
        saleId,
        fiscalExchangeRate,
        routeSheetId,
      });
      results.push({
        saleId,
        saleNumber,
        ok: true,
        invoiceNumber: result.invoiceNumber,
        idempotent: result.idempotent,
      });
    } catch (error) {
      results.push({
        saleId,
        saleNumber,
        ok: false,
        error: toArcaUserMessage(error),
      });
    }
  }

  return results;
}
