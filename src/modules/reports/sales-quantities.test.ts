import { describe, expect, it } from "vitest";
import { saleQuantitiesByOrder } from "./sales-quantities";

describe("unidades de ventas por comprobante", () => {
  it("suma líneas sin multiplicar ventas y conserva la regla del reporte por producto", () => {
    const totals = saleQuantitiesByOrder(
      [
        {
          saleId: "sale-1",
          productId: "un",
          quantity: 3,
          unitQuantity: null,
          isAdjustment: false,
        },
        {
          saleId: "sale-1",
          productId: "kg",
          quantity: 2,
          unitQuantity: 5.5,
          isAdjustment: false,
        },
        {
          saleId: "sale-1",
          productId: "lt",
          quantity: 4,
          unitQuantity: 7.25,
          isAdjustment: false,
        },
        {
          saleId: "sale-1",
          productId: "un",
          quantity: 100,
          unitQuantity: null,
          isAdjustment: true,
        },
        {
          saleId: "sale-2",
          productId: "kg",
          quantity: 1,
          unitQuantity: null,
          isAdjustment: false,
        },
      ],
      new Map([
        ["un", { unit: "UN", weightPerUnit: 0.5 }],
        ["kg", { unit: "KG" }],
        ["lt", { unit: "LT" }],
      ])
    );
    expect(totals.get("sale-1")).toEqual({
      unidades: 9,
      kilos: 14.25,
      estimated: true,
    });
    expect(totals.get("sale-2")).toEqual({
      unidades: 1,
      kilos: 1,
      estimated: false,
    });
  });

  it("conserva las unidades de productos sin ficha y no les inventa kg/lt", () => {
    expect(
      saleQuantitiesByOrder(
        [
          {
            saleId: "sale-1",
            productId: "missing",
            quantity: 2,
            unitQuantity: 20,
            isAdjustment: false,
          },
        ],
        new Map()
      ).get("sale-1")
    ).toEqual({ unidades: 2, kilos: 0, estimated: false });
  });
});
