import { z } from "zod";
import type { Movement } from "./kardex-data.service";

const decimal = /^\d+(?:[.,]\d{1,4})?$/;

export const manualAdjustmentCostSchema = z.object({
  unitCost: z
    .number()
    .min(0)
    .max(999_999_999_999)
    .refine(
      (value) => decimal.test(String(value)),
      "El costo admite hasta cuatro decimales"
    ),
  reason: z.string().trim().min(1, "Indicá de dónde sale el costo").max(500),
});

export type ManualAdjustmentCostInput = z.infer<
  typeof manualAdjustmentCostSchema
>;

export function parseManualAdjustmentCost(unitCost: string, reason: string) {
  const text = unitCost.trim();
  return manualAdjustmentCostSchema.safeParse({
    unitCost: decimal.test(text) ? Number(text.replace(",", ".")) : Number.NaN,
    reason,
  });
}

export function isManualAdjustmentEntry(movement: Movement): boolean {
  return (
    (movement.type === "ADJUSTMENT" || movement.type === "INBOUND") &&
    movement.source === "MANUAL" &&
    movement.new_stock > movement.previous_stock &&
    !(
      movement.purchase_receipt_id ||
      movement.transfer_id ||
      movement.reentry_source_lot_id ||
      movement.sales_return_item_id ||
      movement.mercadolibre_return_item_id ||
      movement.mercadolibre_sale_item_id ||
      movement.pos_sale_item_id
    )
  );
}

export const MANUAL_COST_REASON_LABEL = "Motivo o referencia del costo";

export function manualCostUnitLabel(stockUnit: string) {
  const units: Record<string, string> = {
    CAJA: "unidad individual",
    KG: "kg",
    LT: "litro",
    MT: "metro",
  };
  return units[stockUnit] ?? "unidad de stock";
}
