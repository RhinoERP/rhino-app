"use server";

import { revalidatePath } from "next/cache";
import {
  type BulkArcaInvoiceActionResult,
  type BulkArcaInvoiceInput,
  emitSaleInvoiceBatch,
} from "../server/sale-invoice-batch";
import { SALE_INVOICE_BATCH_SIZE } from "../types";

export type {
  BulkArcaInvoiceActionResult,
  BulkArcaInvoiceResult,
} from "../server/sale-invoice-batch";

export async function bulkEmitSaleInvoicesAction(
  orgSlug: string,
  sales: BulkArcaInvoiceInput[]
): Promise<BulkArcaInvoiceActionResult> {
  if (sales.length === 0) {
    return {
      success: false,
      results: [],
      error: "No hay ventas seleccionadas",
    };
  }

  if (sales.length > SALE_INVOICE_BATCH_SIZE) {
    return {
      success: false,
      results: [],
      error: "No se pueden emitir más de 20 facturas a la vez",
    };
  }

  const results = await emitSaleInvoiceBatch(orgSlug, sales);

  revalidatePath(`/org/${orgSlug}/ventas`);

  return {
    success: true,
    results,
  };
}
