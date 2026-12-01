import { describe, expect, it } from "vitest";
import type { FactRow } from "./aggregate";
import {
  buildDashboard,
  buyerAnalysis,
  buyerStatus,
  goalTarget,
  type KpiGoal,
  monthKeys,
  progress,
  workCalendar,
  zoneSummary,
} from "./dashboard";
import { dashboardToWhatsApp } from "./dashboard-text";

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

  it("resume por zona y arma el texto de WhatsApp", () => {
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
    const data = buildDashboard({
      rows,
      today: TODAY,
      goals,
      revenueTarget: null,
      sellerIds: ["v1"],
      supplier: null,
    });
    const text = dashboardToWhatsApp(data, { title: "Tu avance", link: null });
    expect(text).toContain("Unidades: *8* de 46");
    expect(text).toContain("día hábil 8 de 23");
    expect(text).toContain("*Campari*");
  });
});
