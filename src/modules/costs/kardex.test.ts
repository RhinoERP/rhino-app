import { describe, expect, it } from "vitest";
import {
  costAlerts,
  costSales,
  DEFAULT_COST_SETTINGS,
  marginBy,
  netPurchaseCost,
  purchaseUnitCost,
  replacementCost,
  shrinkageMotive,
  shrinkageView,
} from "./costs";
import {
  balanceAt,
  buildKardex,
  costLookup,
  type KardexMovement,
  movementKind,
} from "./kardex";

let seq = 0;
const mov = (
  date: string,
  delta: number,
  unitCost: number | null = null,
  extra: Partial<KardexMovement> = {}
): KardexMovement => {
  seq += 1;
  return {
    id: `m${String(seq).padStart(3, "0")}`,
    date: `${date}T12:00:00Z`,
    productId: "p1",
    warehouseId: "w1",
    delta,
    kind: delta > 0 ? "compra" : "venta",
    document: null,
    unitCost,
    transferId: null,
    ...extra,
  };
};

const base = { openingQty: 0, openingCost: null, fallbackCost: null };

describe("Kardex promedio ponderado", () => {
  it("recalcula el promedio con cada compra y vende a ese promedio", () => {
    const k = buildKardex(
      [
        mov("2026-01-01", 10, 100),
        mov("2026-01-02", 10, 200),
        mov("2026-01-03", -5),
      ],
      { ...base, method: "PPP" }
    );
    expect(k.rows[1].avgCost).toBe(150);
    expect(k.rows[2].unitCost).toBe(150);
    expect(k.rows[2].valueOut).toBe(750);
    expect(k.final).toEqual({ qty: 15, value: 2250, unitCost: 150 });
  });

  it("valúa el saldo inicial y las devoluciones al costo del stock", () => {
    const k = buildKardex(
      [
        mov("2026-01-02", -4),
        mov("2026-01-03", 1, null, { kind: "devolucion" }),
        mov("2026-01-04", 10, 130),
      ],
      { method: "PPP", openingQty: 10, openingCost: 100, fallbackCost: 90 }
    );
    expect(k.rows[0].kind).toBe("stock_inicial");
    expect(k.rows[2].unitCost).toBe(100);
    expect(k.rows[2].estimated).toBe(true);
    // 7 a 100 + 10 a 130 = 2.000
    expect(k.final.value).toBe(2000);
  });

  it("con stock negativo valúa al último costo y avisa", () => {
    const k = buildKardex([mov("2026-01-01", 2, 50), mov("2026-01-02", -5)], {
      ...base,
      method: "PPP",
    });
    expect(k.rows[1].valueOut).toBe(250);
    expect(k.issues.some((i) => i.kind === "stock_negativo")).toBe(true);
    const back = buildKardex(
      [
        mov("2026-01-01", 2, 50),
        mov("2026-01-02", -5),
        mov("2026-01-03", 10, 80),
      ],
      { ...base, method: "PPP" }
    );
    expect(back.final).toEqual({ qty: 7, value: 560, unitCost: 80 });
  });
});

describe("Kardex PEPS", () => {
  it("las salidas toman primero el costo más viejo", () => {
    const k = buildKardex(
      [
        mov("2026-01-01", 10, 100),
        mov("2026-01-02", 10, 200),
        mov("2026-01-03", -15),
      ],
      { ...base, method: "PEPS" }
    );
    // 10 a 100 + 5 a 200
    expect(k.rows[2].valueOut).toBe(2000);
    expect(k.final).toEqual({ qty: 5, value: 1000, unitCost: 200 });
  });

  it("una transferencia entra al otro depósito con el costo con que salió", () => {
    const k = buildKardex(
      [
        mov("2026-01-01", 5, 100),
        mov("2026-01-02", 5, 300),
        mov("2026-01-03", -5, null, {
          kind: "transferencia",
          transferId: "t1",
        }),
        mov("2026-01-03", 5, null, {
          kind: "transferencia",
          transferId: "t1",
          warehouseId: "w2",
        }),
      ],
      { ...base, method: "PEPS" }
    );
    expect(k.rows[3].unitCost).toBe(100);
    expect(k.final.value).toBe(2000);
  });
});

describe("consultas sobre el Kardex", () => {
  const k = buildKardex(
    [
      mov("2026-02-01", 10, 100),
      mov("2026-02-05", -2),
      mov("2026-02-10", 10, 160),
    ],
    { ...base, method: "PPP" }
  );

  it("saldo a una fecha", () => {
    expect(balanceAt(k, "2026-02-06")).toEqual({
      qty: 8,
      value: 800,
      unitCost: 100,
    });
    expect(balanceAt(k, "2026-01-01").qty).toBe(0);
  });

  it("costo de venta de un día: salidas del día o costo del stock", () => {
    const at = costLookup(k);
    expect(at("2026-02-05")).toBe(100);
    expect(at("2026-02-12")).toBeCloseTo((800 + 1600) / 18);
  });
});

describe("costo de compra", () => {
  it("aplica descuentos, gastos repartidos, impuestos y cotización", () => {
    const net = netPurchaseCost({
      unitCost: 1000,
      itemDiscountPct: 10,
      globalDiscountPct: 5,
    });
    expect(net).toBeCloseTo(855);
    expect(
      purchaseUnitCost({
        net: 100,
        currency: "ARS",
        exchangeRate: null,
        extraRatio: 0.05,
        taxPerUnit: 3,
      })
    ).toBeCloseTo(108);
    expect(
      purchaseUnitCost({
        net: 2,
        currency: "USD",
        exchangeRate: 1000,
        extraRatio: 0,
        taxPerUnit: 0,
      })
    ).toBe(2000);
    expect(
      purchaseUnitCost({
        net: 2,
        currency: "USD",
        exchangeRate: null,
        extraRatio: 0,
        taxPerUnit: 0,
      })
    ).toBeNull();
  });
});

describe("costo de lo vendido, margen y alertas", () => {
  const k = buildKardex([mov("2026-03-01", 10, 100)], {
    ...base,
    method: "PPP",
  });
  const lines = costSales(
    [
      {
        date: "2026-03-02",
        productId: "p1",
        product: "Queso",
        category: "Lácteos",
        customer: "A",
        seller: "Juan",
        channel: "Distribución",
        qty: 2,
        amount: 300,
      },
      {
        date: "2026-03-02",
        productId: "p1",
        product: "Queso",
        category: "Lácteos",
        customer: "B",
        seller: "Ana",
        channel: "Distribución",
        qty: 2,
        amount: 150,
      },
      {
        date: "2026-03-02",
        productId: "p9",
        product: "Sin costo",
        category: "Otros",
        customer: "B",
        seller: "Ana",
        channel: "Mostrador",
        qty: 1,
        amount: 50,
      },
    ],
    new Map([["p1", costLookup(k)]])
  );

  it("calcula margen y separa lo que no tiene costo", () => {
    const bySeller = marginBy(lines, "seller");
    const ana = bySeller.find((r) => r.key === "Ana");
    expect(ana?.margin).toBe(-50);
    expect(ana?.uncostedAmount).toBe(50);
    expect(marginBy(lines, "product")[0].marginPct).toBeCloseTo(50 / 450);
  });

  it("avisa ventas bajo costo y saltos de costo", () => {
    const alerts = costAlerts({
      lines,
      settings: DEFAULT_COST_SETTINGS,
      purchasesWithoutRate: 1,
      states: [
        {
          productId: "p1",
          product: "Queso",
          qty: 6,
          unitCost: 130,
          listCost: 100,
          listCurrency: "ARS",
          replacement: null,
          kardex: k,
          purchases: [
            { date: "2026-02-01", cost: 100 },
            { date: "2026-03-01", cost: 130 },
          ],
        },
      ],
    });
    const ids = alerts.map((a) => a.id);
    expect(ids).toEqual([
      "bajo-costo",
      "costo-desactualizado",
      "salto-costo",
      "sin-cotizacion",
    ]);
    expect(alerts[0].title).toContain("1 producto vendido");
  });
});

describe("tipo de movimiento", () => {
  it("lee el origen guardado por la app", () => {
    const k = (
      type: string,
      source: string | null,
      reason: string | null,
      hasReceipt = false
    ) => movementKind({ type, source, reason, transferId: null, hasReceipt });
    expect(k("INBOUND", "PURCHASE", "Recepción de compra x", true)).toBe(
      "compra"
    );
    expect(k("POS_SALE", "SYSTEM", null)).toBe("venta_mostrador");
    expect(k("OUTBOUND", "SYSTEM", "Venta 12 - ACME")).toBe("venta");
    expect(k("INBOUND", "SYSTEM", "Reingreso Venta 12")).toBe("reingreso");
    expect(k("INBOUND", "SYSTEM", "Devolución (abc)")).toBe("devolucion");
    expect(k("INBOUND", "MANUAL", "Stock inicial del lote")).toBe(
      "stock_inicial"
    );
    expect(k("ADJUSTMENT", "MANUAL", "Rotura")).toBe("ajuste");
  });
});

describe("merma y ajustes", () => {
  it("agrupa motivos escritos a mano", () => {
    expect(shrinkageMotive("Queso vencido")).toBe("Vencido");
    expect(shrinkageMotive("se rompió la horma")).toBe("Rotura o daño");
    expect(shrinkageMotive("Diferencia de inventario")).toBe(
      "Diferencia de inventario"
    );
    expect(shrinkageMotive("degustación en local")).toBe(
      "Degustación o muestra"
    );
    expect(shrinkageMotive("")).toBe("Sin motivo");
    expect(shrinkageMotive("xyz")).toBe("Otros");
  });

  it("suma pérdida, sobrantes y neto", () => {
    const row = (motive: string, value: number) => ({
      id: motive + value,
      date: "2026-12-01T10:00:00Z",
      productId: "p1",
      product: "Queso",
      category: "Lácteos",
      warehouse: "Central",
      motive,
      detail: null,
      qty: value / 100,
      value,
    });
    const v = shrinkageView([
      row("Vencido", -500),
      row("Vencido", -300),
      row("Otros", 200),
    ]);
    expect(v.totals).toEqual({ loss: 800, gain: 200, net: -600, count: 3 });
    expect(v.byMotive[0]).toEqual({
      key: "Vencido",
      loss: 800,
      gain: 0,
      count: 2,
    });
  });
});

describe("costo de reposición", () => {
  const buy = { date: "2026-12-02", cost: 100 };
  it("toma lo más nuevo entre lista del proveedor y última compra", () => {
    expect(
      replacementCost({
        listCost: 120,
        listDate: "2026-12-10",
        listWrittenByKardex: false,
        lastPurchase: buy,
      })
    ).toBe(120);
    expect(
      replacementCost({
        listCost: 120,
        listDate: "2026-11-01",
        listWrittenByKardex: false,
        lastPurchase: buy,
      })
    ).toBe(100);
  });
  it("si la lista la escribió el Kardex usa la última compra", () => {
    expect(
      replacementCost({
        listCost: 105,
        listDate: "2026-12-10",
        listWrittenByKardex: true,
        lastPurchase: buy,
      })
    ).toBe(100);
    expect(
      replacementCost({
        listCost: null,
        listDate: null,
        listWrittenByKardex: false,
        lastPurchase: null,
      })
    ).toBeNull();
  });
});
