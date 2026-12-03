import { describe, expect, it } from "vitest";
import type { SaleProduct } from "@/modules/sales/types";
import { assertPreSaleItemPrices } from "./pre-sale-price-guard";

const product = {
  id: "product",
  price: 120,
  unitOfMeasure: "UN",
  tracksStockUnits: false,
} as SaleProduct;

describe("pre-sale unit price guard", () => {
  it("accepts the calculated price and rejects a forged unit or base price", () => {
    const params = {
      products: [product],
      prices: new Map([["product", 120]]),
    };
    expect(() =>
      assertPreSaleItemPrices({
        ...params,
        items: [{ productId: "product", unitPrice: 120, basePrice: 120 }],
      })
    ).not.toThrow();
    expect(() =>
      assertPreSaleItemPrices({
        ...params,
        items: [{ productId: "product", unitPrice: 1, basePrice: 120 }],
      })
    ).toThrow("precio unitario");
    expect(() =>
      assertPreSaleItemPrices({
        ...params,
        items: [{ productId: "product", unitPrice: 120, basePrice: 1 }],
      })
    ).toThrow("precio unitario");
  });

  it("preserves the stored price after catalog changes, but protects new lines", () => {
    const params = {
      mode: "detail" as const,
      products: [product],
      prices: new Map([["product", 120]]),
      storedItems: [
        { id: "line-1", product_id: "product", unit_price: 90, base_price: 90 },
      ],
    };
    expect(() =>
      assertPreSaleItemPrices({
        ...params,
        items: [{ id: "line-1", productId: "product", unitPrice: 90 }],
      })
    ).not.toThrow();
    expect(() =>
      assertPreSaleItemPrices({
        ...params,
        items: [{ id: "line-1", productId: "product", unitPrice: 100 }],
      })
    ).toThrow("precio unitario");
    expect(() =>
      assertPreSaleItemPrices({
        ...params,
        items: [{ id: "line-new", productId: "product", unitPrice: 100 }],
      })
    ).toThrow("precio unitario");
  });

  it("validates box prices per individual unit and weighted detail prices", () => {
    expect(() =>
      assertPreSaleItemPrices({
        products: [
          { ...product, unitOfMeasure: "CAJA", unitsPerBox: 12 } as SaleProduct,
        ],
        prices: new Map([["product", 120]]),
        items: [{ productId: "product", unitPrice: 10, basePrice: 10 }],
      })
    ).not.toThrow();
    expect(() =>
      assertPreSaleItemPrices({
        mode: "detail",
        products: [
          {
            ...product,
            unitOfMeasure: "KG",
            tracksStockUnits: true,
            averageQuantityPerUnit: 2,
          } as SaleProduct,
        ],
        prices: new Map([["product", 120]]),
        items: [{ productId: "product", unitPrice: 240, basePrice: 120 }],
      })
    ).not.toThrow();
  });

  it("blocks a new manual adjustment while preserving an unchanged old one", () => {
    expect(() =>
      assertPreSaleItemPrices({
        products: [],
        prices: new Map(),
        items: [{ id: "adjustment", productId: null, unitPrice: -30 }],
      })
    ).toThrow("ajustes manuales");
    expect(() =>
      assertPreSaleItemPrices({
        products: [],
        prices: new Map(),
        storedItems: [
          {
            id: "adjustment",
            product_id: null,
            unit_price: -30,
            base_price: -30,
          },
        ],
        items: [{ id: "adjustment", productId: null, unitPrice: -30 }],
      })
    ).not.toThrow();
    expect(() =>
      assertPreSaleItemPrices({
        products: [product],
        prices: new Map([["product", 120]]),
        items: [
          {
            type: "adjustment",
            productId: "product",
            unitPrice: 120,
          },
        ],
      })
    ).toThrow("ajustes manuales");
  });

  it("does not allow omitting a different stored base price", () => {
    expect(() =>
      assertPreSaleItemPrices({
        mode: "detail",
        products: [],
        prices: new Map(),
        storedItems: [
          {
            id: "weighted",
            product_id: "product",
            unit_price: 240,
            base_price: 120,
          },
        ],
        items: [{ id: "weighted", productId: "product", unitPrice: 240 }],
      })
    ).toThrow("precio unitario");
  });
});
