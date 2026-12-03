"use server";

import { revalidatePath } from "next/cache";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";
import { LOT_COST_WRITE_PERMISSIONS } from "../access";
import { getCostLot, getLotCostContext } from "../service/lot-costs.service";
import { invoiceCostInputSchema } from "../utils/invoice-input";

export async function confirmLotInvoiceCostAction(input: unknown) {
  const parsed = invoiceCostInputSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: parsed.error.issues[0].message };
  }
  const {
    orgSlug,
    lotId,
    invoiceId,
    lineReference,
    net,
    vat,
    internalTax,
    reason,
    expectedConfirmedAt,
  } = parsed.data;
  await ensure(LOT_COST_WRITE_PERMISSIONS, orgSlug);
  try {
    const context = await getLotCostContext(orgSlug);
    if (!context) {
      return {
        success: false as const,
        error: "El consolidado no está habilitado.",
      };
    }
    const lot = await getCostLot(context, lotId);
    if (!lot?.cost) {
      return {
        success: false as const,
        error: "El lote no tiene un ingreso histórico disponible.",
      };
    }
    const args = {
      p_snapshot_id: lot.cost.id,
      p_supplier_invoice_id: invoiceId,
      p_invoice_line_reference: lineReference,
      p_net_amount: Number(net.replace(",", ".")),
      p_vat_amount: Number(vat.replace(",", ".")),
      p_internal_tax_amount: Number(internalTax.replace(",", ".")),
      p_reason: reason || undefined,
      p_expected_confirmed_at: expectedConfirmedAt,
    };
    const { error } = await context.client.rpc(
      "confirm_lot_purchase_invoice_cost",
      args
    );
    if (error) {
      return { success: false as const, error: error.message };
    }
  } catch {
    return {
      success: false as const,
      error: "No se pudo confirmar el costo facturado.",
    };
  }
  revalidatePath(`/org/${orgSlug}/precios/consolidado-costos`);
  revalidatePath(`/org/${orgSlug}/precios/consolidado-costos/${lotId}`);
  return { success: true as const };
}
