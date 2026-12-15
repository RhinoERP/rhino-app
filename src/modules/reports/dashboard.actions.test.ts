import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  admin: vi.fn(),
  dashboard: vi.fn(),
}));

vi.mock("@/lib/supabase/admin-client", () => ({
  createAdminClient: mocks.admin,
}));
vi.mock("./run-report", () => ({
  resolveReportAccess: mocks.access,
  ReportError: class ReportError extends Error {},
}));
vi.mock("./dashboard.service", () => ({ loadDashboard: mocks.dashboard }));

import {
  getDashboardAction,
  saveDashboardPhoneAction,
  saveDashboardScheduleAction,
  saveKpiGoalsAction,
  setVolumetricAction,
} from "./dashboard.actions";

describe("escrituras del tablero", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.access.mockResolvedValue({
      isManager: false,
      organizationId: "org-1",
      userId: "seller-1",
    });
  });

  it("no deja que un vendedor edite metas ni clientes volumétricos", async () => {
    const goal = await saveKpiGoalsAction("demo", { goals: [] });
    expect(goal).toMatchObject({ success: false });
    const volumetric = await setVolumetricAction(
      "demo",
      "11111111-1111-4111-8111-111111111111",
      true
    );
    expect(volumetric).toMatchObject({ success: false });
    expect(
      await saveDashboardScheduleAction("demo", { active: true, hour: 17 })
    ).toMatchObject({ success: false });
    expect(
      await saveDashboardPhoneAction(
        "demo",
        "11111111-1111-4111-8111-111111111111",
        "5491123456789"
      )
    ).toMatchObject({ success: false });
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it("guarda el valor solicitado por el primer clic del switch volumétrico", async () => {
    const customerId = "11111111-1111-4111-8111-111111111111";
    const upsert = vi.fn().mockResolvedValue({ error: null });
    mocks.access.mockResolvedValue({
      isManager: true,
      organizationId: "org-1",
      userId: "admin-1",
    });
    mocks.admin.mockReturnValue({
      from: (table: string) => {
        if (table === "report_dashboard_customer_flags") {
          return { upsert };
        }
        const query = {
          select: () => query,
          eq: () => query,
          maybeSingle: async () => ({ data: { id: customerId }, error: null }),
        };
        return query;
      },
    });
    expect(await setVolumetricAction("demo", customerId, true)).toEqual({
      success: true,
    });
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        organization_id: "org-1",
        customer_id: customerId,
        volumetric: true,
      }),
      { onConflict: "organization_id,customer_id" }
    );
  });

  it("no borra objetivos si se envía un vendedor ajeno", async () => {
    mocks.access.mockResolvedValue({
      isManager: true,
      organizationId: "org-1",
      userId: "admin-1",
    });
    const tables: string[] = [];
    mocks.admin.mockReturnValue({
      from: (table: string) => {
        tables.push(table);
        const query = {
          select: () => query,
          eq: () => query,
          is: () => query,
          in: async () => ({ data: [], error: null }),
        };
        return query;
      },
    });
    const result = await saveKpiGoalsAction("demo", {
      goals: [
        {
          sellerId: "11111111-1111-4111-8111-111111111111",
          kind: "unidades",
          supplier: "",
          ref: "",
          target: 10,
        },
      ],
    });
    expect(result).toMatchObject({ success: false });
    expect(tables).toEqual(["organization_members"]);
  });

  it("no borra metas anteriores si falta la migración de kilos y cajas", async () => {
    mocks.access.mockResolvedValue({
      isManager: true,
      organizationId: "org-1",
      userId: "admin-1",
    });
    const deleted = vi.fn();
    mocks.admin.mockReturnValue({
      from: (table: string) => {
        const query = {
          select: () => query,
          eq: () => query,
          is: () => query,
          in: () => ({ data: [{ user_id: "seller-1" }], error: null }),
          upsert: () => ({
            error: { code: "23514", message: "check constraint" },
          }),
          delete: deleted,
          // biome-ignore lint/suspicious/noThenProperty: Supabase query builders are PromiseLike
          then: (resolve: (value: unknown) => void) =>
            resolve({
              data:
                table === "report_dashboard_kpi_goals"
                  ? [
                      {
                        id: "old-goal",
                        seller_id: "seller-1",
                        kind: "unidades",
                        supplier: "",
                        ref: "",
                      },
                    ]
                  : null,
              error: null,
            }),
        };
        return query;
      },
    });
    const result = await saveKpiGoalsAction("demo", {
      goals: [
        {
          sellerId: "11111111-1111-4111-8111-111111111111",
          kind: "kilos",
          supplier: "",
          ref: "",
          target: 12.5,
        },
      ],
    });
    expect(result).toMatchObject({
      success: false,
      error: expect.stringContaining(
        "20261202030000_reports_dashboard_weight_boxes_goals.sql"
      ),
    });
    expect(deleted).not.toHaveBeenCalled();
  });
});

describe("vista de tablero según rol", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.access.mockResolvedValue({
      isManager: false,
      organizationId: "org-1",
      userId: "seller-1",
    });
    mocks.dashboard.mockResolvedValue({
      units: { actual: 5 },
      outlets: { actual: 1 },
      revenue: { actual: 500 },
      evolution: [],
      categories: [{ name: "Bebidas" }],
      suppliers: [{ name: "Distribuidora" }],
      breakdown: {
        categoria: [{ name: "Bebidas" }],
        producto: [],
        proveedor: [],
      },
      buyers: {
        months: ["2026-12"],
        counts: { dejo_de_comprar: 1 },
        volumetric: 1,
        customers: [{ id: "customer-1", name: "Cliente" }],
        topUp: [],
        topDown: [],
      },
      options: {
        suppliers: ["Distribuidora"],
        categories: [],
        brandsBySupplier: {},
      },
      goals: [
        { kind: "unidades" },
        { kind: "kilos" },
        { kind: "cajas" },
        { kind: "marca_clientes" },
      ],
      zones: null,
    });
  });

  function setupRole(key: string, roleId: string | null = "role-1") {
    mocks.admin.mockReturnValue({
      from: (table: string) => {
        const query = {
          select: () => query,
          eq: () => query,
          is: () => query,
          maybeSingle: () => {
            const data: Record<string, unknown> = {
              organization_members: { role_id: roleId },
              roles: { key },
              organization_settings: {
                settings: {
                  report_dashboard_hidden_widgets: ["buyer_volumetricos"],
                },
              },
            };
            return { data: data[table] ?? null, error: null };
          },
        };
        return query;
      },
    });
  }

  it("entrega solo datos de progreso al rol vendedor sin alterar sus KPI", async () => {
    setupRole("vendedor");
    const result = await getDashboardAction("demo", {});
    expect(result.success).toBe(true);
    if (!result.success) {
      return;
    }
    expect(result.sellerView).toBe(true);
    expect(result.data.units.actual).toBe(5);
    expect(result.data.evolution).toEqual([]);
    expect(result.data.buyers.customers).toEqual([]);
    expect(result.data.categories).toEqual([]);
    expect(result.data.breakdown.categoria).toEqual([]);
    expect(result.data.goals).toEqual([
      { kind: "unidades" },
      { kind: "kilos" },
      { kind: "cajas" },
    ]);
    expect(mocks.dashboard).toHaveBeenCalledWith(
      expect.objectContaining({ isManager: false }),
      expect.objectContaining({ sellerId: null, supplier: null })
    );
  });

  it("no amplía el alcance si al rol vendedor se le asigna un permiso de administrador", async () => {
    setupRole("vendedor");
    mocks.access.mockResolvedValue({
      isManager: true,
      organizationId: "org-1",
      userId: "seller-1",
    });
    const result = await getDashboardAction("demo", {});
    expect(result.success).toBe(true);
    expect(mocks.dashboard).toHaveBeenCalledWith(
      expect.objectContaining({ isManager: false }),
      expect.anything()
    );
  });

  it("no entrega datos si no puede comprobar el rol", async () => {
    setupRole("supervisor", null);
    const result = await getDashboardAction("demo", {});
    expect(result.success).toBe(false);
    expect(mocks.dashboard).not.toHaveBeenCalled();
  });

  it("aplica el diseño de la organización a otros roles sin ocultarles datos", async () => {
    setupRole("supervisor");
    const result = await getDashboardAction("demo", {});
    expect(result.success).toBe(true);
    if (!result.success) {
      return;
    }
    expect(result.sellerView).toBe(false);
    expect(result.hiddenWidgets).toEqual(["buyer_volumetricos"]);
    expect(result.data.buyers.customers).toHaveLength(1);
  });
});
