import { z } from "zod";
import { getPricePerIndividualUnit } from "../utils/case-units";
import type { Movement } from "./kardex-data.service";

const decimal = /^\d+(?:[.,]\d{1,4})?$/;
const costBasisSchema = z.enum(["unit", "box"]);
export type ManualCostBasis = z.infer<typeof costBasisSchema>;

type CostProduct = {
  unit_of_measure: string | null;
  units_per_box: number | null;
};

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
  basis: costBasisSchema.optional(),
});

export type ManualAdjustmentCostInput = z.infer<
  typeof manualAdjustmentCostSchema
>;

function parseAmount(value: string) {
  const text = value.trim();
  return decimal.test(text) ? Number(text.replace(",", ".")) : Number.NaN;
}

export function parseManualAdjustmentCost(
  unitCost: string,
  reason: string,
  basis: ManualCostBasis = "unit"
) {
  return manualAdjustmentCostSchema.safeParse({
    unitCost: parseAmount(unitCost),
    reason,
    basis,
  });
}

export function manualCostBoxSize(product: CostProduct): number | null {
  const size = product.units_per_box;
  return product.unit_of_measure === "CAJA" &&
    size !== null &&
    Number.isSafeInteger(size) &&
    size > 0
    ? size
    : null;
}

export function manualCostPerStockUnit(
  cost: ManualAdjustmentCostInput,
  product: CostProduct
) {
  if (cost.basis !== "box") {
    return cost.unitCost;
  }
  const boxSize = manualCostBoxSize(product);
  if (boxSize === null) {
    throw new Error(
      "No hay una cantidad válida de unidades por caja para este producto."
    );
  }
  return roundBoxCostPerUnit(cost.unitCost, boxSize);
}

function roundBoxCostPerUnit(amount: number, boxSize: number) {
  return Number(getPricePerIndividualUnit(amount, boxSize).toFixed(4));
}

export function previewManualCostPerUnit(value: string, boxSize: number) {
  const amount = manualAdjustmentCostSchema.shape.unitCost.safeParse(
    parseAmount(value)
  );
  return amount.success ? roundBoxCostPerUnit(amount.data, boxSize) : null;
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
