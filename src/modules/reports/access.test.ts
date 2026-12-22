import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  client: vi.fn(),
  admin: vi.fn(),
  organization: vi.fn(),
  readerFactory: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }));
vi.mock("@/lib/supabase/admin-client", () => ({
  createAdminClient: mocks.admin,
}));
vi.mock("@/modules/organizations/service/organizations.service", () => ({
  getOrganizationBySlug: mocks.organization,
}));
vi.mock("./loaders", () => ({
  createDatasetReader: mocks.readerFactory,
  MAX_ROWS: 60_000,
}));

import {
  availableDatasets,
  checkedSpec,
  resolveReportAccess,
  runReport,
} from "./run-report";

function setup(
  permissions: string[],
  enabled: boolean,
  active = true,
  roleKey = permissions.includes("organization.admin") ? "admin" : "vendedor"
) {
  mocks.organization.mockResolvedValue({ id: "org-1" });
  mocks.client.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: { id: "seller-1" } } }) },
    rpc: async () => ({ data: permissions, error: null }),
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({
              is: () => ({
                maybeSingle: async () => ({
                  data: active
                    ? { user_id: "seller-1", role_id: "role-1" }
                    : null,
                  error: null,
                }),
              }),
            }),
          }),
        }),
      }),
    }),
  });
  mocks.admin.mockReturnValue({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: table === "roles" ? { key: roleKey } : null,
              error: null,
            }),
          }),
          maybeSingle: async () => ({
            data:
              table === "organization_settings"
                ? { settings: { seller_reports_enabled: enabled } }
                : null,
            error: null,
          }),
        }),
      }),
    }),
  });
}

describe("acceso configurable a reportes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.readerFactory.mockReturnValue(async () => ({
      rows: [
        {
          fecha: "2026-12-01",
          cliente_id: "cliente-1",
          cliente: "Cliente propio",
          total: 100,
        },
      ],
      notes: [],
      truncated: false,
    }));
  });

  it("mantiene el acceso del administrador y deniega vendedores por defecto", async () => {
    setup(["sales.read"], false);
    await expect(resolveReportAccess("demo")).rejects.toThrow("permiso");

    setup(["organization.admin"], false);
    const admin = await resolveReportAccess("demo");
    expect(admin.isManager).toBe(true);
    expect(availableDatasets(admin).length).toBeGreaterThan(0);
  });

  it("habilita solo fuentes permitidas sin dar acceso a datos ajenos", async () => {
    setup(["sales.read"], true);
    const seller = await resolveReportAccess("demo");
    expect(seller.isManager).toBe(false);
    expect(availableDatasets(seller).map((dataset) => dataset.id)).toContain(
      "ventas"
    );
    expect(
      availableDatasets(seller).map((dataset) => dataset.id)
    ).not.toContain("compras");
  });

  it("ofrece metas sólo al vendedor y agrupa por mes sin repetir la meta por día", async () => {
    setup(["sales.read"], true);
    const seller = await resolveReportAccess("demo");
    expect(
      availableDatasets(seller)
        .find((dataset) => dataset.id === "ventas")
        ?.measures.some((measure) => measure.key === "meta_facturacion")
    ).toBe(true);
    const { spec } = checkedSpec(seller, {
      dataset: "ventas",
      measures: ["facturacion", "meta_facturacion", "cumplimiento_facturacion"],
      groupBy: "fecha",
      grain: "dia",
    });
    expect(spec.grain).toBe("mes");

    setup(["organization.admin"], false);
    const admin = await resolveReportAccess("demo");
    expect(
      availableDatasets(admin)
        .find((dataset) => dataset.id === "ventas")
        ?.measures.some((measure) => measure.key === "meta_facturacion")
    ).toBe(false);
  });

  it("rechaza miembros inactivos incluso si la opción está habilitada", async () => {
    setup(["sales.read"], true, false);
    await expect(resolveReportAccess("demo")).rejects.toThrow("acceso");
  });

  it("el vendedor necesita la opción activa y conserva su cartera aun con permisos amplios", async () => {
    const broad = [
      "sales.read.all",
      "inventory.read",
      "reports.manage",
      "organization.admin",
    ];
    setup(broad, false, true, "vendedor");
    await expect(resolveReportAccess("demo")).rejects.toThrow("permiso");

    setup(broad, true, true, "vendedor");
    const seller = await resolveReportAccess("demo");
    expect(seller.isSeller).toBe(true);
    expect(seller.isManager).toBe(false);
    expect(availableDatasets(seller).map((dataset) => dataset.id)).toContain(
      "ventas_productos"
    );
    expect(
      availableDatasets(seller).map((dataset) => dataset.id)
    ).not.toContain("compras");
    expect(
      availableDatasets(seller).map((dataset) => dataset.id)
    ).not.toContain("stock");
  });

  it("rechaza a quien no puede comprobar su rol", async () => {
    setup(["sales.read"], true, true, "");
    await expect(resolveReportAccess("demo")).rejects.toThrow("rol");
  });

  it("usa despacho en ventas y conserva la fecha de las cobranzas", async () => {
    setup(["organization.admin"], false);
    const admin = await resolveReportAccess("demo");
    const access = {
      ...admin,
      reportSettings: {
        seller_reports_enabled: false,
        report_sales_by_dispatch: true,
        report_excluded_customer_ids: [],
        report_excluded_seller_ids: [],
      },
    };
    for (const dataset of ["ventas", "ventas_productos", "cobranzas"]) {
      const result = await runReport(
        access,
        { dataset, compare: true, period: "este_mes" },
        { withoutSession: true }
      );
      expect(result.periodLabel).toContain(
        dataset === "cobranzas" ? "Fecha de cobro:" : "Fecha de despacho:"
      );
      expect(result.previousRange).not.toBeNull();
      expect(mocks.readerFactory).toHaveBeenLastCalledWith(
        expect.objectContaining({ salesByDispatch: true })
      );
    }
  });

  it("revalida fuente y acota al vendedor incluso si compara períodos", async () => {
    setup(["sales.read.all", "reports.manage"], true);
    const seller = await resolveReportAccess("demo");
    expect(() => checkedSpec(seller, { dataset: "stock" })).toThrow("permiso");
    const report = await runReport(
      seller,
      { dataset: "ventas", compare: true, period: "este_mes" },
      { withoutSession: true }
    );
    expect(mocks.readerFactory).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: "org-1",
        restrictToUserId: "seller-1",
      })
    );
    expect(report.previousRange).not.toBeNull();
    expect(report.periodLabel).toContain("Fecha de venta: Este mes");
    expect(report.notes).toContain("Ves solo los datos de tu cartera.");
  });

  it("compara unidades y kg/lt por cliente con el mismo alcance en ambos períodos", async () => {
    setup(["sales.read"], true);
    const seller = await resolveReportAccess("demo");
    const read = vi.fn(
      async (
        _dataset: string,
        range: { from: string },
        _measures: string[]
      ) => ({
        rows: [
          {
            fecha: range.from,
            cliente_id: "cliente-1",
            cliente: "Cliente propio",
            total: 100,
            unidades: range.from === "2026-10-02" ? 2 : 7,
            kilos: range.from === "2026-10-02" ? 1.5 : 3,
          },
        ],
        notes: [],
        truncated: false,
      })
    );
    mocks.readerFactory.mockReturnValue(read);
    const report = await runReport(
      seller,
      {
        dataset: "ventas",
        groupBy: "cliente",
        measures: ["facturacion", "ventas", "ticket", "unidades", "kilos"],
        period: "personalizado",
        from: "2026-11-01",
        to: "2026-11-30",
        compare: true,
      },
      { withoutSession: true }
    );
    expect(read).toHaveBeenCalledTimes(2);
    expect(report.periodLabel).toContain("Fecha de venta: ");
    expect(read.mock.calls.map((call) => call[2])).toEqual([
      ["facturacion", "ventas", "ticket", "unidades", "kilos"],
      ["facturacion", "ventas", "ticket", "unidades", "kilos"],
    ]);
    expect(report.totals).toMatchObject({ ventas: 1, unidades: 7, kilos: 3 });
    expect(report.previousTotals).toMatchObject({
      ventas: 1,
      unidades: 2,
      kilos: 1.5,
    });
    expect(report.previousByKey?.["Cliente propio"]).toMatchObject({
      unidades: 2,
      kilos: 1.5,
    });
  });
});
