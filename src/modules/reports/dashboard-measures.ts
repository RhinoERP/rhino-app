export type SalesLinePresentation = {
  unit: string | null;
  unitsPerBox?: number | null;
  tracksStockUnits?: boolean | null;
  weightPerUnit?: number | null;
};

export type SalesLineSnapshot = Omit<SalesLinePresentation, "weightPerUnit"> & {
  // null = anterior a la captura; 0 = el producto no tenía factor.
  weightPerUnit: number | null;
};

export const ESTIMATED_SALES_MEASURES_NOTE =
  "Algunas cantidades de kg/L se estimaron con el valor por unidad actual de la ficha, porque el renglón no tenía esa equivalencia guardada.";

/** Cantidades por línea de venta, sin mezclar kilos con litros en el tablero. */
export function salesLineMeasures({
  quantity,
  unitQuantity,
  product,
  snapshot,
}: {
  quantity: number;
  unitQuantity: number | null;
  product?: SalesLinePresentation;
  snapshot?: SalesLineSnapshot;
}) {
  const unit = snapshot?.unit ?? product?.unit ?? null;
  const sameUnit = product?.unit === unit;
  const unitsPerBox =
    snapshot?.unitsPerBox ?? (sameUnit ? product?.unitsPerBox : null);
  const tracksStockUnits =
    snapshot?.tracksStockUnits ??
    (sameUnit && product?.tracksStockUnits === true);
  const savedFactor = snapshot?.weightPerUnit ?? null;
  const currentFactor = sameUnit ? (product?.weightPerUnit ?? 0) : 0;
  const factor = savedFactor ?? currentFactor;
  const sold = Number.isFinite(quantity) ? quantity : 0;
  const measured = resolveMeasuredQuantity({
    unit,
    sold,
    unitQuantity,
    tracksStockUnits,
    factor,
  });
  return {
    unit,
    kilos: unit === "LT" ? 0 : measured.quantity,
    litros: unit === "LT" ? measured.quantity : 0,
    estimated: measured.usesFactor && savedFactor === null,
    cajas:
      unit === "CAJA" &&
      Number.isSafeInteger(unitsPerBox) &&
      unitsPerBox != null &&
      unitsPerBox > 0
        ? Math.floor(Math.max(0, sold) / unitsPerBox)
        : 0,
  };
}

function resolveMeasuredQuantity({
  unit,
  sold,
  unitQuantity,
  tracksStockUnits,
  factor,
}: {
  unit: string | null;
  sold: number;
  unitQuantity: number | null;
  tracksStockUnits: boolean;
  factor: number;
}) {
  if (unit === "KG" || unit === "LT") {
    if (unitQuantity !== null && Number.isFinite(unitQuantity)) {
      return { quantity: unitQuantity, usesFactor: false };
    }
    if (!tracksStockUnits) {
      return { quantity: sold, usesFactor: false };
    }
  } else if (unit !== "UN") {
    return { quantity: 0, usesFactor: false };
  }

  const quantity = Number.isFinite(factor) && factor > 0 ? sold * factor : 0;
  return { quantity, usesFactor: quantity !== 0 };
}
