"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getRouteSheetWithSales } from "@/modules/route-sheets/service/route-sheets.service";
import { getSalesOrderById } from "@/modules/sales/service/sales.service";
import { ArcaValidationError, toArcaUserMessage } from "../errors";
import { reconcileSaleInvoice } from "../server/sale-invoicing.service";
import type { ArcaActionResult, ArcaSaleInvoiceResult } from "../types";

const schema = z.object({
  orgSlug: z.string().trim().min(1),
  saleId: z.uuid(),
  routeSheetId: z.uuid().optional(),
});

export async function reconcileSaleInvoiceAction(
  input: z.input<typeof schema>
): Promise<ArcaActionResult<ArcaSaleInvoiceResult>> {
  try {
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      throw new ArcaValidationError("La venta indicada no es válida.");
    }
    const { orgSlug, saleId, routeSheetId } = parsed.data;
    const sale = routeSheetId
      ? (
          await getRouteSheetWithSales(orgSlug, routeSheetId, saleId)
        ).sales.find((entry) => entry.id === saleId)
      : await getSalesOrderById(orgSlug, saleId);
    if (!sale) {
      throw new ArcaValidationError("La venta no está disponible.");
    }

    const data = await reconcileSaleInvoice(orgSlug, saleId);
    revalidatePath(`/org/${orgSlug}/ventas/${saleId}`);
    revalidatePath(`/org/${orgSlug}/ventas`);
    revalidatePath(`/org/${orgSlug}/hoja-de-ruta`);
    return { success: true, data };
  } catch (error) {
    return { success: false, error: toArcaUserMessage(error) };
  }
}
