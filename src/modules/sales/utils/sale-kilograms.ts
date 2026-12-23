import type { SalesExportItem } from "../types";

/** Sum only recorded weights for products sold in kilograms. */
export function getSaleKilograms(
  items: SalesExportItem[] | null | undefined
): number | null {
  let total = 0;
  let hasRecordedWeight = false;

  for (const item of items ?? []) {
    if (item.unitOfMeasure !== "KG" || item.kilograms == null) {
      continue;
    }

    const weight = Number(item.kilograms);
    if (!Number.isFinite(weight)) {
      continue;
    }

    total += weight;
    hasRecordedWeight = true;
  }

  return hasRecordedWeight ? total : null;
}
