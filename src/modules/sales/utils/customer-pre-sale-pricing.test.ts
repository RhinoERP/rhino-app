import { describe, expect, it } from "vitest";
import type { PriceLevel } from "@/modules/price-levels/types";
import type { SaleProduct } from "@/modules/sales/types";
import type { SalesPriceList } from "@/modules/sales-price-lists/types";
import {
  buildPriceLevelAssignment,
  buildProductPriceMap,
  resolveAssignment,
} from "./customer-pre-sale-pricing";

const product = {
  id: "product",
  supplierId: "supplier",
  price: 120,
  costPrice: 100,
} as SaleProduct;
const level = { id: "level", margin: 30 } as PriceLevel;
const adjustment = {
  id: "adjustment",
  type: "PERCENTAGE",
  value: 10,
} as SalesPriceList;

describe("customer pre-sale prices", () => {
  it("calculates the customer level and adjustment from the same shared formula", () => {
    const prices = buildProductPriceMap({
      products: [product],
      supplierAssignmentMap: new Map(),
      supplierPriceListItems: new Map(),
      fallback: buildPriceLevelAssignment(level, adjustment),
    });
    expect(prices.get("product")).toBe(143);
  });

  it("uses supplier assignments unless a sale-level override is selected", () => {
    const supplierAssignment = resolveAssignment(
      {
        supplier_id: "supplier",
        price_level_id: null,
        sales_price_list_id: null,
      } as Parameters<typeof resolveAssignment>[0],
      [level],
      [adjustment]
    );
    const params = {
      products: [product],
      supplierAssignmentMap: new Map([["supplier", supplierAssignment]]),
      supplierPriceListItems: new Map(),
      fallback: buildPriceLevelAssignment(null, adjustment),
    };
    expect(buildProductPriceMap(params).get("product")).toBe(120);
    expect(
      buildProductPriceMap({ ...params, overrideLevel: level }).get("product")
    ).toBe(143);
  });
});
