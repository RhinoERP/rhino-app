/** Las métricas de líneas se suman por venta; nunca multiplican comprobantes. */
export function saleQuantitiesByOrder(
  lines: {
    saleId: string;
    productId: string | null;
    quantity: number;
    unitQuantity: number | null;
    isAdjustment: boolean;
  }[],
  unitsOfMeasure: Map<string, string | null>
): Map<string, { unidades: number; kilos: number }> {
  const totals = new Map<string, { unidades: number; kilos: number }>();
  for (const line of lines) {
    if (line.isAdjustment) {
      continue;
    }
    const unit = line.productId ? unitsOfMeasure.get(line.productId) : null;
    const current = totals.get(line.saleId) ?? { unidades: 0, kilos: 0 };
    current.unidades += line.quantity;
    if (unit === "KG" || unit === "LT") {
      current.kilos += line.unitQuantity ?? line.quantity;
    }
    totals.set(line.saleId, current);
  }
  return totals;
}
