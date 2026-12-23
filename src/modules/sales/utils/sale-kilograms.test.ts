import { describe, expect, it } from "vitest";
import type { SalesExportItem } from "../types";
import { getSaleKilograms } from "./sale-kilograms";

function item(
  unitOfMeasure: SalesExportItem["unitOfMeasure"],
  kilograms: number | null
): SalesExportItem {
  return {
    productId: "product",
    productName: "Producto",
    supplierName: null,
    units: null,
    kilograms,
    unitOfMeasure,
    tracksStockUnits: false,
    unitsPerBox: null,
    subtotal: null,
  };
}

describe("getSaleKilograms", () => {
  it("sums only recorded weights of KG items", () => {
    expect(
      getSaleKilograms([
        item("KG", 12.25),
        item("KG", 3.5),
        item("LT", 10),
        item("UN", 4),
        item("CAJA", 2),
        item("KG", null),
      ])
    ).toBe(15.75);
  });

  it("returns null when there is no recorded weight", () => {
    expect(getSaleKilograms([])).toBeNull();
    expect(getSaleKilograms(undefined)).toBeNull();
    expect(getSaleKilograms([item("KG", null), item("LT", 5)])).toBeNull();
  });

  it("keeps an explicitly recorded zero instead of showing missing data", () => {
    expect(getSaleKilograms([item("KG", 0)])).toBe(0);
  });
});
