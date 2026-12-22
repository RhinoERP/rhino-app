import { describe, expect, it } from "vitest";
import {
  buildKardex,
  type KardexMovement,
  type KardexOpening,
} from "./kardex-engine";

function movement(
  input: Partial<KardexMovement> &
    Pick<KardexMovement, "id" | "date" | "lotId" | "warehouseId" | "delta">
): KardexMovement {
  return {
    productId: "product-1",
    productVariantId: null,
    kind: input.delta > 0 ? "COMPRA" : "VENTA",
    unitDelta: 0,
    document: null,
    unitCost: null,
    costSource: "SIN_COSTO",
    transferKey: null,
    ...input,
  };
}

function opening(
  input: Partial<KardexOpening> &
    Pick<
      KardexOpening,
      "id" | "date" | "lotId" | "warehouseId" | "quantity" | "unitCost"
    >
): KardexOpening {
  return {
    productId: "product-1",
    productVariantId: null,
    unitQuantity: null,
    costSource: "APERTURA",
    ...input,
  };
}

describe("buildKardex", () => {
  const openings = [
    opening({
      id: "opening-old",
      date: "2026-01-01T00:00:00.000Z",
      lotId: "lot-old",
      warehouseId: "warehouse-1",
      quantity: 10,
      unitCost: 100,
    }),
    opening({
      id: "opening-new",
      date: "2026-01-01T01:00:00.000Z",
      lotId: "lot-new",
      warehouseId: "warehouse-1",
      quantity: 10,
      unitCost: 200,
    }),
  ];

  it("LOTE values an exit from the actual outgoing lot", () => {
    const result = buildKardex({
      method: "LOTE",
      openings,
      movements: [
        movement({
          id: "sale-from-new-lot",
          date: "2026-01-02T12:00:00.000Z",
          lotId: "lot-new",
          warehouseId: "warehouse-1",
          delta: -5,
        }),
      ],
    });

    expect(result.rows.at(-1)).toMatchObject({
      unitCost: 200,
      valueOut: 1000,
      balanceQuantity: 15,
      balanceValue: 2000,
    });
  });

  it("PPP replays the same movements using a weighted average", () => {
    const result = buildKardex({
      method: "PPP",
      openings,
      movements: [
        movement({
          id: "sale-from-new-lot",
          date: "2026-01-02T12:00:00.000Z",
          lotId: "lot-new",
          warehouseId: "warehouse-1",
          delta: -5,
        }),
      ],
    });

    expect(result.rows.at(-1)).toMatchObject({
      unitCost: 150,
      valueOut: 750,
      balanceQuantity: 15,
      balanceValue: 2250,
    });
  });

  it("PEPS replays the same movements from the oldest cost layer", () => {
    const result = buildKardex({
      method: "PEPS",
      openings,
      movements: [
        movement({
          id: "sale-from-new-lot",
          date: "2026-01-02T12:00:00.000Z",
          lotId: "lot-new",
          warehouseId: "warehouse-1",
          delta: -5,
        }),
      ],
    });

    expect(result.rows.at(-1)).toMatchObject({
      unitCost: 100,
      valueOut: 500,
      balanceQuantity: 15,
      balanceValue: 2500,
    });
  });

  it("moves a lot's specific cost unchanged between deposits", () => {
    const result = buildKardex({
      method: "LOTE",
      openings: [openings[0]],
      movements: [
        movement({
          id: "transfer-out",
          date: "2026-01-02T12:00:00.000Z",
          lotId: "lot-old",
          warehouseId: "warehouse-1",
          delta: -4,
          kind: "TRANSFER",
          transferKey: "transfer-item-1",
        }),
        movement({
          id: "transfer-in",
          date: "2026-01-02T12:00:00.000Z",
          lotId: "lot-destination",
          warehouseId: "warehouse-2",
          delta: 4,
          kind: "TRANSFER",
          transferKey: "transfer-item-1",
        }),
      ],
    });

    const destination = result.rows.find((row) => row.id === "transfer-in");
    expect(destination).toMatchObject({
      unitCost: 100,
      valueIn: 400,
      warehouseBalanceQuantity: 4,
      warehouseBalanceValue: 400,
    });
    expect(result.final).toEqual({ quantity: 10, value: 1000, unitCost: 100 });
  });

  it("transfers PEPS cost layers without averaging them", () => {
    const transfer = (
      id: string,
      lotId: string,
      warehouseId: string,
      delta: number
    ) =>
      movement({
        id,
        lotId,
        warehouseId,
        delta,
        date: "2026-01-02T12:00:00Z",
        kind: "TRANSFERENCIA",
        transferKey: "transfer-line-1",
      });
    const result = buildKardex({
      method: "PEPS",
      openings: [openings[0]],
      movements: [
        movement({
          id: "second-receipt",
          lotId: "lot-old",
          warehouseId: "warehouse-1",
          delta: 10,
          unitCost: 200,
          costSource: "COMPRA",
          date: "2026-01-01T02:00:00Z",
        }),
        transfer("transfer-out", "lot-old", "warehouse-1", -15),
        transfer("transfer-in", "lot-in", "warehouse-2", 15),
        movement({
          id: "sale-destination",
          lotId: "lot-in",
          warehouseId: "warehouse-2",
          delta: -10,
          date: "2026-01-03T12:00:00Z",
        }),
      ],
    });
    expect(result.rows.find((row) => row.id === "transfer-in")?.valueIn).toBe(
      2000
    );
    expect(result.rows.at(-1)?.valueOut).toBe(1000);
    expect(result.final.value).toBe(2000);
  });

  it("surfaces unknown opening costs instead of silently treating zero as exact", () => {
    const result = buildKardex({
      method: "LOTE",
      openings: [
        opening({
          id: "missing-cost",
          date: "2026-01-01T00:00:00.000Z",
          lotId: "lot-missing",
          warehouseId: "warehouse-1",
          quantity: 3,
          unitCost: null,
          costSource: "SIN_COSTO",
        }),
      ],
      movements: [],
    });

    expect(result.issues).toEqual([
      expect.objectContaining({ type: "MISSING_COST", lotId: "lot-missing" }),
    ]);
    expect(result.rows[0].estimated).toBe(true);
    expect(result.final.value).toBeNull();
  });

  it("keeps the opening balance before a movement at the same instant", () => {
    const result = buildKardex({
      method: "LOTE",
      openings: [
        opening({
          id: "z-opening",
          date: "2026-01-01T12:00:00Z",
          lotId: "lot-1",
          warehouseId: "warehouse-1",
          quantity: 5,
          unitCost: 20,
        }),
      ],
      movements: [
        movement({
          id: "a-sale",
          date: "2026-01-01T12:00:00Z",
          lotId: "lot-1",
          warehouseId: "warehouse-1",
          delta: -2,
        }),
      ],
    });
    expect(result.rows.map((row) => row.id)).toEqual([
      "opening:z-opening",
      "a-sale",
    ]);
    expect(result.final).toEqual({ quantity: 3, value: 60, unitCost: 20 });
  });

  it("keeps separate PPP balances by warehouse", () => {
    const result = buildKardex({
      method: "PPP",
      openings: [
        openings[0],
        opening({ ...openings[1], warehouseId: "warehouse-2" }),
      ],
      movements: [
        movement({
          id: "warehouse-2-sale",
          date: "2026-01-02T12:00:00Z",
          lotId: "lot-new",
          warehouseId: "warehouse-2",
          delta: -2,
        }),
      ],
    });
    expect(result.rows.at(-1)).toMatchObject({
      valueOut: 400,
      warehouseBalanceQuantity: 8,
      warehouseBalanceValue: 1600,
      balanceQuantity: 18,
      balanceValue: 2600,
    });
  });

  it("preserves inventory value when the same physical lot receives more stock at a new cost", () => {
    const result = buildKardex({
      method: "LOTE",
      openings: [openings[0]],
      movements: [
        movement({
          id: "another-receipt",
          date: "2026-01-02T12:00:00Z",
          lotId: "lot-old",
          warehouseId: "warehouse-1",
          delta: 10,
          unitCost: 200,
          costSource: "COMPRA",
        }),
        movement({
          id: "sale-after-receipt",
          date: "2026-01-03T12:00:00Z",
          lotId: "lot-old",
          warehouseId: "warehouse-1",
          delta: -5,
        }),
      ],
    });
    expect(result.rows[1]).toMatchObject({ valueIn: 2000, balanceValue: 3000 });
    expect(result.rows[2]).toMatchObject({ unitCost: 150, valueOut: 750 });
    expect(result.final).toMatchObject({ quantity: 15, value: 2250 });
  });

  it("values kilos but keeps physical pieces as a separate quantity", () => {
    const result = buildKardex({
      method: "LOTE",
      openings: [
        opening({
          id: "opening-kg",
          date: "2026-01-01T12:00:00Z",
          lotId: "lot-kg",
          warehouseId: "warehouse-1",
          quantity: 50,
          unitQuantity: 10,
          unitCost: 100,
        }),
      ],
      movements: [
        movement({
          id: "sale-kg",
          date: "2026-01-02T12:00:00Z",
          lotId: "lot-kg",
          warehouseId: "warehouse-1",
          delta: -5,
          unitDelta: -1,
        }),
      ],
    });
    expect(result.rows.at(-1)).toMatchObject({
      valueOut: 500,
      balanceQuantity: 45,
      balanceUnitQuantity: 9,
    });
  });

  it("rejects mixed products rather than combining unrelated stock", () => {
    expect(() =>
      buildKardex({
        method: "LOTE",
        openings: [openings[0]],
        movements: [
          movement({
            id: "other",
            date: "2026-01-02T12:00:00Z",
            lotId: "lot-other",
            warehouseId: "warehouse-1",
            productId: "product-2",
            delta: -1,
          }),
        ],
      })
    ).toThrow("único producto");
  });
});
