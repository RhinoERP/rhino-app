import { describe, expect, it } from "vitest";
import { checkoutPreview } from "./checkout-preview";

const iva = { taxId: "iva", name: "IVA", rate: 21 };
const local = { taxId: "local", name: "Local", rate: 10 };

describe("vista previa de cobro POS", () => {
  it("aplica los impuestos del producto aunque no haya impuesto general", () => {
    expect(
      checkoutPreview(
        [
          {
            lineId: "1",
            productId: "camisa",
            quantity: 1,
            unitPrice: 100,
            discountPercentage: 0,
            taxes: [iva],
          },
        ],
        0,
        []
      )
    ).toMatchObject({ subtotal: 100, totalTaxAmount: 21, total: 121 });
  });

  it("usa el impuesto general solo si el producto no tiene asignaciones", () => {
    const lines = [
      {
        lineId: "1",
        productId: "a",
        quantity: 1,
        unitPrice: 100,
        discountPercentage: 0,
        taxes: [iva],
      },
      {
        lineId: "2",
        productId: "b",
        quantity: 1,
        unitPrice: 100,
        discountPercentage: 0,
        taxes: [],
      },
    ];
    expect(checkoutPreview(lines, 0, [local])).toMatchObject({
      subtotal: 200,
      totalTaxAmount: 31,
      total: 231,
    });
  });

  it("prorratea descuento global y calcula el impuesto sobre el neto", () => {
    const lines = [
      {
        lineId: "1",
        productId: "a",
        quantity: 1,
        unitPrice: 100,
        discountPercentage: 10,
        taxes: [iva],
      },
    ];
    expect(checkoutPreview(lines, 50, [])).toMatchObject({
      subtotal: 90,
      lineDiscountAmount: 10,
      globalDiscountAmount: 45,
      totalTaxAmount: 9.45,
      total: 54.45,
    });
  });
});
