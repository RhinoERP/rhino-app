"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ArcaValidationError, toArcaUserMessage } from "@/modules/arca/errors";
import { assertCanIssueOrganizationArca } from "@/modules/arca/server/access";
import {
  type BulkArcaInvoiceActionResult,
  type BulkArcaInvoiceInput,
  type BulkArcaInvoiceResult,
  emitSaleInvoiceBatch,
} from "@/modules/arca/server/sale-invoice-batch";
import { SALE_INVOICE_BATCH_SIZE } from "@/modules/arca/types";
import { getRouteSheetInvoiceState } from "../route-sheet-invoicing";
import { getRouteSheetWithSales } from "../service/route-sheets.service";
import type { RouteSheetSale } from "../types";

const routeSheetInput = z.object({
  orgSlug: z.string().trim().min(1),
  routeSheetId: z.uuid(),
});

const emitRouteSheetInvoicesInput = routeSheetInput.extend({
  sales: z
    .array(
      z.object({
        saleId: z.uuid(),
        fiscalExchangeRate: z.number().positive().optional(),
      })
    )
    .min(1)
    .max(SALE_INVOICE_BATCH_SIZE),
});

function prepareInvoice(
  sale: RouteSheetSale,
  fiscalExchangeRate: number | undefined
): BulkArcaInvoiceInput | BulkArcaInvoiceResult {
  const entry = {
    saleId: sale.id,
    saleNumber: `#${sale.sale_number ?? sale.id}`,
  };
  const { state, label } = getRouteSheetInvoiceState(sale);
  if (state === "authorized") {
    return {
      ...entry,
      ok: true,
      invoiceNumber: sale.invoice_number,
      idempotent: true,
    };
  }
  if (state !== "ready" && state !== "retry") {
    return { ...entry, ok: false, error: label };
  }
  if (sale.currency === "USD" && fiscalExchangeRate === undefined) {
    return {
      ...entry,
      ok: false,
      error: "Falta la cotización fiscal de esta venta en USD.",
    };
  }
  return { ...entry, fiscalExchangeRate };
}

export async function emitRouteSheetInvoicesAction(
  input: z.input<typeof emitRouteSheetInvoicesInput>
): Promise<BulkArcaInvoiceActionResult> {
  try {
    const parsed = emitRouteSheetInvoicesInput.safeParse(input);
    if (!parsed.success) {
      throw new ArcaValidationError(
        "Revisá las ventas y sus cotizaciones antes de emitir."
      );
    }
    const { orgSlug, routeSheetId, sales } = parsed.data;
    const [, sheet] = await Promise.all([
      assertCanIssueOrganizationArca(orgSlug),
      getRouteSheetWithSales(orgSlug, routeSheetId),
    ]);
    if (sheet.status !== "PENDING") {
      throw new ArcaValidationError(
        "Solo se puede facturar en lote desde una hoja pendiente."
      );
    }
    const salesById = new Map(sheet.sales.map((sale) => [sale.id, sale]));
    const requestedIds = new Set(sales.map(({ saleId }) => saleId));
    if (requestedIds.size !== sales.length) {
      throw new ArcaValidationError(
        "La selección contiene ventas repetidas. Actualizá y volvé a intentar."
      );
    }

    const issuable: BulkArcaInvoiceInput[] = [];
    const results: BulkArcaInvoiceResult[] = [];
    for (const { saleId, fiscalExchangeRate } of sales) {
      const sale = salesById.get(saleId);
      if (!sale) {
        throw new ArcaValidationError(
          "Una de las ventas no pertenece a esta hoja. Actualizá y volvé a intentar."
        );
      }
      const prepared = prepareInvoice(sale, fiscalExchangeRate);
      if ("ok" in prepared) {
        results.push(prepared);
      } else {
        issuable.push(prepared);
      }
    }
    results.push(
      ...(await emitSaleInvoiceBatch(orgSlug, issuable, routeSheetId))
    );
    revalidatePath(`/org/${orgSlug}/hoja-de-ruta`);
    revalidatePath(`/org/${orgSlug}/ventas`);
    return { success: true, results };
  } catch (error) {
    return { success: false, results: [], error: toArcaUserMessage(error) };
  }
}

export async function listRouteSheetInvoicePdfsAction(
  input: z.input<typeof routeSheetInput>
) {
  try {
    const { orgSlug, routeSheetId } = routeSheetInput.parse(input);
    const sheet = await getRouteSheetWithSales(orgSlug, routeSheetId);
    return {
      success: true as const,
      scheduledDate: sheet.scheduled_date,
      invoices: sheet.sales
        .filter((sale) => sale.arca_status === "authorized")
        .map((sale) => ({
          id: sale.id,
          label: sale.invoice_number || `#${sale.sale_number ?? sale.id}`,
        })),
    };
  } catch (error) {
    return { success: false as const, error: toArcaUserMessage(error) };
  }
}
