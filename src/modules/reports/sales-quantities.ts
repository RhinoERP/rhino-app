import {
  type SalesLinePresentation,
  type SalesLineSnapshot,
  salesLineMeasures,
} from "./dashboard-measures";

export type OrderQuantities = {
  unidades: number;
  kilos: number;
  estimated: boolean;
};

/** Las métricas de líneas se suman por venta; nunca multiplican comprobantes. */
export function saleQuantitiesByOrder(
  lines: {
    saleId: string;
    productId: string | null;
    quantity: number;
    unitQuantity: number | null;
    isAdjustment: boolean;
    snapshot?: SalesLineSnapshot;
  }[],
  products: Map<string, SalesLinePresentation>
): Map<string, OrderQuantities> {
  const totals = new Map<string, OrderQuantities>();
  for (const line of lines) {
    if (line.isAdjustment) {
      continue;
    }
    const measures = salesLineMeasures({
      ...line,
      product: line.productId ? products.get(line.productId) : undefined,
    });
    const current = totals.get(line.saleId) ?? {
      unidades: 0,
      kilos: 0,
      estimated: false,
    };
    current.unidades += line.quantity;
    current.kilos += measures.kilos + measures.litros;
    current.estimated ||= measures.estimated;
    totals.set(line.saleId, current);
  }
  return totals;
}
