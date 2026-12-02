import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  client: vi.fn(),
  admin: vi.fn(),
  organization: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }));
vi.mock("@/lib/supabase/admin-client", () => ({
  createAdminClient: mocks.admin,
}));
vi.mock("@/modules/organizations/service/organizations.service", () => ({
  getOrganizationBySlug: mocks.organization,
}));

import { availableDatasets, resolveReportAccess } from "./run-report";

function setup(permissions: string[], enabled: boolean, active = true) {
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
                  data: active ? { user_id: "seller-1" } : null,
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
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { settings: { seller_reports_enabled: enabled } },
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
});
