import { describe, expect, it, vi } from "vitest";
import { datasetById, defaultSpec } from "./catalog";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin-client", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const result =
        table === "seller_progress_goals"
          ? [
              {
                period_month: "2026-01-01",
                metric_targets: {
                  sellingSites: 0,
                  billing: 500_000,
                  units: 10,
                  kilos: 0,
                  brandGoals: { Sol: { billing: 120_000, units: 3, kilos: 2 } },
                  supplierGoals: {
                    "supplier-1": { billing: 200_000, units: 5, kilos: 2 },
                  },
                },
              },
              {
                period_month: "2026-02-01",
                metric_targets: {
                  sellingSites: 0,
                  billing: 200_000,
                  units: 5,
                  kilos: 0,
                },
              },
              {
                period_month: "2026-03-01",
                metric_targets: {
                  sellingSites: 0,
                  billing: 300_000,
                  units: 8,
                  kilos: 0,
                },
              },
            ]
          : [{ id: "supplier-1", name: "Proveedor A" }];
      const query = {
        select: () => query,
        eq: () => query,
        gte: () => query,
        lte: () => query,
        order: () => query,
        range: async () => ({ data: result, error: null }),
      };
      return query;
    },
  }),
}));

import {
  addSellerGoalMeasures,
  validateSellerGoalSpec,
} from "./seller-goal-measures";

const ventas = datasetById("ventas");
if (!ventas) {
  throw new Error("Falta el catálogo de ventas");
}

describe("metas del vendedor en reportes", () => {
  it("suma una meta completa por mes, incluso un mes sin ventas", async () => {
    const spec = {
      ...defaultSpec(ventas),
      groupBy: "fecha",
      grain: "mes" as const,
      measures: ["meta_facturacion", "cumplimiento_facturacion"],
    };
    validateSellerGoalSpec(spec, true);
    const result = await addSellerGoalMeasures({
      result: {
        rows: [
          {
            key: "2026-01",
            label: "ene 2026",
            values: { facturacion: 250_000 },
          },
          {
            key: "2026-03",
            label: "mar 2026",
            values: { facturacion: 300_000 },
          },
        ],
        totals: { facturacion: 550_000 },
        series: [],
        groupCount: 2,
      },
      spec,
      range: { from: "2026-01-20", to: "2026-03-05" },
      organizationId: "org",
      userId: "seller",
    });
    expect(result.rows.map((row) => row.values.meta_facturacion)).toEqual([
      500_000, 200_000, 300_000,
    ]);
    expect(
      result.rows.map((row) => row.values.cumplimiento_facturacion)
    ).toEqual([50, 0, 100]);
    expect(result.totals).toMatchObject({
      meta_facturacion: 1_000_000,
    });
    expect(result.totals.cumplimiento_facturacion).toBeCloseTo(55);
  });

  it("no permite mezclar una meta personal con agrupaciones o acceso incompatibles", () => {
    const spec = {
      ...defaultSpec(ventas),
      groupBy: "cliente",
      measures: ["meta_facturacion"],
    };
    expect(() => validateSellerGoalSpec(spec, true)).toThrow("agrupá");
    expect(() =>
      validateSellerGoalSpec({ ...spec, groupBy: "fecha", grain: "mes" }, false)
    ).toThrow("vendedor");
  });

  it("atribuye una meta de proveedor sin confundirla con sus marcas", async () => {
    const products = datasetById("ventas_productos");
    if (!products) {
      throw new Error("Falta el catálogo de productos");
    }
    const spec = {
      ...defaultSpec(products),
      groupBy: "proveedor",
      measures: ["meta_unidades", "cumplimiento_unidades", "meta_facturacion"],
    };
    const result = await addSellerGoalMeasures({
      result: {
        rows: [
          {
            key: "Proveedor A",
            label: "Proveedor A",
            values: { __goal_units_actual: 4, importe: 100_000 },
          },
        ],
        totals: { __goal_units_actual: 4, importe: 100_000 },
        series: [],
        groupCount: 1,
      },
      spec,
      range: { from: "2026-01-01", to: "2026-01-31" },
      organizationId: "org",
      userId: "seller",
    });
    expect(result.rows[0].values).toMatchObject({
      meta_unidades: 5,
      cumplimiento_unidades: 80,
      meta_facturacion: 200_000,
    });
    expect(result.totals.meta_unidades).toBe(10);
  });
});
