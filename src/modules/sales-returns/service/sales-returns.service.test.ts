import { describe, expect, it, vi } from "vitest";
import { resolveReturnLines } from "./sales-returns.service";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/modules/inventory/service/stock-reentry.service", () => ({
  applyStockReentries: vi.fn(),
  checkReentryOrigins: vi.fn(),
  undoStockReentries: vi.fn(),
}));
vi.mock("@/modules/organizations/service/organizations.service", () => ({
  getOrganizationBySlug: vi.fn(),
}));

function resolveReturn(params: {
  quantity: number;
  soldQuantity: number;
  unitPrice: number;
  subtotal: number;
  lineDiscount: number;
  taxAmount: number;
  returnedQuantity?: number;
}) {
  const saleItem = {
    id: "sale-item-1",
    product_id: "product-1",
    product_variant_id: null,
    lot_id: "lot-1",
    quantity: params.soldQuantity,
    unit_price: params.unitPrice,
    subtotal: params.subtotal,
    discount_amount: params.lineDiscount,
    product: { unit_of_measure: "UN" },
    taxes: [{ rate: 21, tax_amount: params.taxAmount }],
  } as unknown as Parameters<typeof resolveReturnLines>[0]["saleItems"][number];

  return resolveReturnLines({
    requestedItems: [
      {
        posSaleItemId: saleItem.id,
        quantity: params.quantity,
        unitQuantity: null,
        reason: null,
      },
    ],
    saleItems: [saleItem],
    returnedByItemId: new Map([[saleItem.id, params.returnedQuantity ?? 0]]),
    saleDiscountAmount: params.lineDiscount,
  })[0];
}

describe("POS return amounts with tax", () => {
  it("includes saved IVA in the amount available for a full return", () => {
    const line = resolveReturn({
      quantity: 1,
      soldQuantity: 1,
      unitPrice: 46_500,
      subtotal: 46_500,
      lineDiscount: 0,
      taxAmount: 9765,
    });

    expect(line).toMatchObject({
      subtotalAmount: 46_500,
      taxAmount: 9765,
      totalAmount: 56_265,
      taxRate: 21,
    });
  });

  it("includes the proportional tax in a partial return after line discounts", () => {
    const line = resolveReturn({
      quantity: 1,
      soldQuantity: 2,
      unitPrice: 100,
      subtotal: 180,
      lineDiscount: 20,
      taxAmount: 37.8,
    });

    expect(line).toMatchObject({
      subtotalAmount: 90,
      taxAmount: 18.9,
      totalAmount: 108.9,
      discountAmount: 10,
      taxRate: 21,
    });
  });

  it("includes tax after distributing the sale-wide discount", () => {
    const saleItem = {
      id: "sale-item-1",
      product_id: "product-1",
      product_variant_id: null,
      lot_id: "lot-1",
      quantity: 2,
      unit_price: 100,
      subtotal: 200,
      discount_amount: 0,
      product: { unit_of_measure: "UN" },
      taxes: [{ rate: 21, tax_amount: 21 }],
    } as unknown as Parameters<
      typeof resolveReturnLines
    >[0]["saleItems"][number];

    const line = resolveReturnLines({
      requestedItems: [
        {
          posSaleItemId: saleItem.id,
          quantity: 1,
          unitQuantity: null,
          reason: null,
        },
      ],
      saleItems: [saleItem],
      returnedByItemId: new Map(),
      saleDiscountAmount: 100,
    })[0];

    expect(line).toMatchObject({
      subtotalAmount: 50,
      taxAmount: 10.5,
      totalAmount: 60.5,
      discountAmount: 50,
    });
  });

  it("allocates only the tax of the still-unreturned quantity", () => {
    const line = resolveReturn({
      quantity: 1,
      soldQuantity: 2,
      unitPrice: 100,
      subtotal: 200,
      lineDiscount: 0,
      taxAmount: 42,
      returnedQuantity: 1,
    });

    expect(line).toMatchObject({
      subtotalAmount: 100,
      taxAmount: 21,
      totalAmount: 121,
    });
  });
});
