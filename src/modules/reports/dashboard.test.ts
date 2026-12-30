import { describe, expect, it } from "vitest";
import type { FactRow } from "./aggregate";
import {
  buildDashboard,
  buyerAnalysis,
  buyerStatus,
  goalTarget,
  type KpiGoal,
  monthKeys,
  monthlyBreakdown,
  progress,
  workCalendar,
  zoneSummary,
} from "./dashboard";

const TODAY = "2026-12-10"; // jueves

function line(
  fecha: string,
  cliente: string,
  unidades: number,
  extra: Partial<FactRow> = {}
): FactRow {
  return {
    fecha,
    cliente_id: cliente,
    cliente: `Cliente ${cliente}`,
    vendedor_id: "v1",
    vendedor: "Ana",
    producto: "Aperol 750",
    marca: "Aperol",
    categoria: "Aperitivos",
    proveedor: "Campari",
    unidades,
    importe: unidades * 1000,
    volumetrico: 0,
    ...extra,
  };
}

describe("calendario", () => {
  it("cuenta días hábiles del mes", () => {
    // Diciembre 2026: 23 días de lunes a viernes; al jueves 10 van 8.
    expect(workCalendar(TODAY)).toEqual({
      total: 23,
      worked: 8,
      remaining: 15,
    });
  });

  it("arma los últimos 4 meses", () => {
    expect(monthKeys("2027-02-05")).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
  });
});

describe("desglose mensual", () => {
  it("muestra categoría, producto y proveedor en los cuatro meses, aun sin ventas este mes", () => {
    const rows = [
      line("2026-09-02", "a", 10, { importe: 100 }),
      line("2026-10-02", "a", 4, { importe: 50 }),
      line("2026-10-03", "b", 2, { importe: 30 }),
      line("2026-11-02", "b", 3, { importe: 60, volumetrico: 1 }),
    ];
    const breakdown = monthlyBreakdown(rows, monthKeys(TODAY));
    for (const kind of ["categoria", "producto", "proveedor"] as const) {
      expect(breakdown[kind]).toHaveLength(1);
      expect(breakdown[kind][0]?.months).toEqual([
        { units: 10, kilos: 0, revenue: 100, outlets: 1 },
        { units: 6, kilos: 0, revenue: 80, outlets: 2 },
        { units: 0, kilos: 0, revenue: 60, outlets: 0 },
        { units: 0, kilos: 0, revenue: 0, outlets: 0 },
      ]);
    }
  });

  it("separa productos por ID sin perder nombres repetidos", () => {
    const breakdown = monthlyBreakdown(
      [
        line("2026-12-02", "a", 2, { producto_id: "p1", producto: "Botella" }),
        line("2026-12-03", "b", 3, { producto_id: "p2", producto: "Botella" }),
      ],
      monthKeys(TODAY)
    );
    expect(breakdown.producto.map((row) => row.key)).toEqual(["p2", "p1"]);
  });
});

describe("avance", () => {
  it("calcula %, tendencia y ritmo diario", () => {
    const p = progress(800, 2300, { total: 23, worked: 8, remaining: 15 });
    expect(p.pct).toBeCloseTo(34.78, 1);
    expect(p.trend).toBe(2300);
    expect(p.dailyPace).toBe(100);
  });

  it("sin objetivo no inventa porcentajes", () => {
    const p = progress(10, null, { total: 20, worked: 5, remaining: 15 });
    expect(p.pct).toBeNull();
    expect(p.dailyPace).toBeNull();
  });

  it("suma los objetivos de los vendedores o usa el del equipo", () => {
    const goals: KpiGoal[] = [
      { sellerId: "v1", kind: "unidades", supplier: "", ref: "", target: 100 },
      { sellerId: "v2", kind: "unidades", supplier: "", ref: "", target: 50 },
      {
        sellerId: null,
        kind: "puntos_venta",
        supplier: "",
        ref: "",
        target: 9,
      },
    ];
    const units = (g: KpiGoal) => g.kind === "unidades";
    expect(goalTarget(goals, null, units)).toBe(150);
    expect(goalTarget(goals, ["v2"], units)).toBe(50);
    expect(goalTarget(goals, null, (g) => g.kind === "puntos_venta")).toBe(9);
    expect(goalTarget(goals, ["v1"], (g) => g.kind === "puntos_venta")).toBe(
      null
    );
  });
});

describe("comprador / no comprador", () => {
  it("clasifica como en la grabación", () => {
    expect(buyerStatus([5, 3, 0, 0])).toBe("dejo_de_comprar");
    expect(buyerStatus([0, 0, 4, 0])).toBe("no_compro_mes");
    expect(buyerStatus([0, 0, 10, 4])).toBe("en_baja");
    expect(buyerStatus([0, 0, 0, 4])).toBe("nuevo");
    expect(buyerStatus([6, 0, 0, 4])).toBe("nuevo");
    expect(buyerStatus([0, 0, 4, 6])).toBe("en_alza");
    expect(buyerStatus([0, 0, 0, 0])).toBeNull();
  });

  it("cuenta estados, tops y lo último que compró", () => {
    const rows = [
      line("2026-09-03", "a", 5),
      line("2026-11-05", "b", 4, { producto: "Campari 1L" }),
      line("2026-11-05", "c", 10),
      line("2026-12-02", "c", 2),
      line("2026-12-02", "d", 8),
      line("2026-11-02", "e", 1),
      line("2026-12-03", "e", 7),
      line("2026-11-02", "z", 9, { volumetrico: 1 }),
    ];
    const result = buyerAnalysis(rows, TODAY);
    expect(result.counts).toEqual({
      dejo_de_comprar: 1,
      no_compro_mes: 1,
      en_baja: 1,
      nuevo: 1,
      en_alza: 1,
    });
    expect(result.volumetric).toBe(1);
    expect(result.topUp.map((c) => c.id)).toEqual(["d", "e"]);
    expect(result.topDown.map((c) => c.id)).toEqual(["c", "b"]);
    const b = result.customers.find((c) => c.id === "b");
    expect(b?.lastBuys[0]).toEqual({
      product: "Campari 1L",
      month: "2026-11",
      units: 4,
    });
  });

  it("resume todas las ventas de un volumétrico sin duplicar un pedido con varias líneas", () => {
    const result = buyerAnalysis(
      [
        line("2026-12-01", "v", 3, {
          venta_id: "s1",
          importe: 120,
          volumetrico: 1,
        }),
        line("2026-12-01", "v", 2, {
          venta_id: "s1",
          importe: 80,
          volumetrico: 1,
        }),
        line("2026-12-09", "v", 4, {
          venta_id: "s2",
          importe: 200,
          volumetrico: 1,
        }),
      ],
      TODAY
    );
    const customer = result.customers[0];
    expect(customer?.sales).toBe(2);
    expect(customer?.unitsSold).toBe(9);
    expect(customer?.revenue).toBe(400);
    expect(customer?.lastSale).toBe("2026-12-09");
    expect(customer?.salesDetail).toEqual([
      { id: "s2", date: "2026-12-09", units: 4, amount: 200 },
      { id: "s1", date: "2026-12-01", units: 5, amount: 200 },
    ]);
  });
});

describe("tablero", () => {
  const goals: KpiGoal[] = [
    { sellerId: "v1", kind: "unidades", supplier: "", ref: "", target: 46 },
    { sellerId: "v1", kind: "puntos_venta", supplier: "", ref: "", target: 4 },
    {
      sellerId: "v1",
      kind: "categoria",
      supplier: "",
      ref: "aperitivos",
      target: 23,
    },
    {
      sellerId: "v1",
      kind: "proveedor_clientes",
      supplier: "Campari",
      ref: "",
      target: 4,
    },
    {
      sellerId: "v1",
      kind: "marca_unidades",
      supplier: "Campari",
      ref: "aperol",
      target: 10,
    },
  ];
  const rows = [
    line("2026-12-01", "a", 6),
    line("2026-12-02", "b", 2, { marca: "", producto: "Campari 1L" }),
    line("2026-12-03", "v", 50, { volumetrico: 1 }),
    line("2026-11-15", "a", 20),
  ];

  it("excluye a los volumétricos de unidades y puntos de venta", () => {
    const data = buildDashboard({
      rows,
      today: TODAY,
      goals,
      revenueTarget: 100_000,
      sellerIds: ["v1"],
      supplier: null,
    });
    expect(data.units.actual).toBe(8);
    expect(data.units.target).toBe(46);
    expect(data.outlets.actual).toBe(2);
    expect(data.revenue.actual).toBe(58_000);
    expect(data.evolution.map((m) => m.units)).toEqual([0, 0, 20, 8]);
    expect(data.categories[0]?.goal?.target).toBe(23);
    expect(data.suppliers[0]?.customers.actual).toBe(2);
    expect(data.suppliers[0]?.brands[0]?.units.actual).toBe(6);
  });

  it("filtra todos los indicadores y desgloses por proveedor sin comparar metas generales", () => {
    const mixedRows = [
      line("2026-09-02", "a", 2, { producto_id: "p1" }),
      line("2026-10-02", "b", 4, { producto_id: "p1" }),
      line("2026-10-03", "c", 200, {
        producto_id: "p2",
        producto: "Leche",
        categoria: "Lácteos",
        proveedor: "Roberto LV",
      }),
      line("2026-11-02", "d", 3, {
        producto_id: "p3",
        proveedor: "Roberto LV",
      }),
      line("2026-12-02", "e", 5, { producto_id: "p1", kilos_kg: 2, cajas: 1 }),
      line("2026-12-03", "v", 20, {
        producto_id: "p4",
        proveedor: "Roberto LV",
        volumetrico: 1,
      }),
    ];
    const options = {
      rows: mixedRows,
      today: TODAY,
      goals,
      revenueTarget: 100_000,
      sellerIds: ["v1"],
    };
    const all = buildDashboard({ ...options, supplier: null });
    const filtered = buildDashboard({ ...options, supplier: "  campari  " });

    expect(all.units.actual).toBe(5);
    expect(all.breakdown.proveedor).toHaveLength(2);
    expect(filtered.units.actual).toBe(5);
    expect(filtered.units.target).toBeNull();
    expect(filtered.kilos.actual).toBe(2);
    expect(filtered.boxes.actual).toBe(1);
    expect(filtered.outlets.actual).toBe(1);
    expect(filtered.revenue.actual).toBe(5000);
    expect(filtered.revenue.target).toBeNull();
    expect(filtered.evolution.map((point) => point.units)).toEqual([
      2, 4, 0, 5,
    ]);
    expect(filtered.breakdown.categoria.map((row) => row.name)).toEqual([
      "Aperitivos",
    ]);
    expect(filtered.breakdown.producto.map((row) => row.key)).toEqual(["p1"]);
    expect(filtered.breakdown.proveedor.map((row) => row.name)).toEqual([
      "Campari",
    ]);
    expect(filtered.categories[0]?.goal).toBeNull();
    expect(filtered.suppliers.map((supplier) => supplier.name)).toEqual([
      "Campari",
    ]);
    expect(filtered.suppliers[0]?.customers.target).toBe(4);
    expect(filtered.buyers.customers.map((customer) => customer.id)).toEqual([
      "a",
      "b",
      "e",
    ]);
    expect(all.units.target).toBe(46);
    expect(all.revenue.target).toBe(100_000);
  });

  it("excluye unidades y puntos de venta volumétricos del proveedor, pero mantiene su facturación", () => {
    const data = buildDashboard({
      rows: [
        line("2026-12-02", "v", 20, {
          proveedor: "Roberto LV",
          volumetrico: 1,
          importe: 4000,
        }),
        line("2026-12-03", "a", 2, {
          proveedor: "Roberto LV",
          importe: 200,
        }),
        line("2026-12-04", "b", 10),
      ],
      today: TODAY,
      goals,
      revenueTarget: 100_000,
      sellerIds: ["v1"],
      supplier: "Roberto LV",
    });
    expect(data.units.actual).toBe(2);
    expect(data.outlets.actual).toBe(1);
    expect(data.revenue.actual).toBe(4200);
    expect(data.breakdown.proveedor[0]?.months.at(-1)).toMatchObject({
      units: 2,
      outlets: 1,
      revenue: 4200,
    });
  });

  it("suma kilos y cajas del mes sin modificar las unidades, y respeta objetivos", () => {
    const data = buildDashboard({
      rows: [
        line("2026-12-01", "a", 0, { kilos_kg: 12.75, cajas: 0 }),
        line("2026-12-02", "a", 12, { kilos_kg: 0, cajas: 2 }),
        line("2026-12-03", "v", 6, {
          kilos_kg: 100,
          cajas: 1,
          volumetrico: 1,
        }),
        line("2026-11-15", "a", 0, { kilos_kg: 9, cajas: 4 }),
      ],
      today: TODAY,
      goals: [
        { sellerId: "v1", kind: "kilos", supplier: "", ref: "", target: 25.5 },
        { sellerId: "v1", kind: "cajas", supplier: "", ref: "", target: 4 },
      ],
      revenueTarget: null,
      sellerIds: ["v1"],
      supplier: null,
    });
    expect(data.units.actual).toBe(12);
    expect(data.kilos.actual).toBe(12.75);
    expect(data.kilos.target).toBe(25.5);
    expect(data.kilos.pct).toBe(50);
    expect(data.boxes.actual).toBe(2);
    expect(data.boxes.target).toBe(4);
    expect(data.boxes.pct).toBe(50);
  });

  it("resume el avance por zona", () => {
    const zones = zoneSummary(rows, {
      today: TODAY,
      goals,
      revenueTargets: new Map([["v1", 1000]]),
      sellers: [{ id: "v1", name: "Ana" }],
    });
    expect(zones[0]?.units.actual).toBe(8);
    expect(zones[0]?.suppliers[0]).toEqual({
      name: "Campari",
      customers: 2,
      units: 8,
    });
  });

  it("acota el resumen por zona al proveedor sin usar objetivos globales", () => {
    const zones = zoneSummary(
      [
        line("2026-12-01", "a", 6),
        line("2026-12-02", "b", 3, { proveedor: "Roberto LV" }),
      ],
      {
        today: TODAY,
        goals,
        revenueTargets: new Map([["v1", 10_000]]),
        sellers: [{ id: "v1", name: "Ana" }],
        supplier: "Campari",
      }
    );
    expect(zones[0]?.units.actual).toBe(6);
    expect(zones[0]?.units.target).toBeNull();
    expect(zones[0]?.outlets.actual).toBe(1);
    expect(zones[0]?.revenue.actual).toBe(6000);
    expect(zones[0]?.revenue.target).toBeNull();
    expect(zones[0]?.suppliers).toEqual([
      { name: "Campari", customers: 1, units: 6 },
    ]);
  });
});
