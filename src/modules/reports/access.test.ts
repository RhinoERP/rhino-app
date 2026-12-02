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
    expect(report.notes).toContain("Ves solo los datos de tu cartera.");
  });
});
