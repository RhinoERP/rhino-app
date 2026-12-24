import { describe, expect, it } from "vitest";
import { catalogChanges, parseProductCatalog } from "./product-catalog";

describe("product catalog", () => {
  it("preserves omitted fields and distinguishes false, zero and unknown", () => {
    expect(parseProductCatalog({})).toEqual({});
    expect(
      parseProductCatalog({
        is_alcoholic: false,
        is_mobile_enabled: null,
        weight_per_box: 0,
        content_per_box: 0,
      })
    ).toEqual({
      is_alcoholic: false,
      is_mobile_enabled: null,
      weight_per_box: null,
      content_per_box: null,
    });
  });

  it("calculates only with a known unit and a positive pack size", () => {
    expect(parseProductCatalog({ content_per_box: 4.5 }, 6)).toEqual({
      content_per_box: 4.5,
    });
    expect(
      parseProductCatalog({ content_unit: "LT", content_per_box: 4.5 }, 6)
        .content_per_unit
    ).toBe(0.75);
    expect(
      parseProductCatalog({ content_unit: "LT", content_per_box: 4.5 }, 0)
        .content_per_unit
    ).toBeUndefined();
  });

  it("retains manual edits and supports clearing them", () => {
    const product = {
      content_unit: "LT" as const,
      content_per_box: 4.5,
      units_per_box: 6,
      content_per_unit: 0.7,
    };
    expect(catalogChanges({}, product, 6)).toEqual({});
    expect(catalogChanges({}, product, 3)).toEqual({ content_per_unit: 1.5 });
    expect(catalogChanges({ content_per_unit: 0.8 }, product, 3)).toEqual({
      content_per_unit: 0.8,
    });
    expect(catalogChanges({ content_per_unit: null }, product, 3)).toEqual({
      content_per_unit: null,
    });
  });

  it("rejects duplicate suppliers and negative weights", () => {
    const row = {
      supplier_id: "00000000-0000-4000-8000-000000000001",
      supplier_product_code: "0012",
    };
    expect(
      parseProductCatalog({ supplier_codes: [row] }).supplier_codes
    ).toEqual([row]);
    expect(() => parseProductCatalog({ supplier_codes: [row, row] })).toThrow(
      "proveedor"
    );
    expect(() => parseProductCatalog({ weight_per_box: -1 })).toThrow();
  });
});
