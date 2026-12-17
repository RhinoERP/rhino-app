import { describe, expect, it } from "vitest";
import {
  alerts,
  argentinaSlot,
  cashView,
  groupTickets,
  kpis,
  lastYearRange,
  type PosPeriodData,
  type PosProduct,
  paymentsView,
  previousRange,
  productsView,
  timeView,
} from "./pos-reports";

const products = new Map<string, PosProduct>([
  [
    "queso",
    {
      id: "queso",
      name: "Queso",
      category: "QUESOS",
      supplier: "A",
      cost: 800,
      priceSince: "2026-12-01",
    },
  ],
  [
    "salame",
    {
      id: "salame",
      name: "Salame",
      category: "FIAMBRES",
      supplier: "B",
      cost: 1200,
      priceSince: "2026-09-01",
    },
  ],
  [
    "pan",
    {
      id: "pan",
      name: "Pan",
      category: "ALMACEN",
      supplier: "C",
      cost: null,
      priceSince: null,
    },
  ],
]);

// 9/12/2026 es miércoles. 19:00Z = 16 h en Argentina.
const data: PosPeriodData = {
  tickets: [
    {
      id: "t1",
      date: "2026-12-09T19:10:00Z",
      total: 2420,
      net: 2000,
      discount: 0,
      voided: false,
      cashier: "Ana",
      register: "Caja 1",
    },
    {
      id: "t2",
      date: "2026-12-09T19:40:00Z",
      total: 1210,
      net: 1000,
      discount: 100,
      voided: false,
      cashier: "Beto",
      register: "Caja 1",
    },
    {
      id: "t3",
      date: "2026-12-09T13:00:00Z",
      total: 500,
      net: 413,
      discount: 0,
      voided: true,
      cashier: "Ana",
      register: "Caja 1",
    },
  ],
  lines: [
    { saleId: "t1", productId: "queso", quantity: 2, net: 2000 },
    { saleId: "t2", productId: "salame", quantity: 1, net: 1000 },
    { saleId: "t2", productId: "pan", quantity: 0, net: 0 },
    { saleId: "t3", productId: "queso", quantity: 1, net: 413 },
  ],
  payments: [
    { saleId: "t1", method: "Efectivo", amount: 2420 },
    { saleId: "t2", method: "QR", amount: 1210 },
  ],
};

describe("tarjetas", () => {
  it("suma sin anulados y calcula margen con el costo actual", () => {
    const k = kpis(data, products);
    expect(k.total).toBe(3630);
    expect(k.tickets).toBe(2);
    expect(k.avgTicket).toBe(1815);
    expect(k.units).toBe(3);
    expect(k.voidedCount).toBe(1);
    expect(k.voidedAmount).toBe(500);
    // Costo 2×800 + 1200 = 2800 sobre 3000 de neto con costo.
    expect(k.marginAmount).toBe(200);
    expect(k.marginPct).toBeCloseTo(6.67, 1);
    expect(k.collected).toBe(3630);
  });
});

describe("cuándo se vende", () => {
  it("ubica los tickets en hora argentina", () => {
    expect(argentinaSlot("2026-12-09T19:10:00Z")).toEqual({
      weekday: 2,
      hour: 16,
      day: "2026-12-09",
    });
    const t = timeView(data.tickets);
    expect(t.peakHour).toBe(16);
    expect(t.heat[2][16].tickets).toBe(2);
    expect(t.bestWeekday).toBe(2);
    expect(t.bestWindow?.share).toBe(100);
  });
});

describe("productos, pagos y caja", () => {
  it("arma 80/20, familias, medios y cajeros", () => {
    const p = productsView(data, products);
    expect(p.products[0]?.name).toBe("Queso");
    expect(p.products.find((r) => r.id === "salame")?.marginPct).toBeCloseTo(
      -20
    );
    expect(p.pareto).toEqual({ count: 2, of: 3 });
    expect(paymentsView(data).map((r) => r.name)).toEqual(["Efectivo", "QR"]);
    expect(groupTickets(data.tickets, "cashier")[0]).toMatchObject({
      name: "Ana",
      count: 1,
    });
    const cash = cashView([
      {
        id: "s1",
        register: "Caja 1",
        cashier: "Ana",
        openedAt: "2026-12-09T12:00:00Z",
        closedAt: "2026-12-09T23:00:00Z",
        expected: 1000,
        real: 900,
        difference: -100,
      },
      {
        id: "s2",
        register: "Caja 1",
        cashier: "Beto",
        openedAt: "2026-12-08T12:00:00Z",
        closedAt: null,
        expected: null,
        real: null,
        difference: null,
      },
    ]);
    expect(cash.shortage).toBe(100);
    expect(cash.open).toBe(1);
    expect(cash.byCashier[0]).toMatchObject({ cashier: "Ana", shortage: 100 });
  });
});

describe("alertas", () => {
  it("avisa bajo costo, faltantes, caída y precios viejos", () => {
    const current = kpis(data, products);
    const view = productsView(data, products);
    const list = alerts({
      current,
      previous: { ...current, total: 10_000, tickets: 9 },
      productsView: view,
      products,
      cash: cashView([
        {
          id: "s1",
          register: "Caja 1",
          cashier: "Ana",
          openedAt: "2026-12-09T12:00:00Z",
          closedAt: "2026-12-09T23:00:00Z",
          expected: 1000,
          real: 900,
          difference: -100,
        },
      ]),
      previousProducts: null,
      today: "2026-12-09",
    });
    expect(list.map((a) => a.id)).toEqual([
      "bajo-costo",
      "faltantes",
      "caida",
      "precios-viejos",
    ]);
  });
});

describe("rangos", () => {
  it("período anterior y año anterior", () => {
    expect(previousRange({ from: "2026-12-01", to: "2026-12-09" })).toEqual({
      from: "2026-11-22",
      to: "2026-11-30",
    });
    expect(lastYearRange({ from: "2026-12-01", to: "2026-12-09" })).toEqual({
      from: "2025-12-01",
      to: "2025-12-09",
    });
  });
});
