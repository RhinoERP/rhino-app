/** Cantidades por línea de venta, sin mezclar peso con unidades o litros. */
export function salesLineMeasures({
  unit,
  quantity,
  unitQuantity,
  unitsPerBox,
}: {
  unit: string | null | undefined;
  quantity: number;
  unitQuantity: number | null;
  unitsPerBox: number | null;
}): { kilos: number; cajas: number } {
  const sold = Number.isFinite(quantity) && quantity > 0 ? quantity : 0;
  const weight =
    unitQuantity !== null && Number.isFinite(unitQuantity)
      ? unitQuantity
      : sold;
  return {
    kilos: unit === "KG" ? weight : 0,
    cajas:
      unit === "CAJA" &&
      Number.isSafeInteger(unitsPerBox) &&
      unitsPerBox !== null &&
      unitsPerBox > 0
        ? Math.floor(sold / unitsPerBox)
        : 0,
  };
}
