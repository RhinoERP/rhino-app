import { describe, expect, it } from "vitest";
import type { PreSaleCreationSnapshot } from "@/modules/sales/service/pre-sale-creation-snapshot.service";
import { comparePreSaleToCreation } from "./pre-sale-creation-changes";

const original: PreSaleCreationSnapshot = {
  sale_date: "2026-11-01",
  expiration_date: "2026-11-11",
  credit_days: 10,
  items: [
    {
      id: "item-a",
      productId: "product-a",
      productVariantId: null,
      name: "Producto A",
      quantity: 1,
      unitQuantity: null,
      unitOfMeasure: "UN",
    },
    {
      id: "item-b",
      productId: "product-b",
      productVariantId: null,
      name: "Producto B",
      quantity: 1,
      unitQuantity: null,
      unitOfMeasure: "KG",
    },
  ],
};

const current = {
  sale_date: "2026-11-01",
  expiration_date: "2026-11-11",
  credit_days: 10,
  items: original.items.map(({ id, productId, name, quantity }) => ({
    id,
    productId,
    name,
    quantity,
  })),
};

describe("pre-sale creation comparison", () => {
  it("does not show changes when dates and product quantities match", () => {
    const result = comparePreSaleToCreation(original, current);
    expect(result.hasChanges).toBe(false);
    expect(result.changedItems).toEqual([]);
  });

  it("compares due days and each product instead of adding incompatible units", () => {
    const result = comparePreSaleToCreation(original, {
      ...current,
      expiration_date: "2026-12-01",
      credit_days: 30,
      items: current.items.map((item) => ({ ...item, quantity: 15 })),
    });
    expect(result.expiration?.originalDays).toBe(10);
    expect(result.expiration?.currentDays).toBe(30);
    expect(result.changedItems).toEqual([
      {
        id: "item-a-original",
        name: "Producto A",
        originalQuantity: 1,
        currentQuantity: 15,
        originalMeasured: null,
        currentMeasured: null,
        unitOfMeasure: "UN",
      },
      {
        id: "item-b-original",
        name: "Producto B",
        originalQuantity: 1,
        currentQuantity: 15,
        originalMeasured: null,
        currentMeasured: null,
        unitOfMeasure: "KG",
      },
    ]);
    expect(result.originalLineCount).toBe(2);
    expect(result.currentLineCount).toBe(2);
  });

  it("shows added and removed products and never counts manual adjustments", () => {
    const result = comparePreSaleToCreation(original, {
      ...current,
      items: [
        current.items[0],
        {
          id: "item-c",
          name: "Producto C",
          productId: "product-c",
          quantity: 3,
        },
        { id: "adjustment", name: "Descuento", productId: null, quantity: 1 },
      ],
    });
    expect(
      result.changedItems.map(
        ({ name, originalQuantity, currentQuantity }) => ({
          name,
          originalQuantity,
          currentQuantity,
        })
      )
    ).toEqual([
      { name: "Producto B", originalQuantity: 1, currentQuantity: 0 },
      { name: "Producto C", originalQuantity: 0, currentQuantity: 3 },
    ]);
  });

  it("flags a changed measured quantity even when the item count stays the same", () => {
    const result = comparePreSaleToCreation(original, {
      ...current,
      items: current.items.map((item) =>
        item.id === "item-b" ? { ...item, unitQuantity: 15 } : item
      ),
    });
    expect(result.changedItems).toHaveLength(1);
    expect(result.changedItems[0]).toMatchObject({
      name: "Producto B",
      originalQuantity: 1,
      currentQuantity: 1,
      originalMeasured: null,
      currentMeasured: 15,
      unitOfMeasure: "KG",
    });
  });

  it("shows both products if an existing line is replaced without changing its quantity", () => {
    const result = comparePreSaleToCreation(original, {
      ...current,
      items: current.items.map((item) =>
        item.id === "item-a"
          ? { ...item, productId: "product-c", name: "Producto C" }
          : item
      ),
    });
    expect(result.changedItems).toMatchObject([
      { name: "Producto A", originalQuantity: 1, currentQuantity: 0 },
      { name: "Producto C", originalQuantity: 0, currentQuantity: 1 },
    ]);
  });
});
