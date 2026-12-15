import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
  dashboard: vi.fn(),
  admin: vi.fn(),
}));
vi.mock("@/lib/supabase/admin-client", () => ({
  createAdminClient: mocks.admin,
}));
vi.mock("./dashboard.service", () => ({ loadDashboard: mocks.dashboard }));
vi.mock("./dashboard-text", () => ({
  dashboardToWhatsApp: () => "Tablero",
  zonesToWhatsApp: () => "Zonas",
  progressText: () => "5 de 10",
}));

import {
  argentinaClock,
  deliverDashboard,
  readDashboardSchedule,
  reportAccessForUser,
  runDashboardSchedules,
  sanitizeDashboardSchedule,
} from "./dashboard-delivery.service";

const access = {
  organizationId: "org-1",
  orgSlug: "demo",
  userId: "seller-1",
  userName: "Ana",
  isManager: false,
  permissions: ["sales.read"],
  sellerReportsEnabled: true,
};

function adminFor(
  rows: Record<string, unknown>,
  permissions: string[] = ["sales.read"]
) {
  return {
    auth: {
      admin: {
        getUserById: async () => ({
          data: { user: { email: "ana@example.com" } },
          error: null,
        }),
      },
    },
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        not: () => query,
        limit: () => query,
        maybeSingle: async () => ({
          data:
            table === "roles"
              ? (rows[table] ?? { key: "vendedor" })
              : (rows[table] ?? null),
          error: null,
        }),
        // biome-ignore lint/suspicious/noThenProperty: simula un query builder de Supabase
        then: (resolve: (value: unknown) => void) =>
          resolve({
            data:
              table === "role_permissions"
                ? permissions.map((key) => ({ permissions: { key } }))
                : [],
            error: null,
          }),
      };
      return query;
    },
  };
}

describe("envío del tablero", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("interpreta la hora argentina y apaga las preferencias inválidas", () => {
    expect(argentinaClock(new Date("2026-12-07T20:30:00Z"))).toEqual({
      date: "2026-12-07",
      hour: 17,
      weekday: "Mon",
    });
    expect(sanitizeDashboardSchedule({ active: "true", hour: 99 })).toEqual({
      active: false,
      hour: 17,
    });
  });

  it("no ejecuta envíos programados los fines de semana", async () => {
    expect(
      await runDashboardSchedules(new Date("2026-12-05T20:00:00Z"))
    ).toEqual({
      empresas: 0,
      fallidos: 0,
    });
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it("indica qué migración falta si la tabla del horario aún no existe", async () => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({
        data: null,
        error: { code: "PGRST205" },
      }),
    };
    const admin = { from: () => query };
    await expect(
      readDashboardSchedule(admin as never, "org-1")
    ).rejects.toThrow("20261202020000_reports_dashboard_whatsapp_delivery.sql");
  });

  it("no usa el acceso de un vendedor si se desactiva la preferencia de la organización", async () => {
    const admin = adminFor({
      organization_members: {
        role_id: "role-1",
        is_active: true,
        disabled_at: null,
      },
      organizations: { slug: "demo" },
      organization_settings: { settings: { seller_reports_enabled: false } },
    });
    expect(
      await reportAccessForUser(admin as never, "org-1", "seller-1")
    ).toBeNull();
  });

  it("revalida el permiso de ventas y conserva el alcance de vendedor", async () => {
    const admin = adminFor({
      organization_members: {
        role_id: "role-1",
        is_active: true,
        disabled_at: null,
      },
      organizations: { slug: "demo" },
      organization_settings: { settings: { seller_reports_enabled: true } },
    });
    const authorized = await reportAccessForUser(
      admin as never,
      "org-1",
      "seller-1"
    );
    expect(authorized).toMatchObject({
      userId: "seller-1",
      isManager: false,
      sellerReportsEnabled: true,
      permissions: ["sales.read"],
    });
  });

  it("no envía un resumen general a un vendedor con permisos amplios", async () => {
    const rows = {
      organization_members: {
        role_id: "role-1",
        is_active: true,
        disabled_at: null,
      },
      organizations: { slug: "demo" },
      organization_settings: { settings: { seller_reports_enabled: true } },
    };
    const permissions = [
      "sales.read.all",
      "reports.manage",
      "organization.admin",
    ];
    const authorized = await reportAccessForUser(
      adminFor(rows, permissions) as never,
      "org-1",
      "seller-1"
    );
    expect(authorized).toMatchObject({
      isSeller: true,
      isManager: false,
      userId: "seller-1",
    });
    const disabled = await reportAccessForUser(
      adminFor(
        {
          ...rows,
          organization_settings: {
            settings: { seller_reports_enabled: false },
          },
        },
        permissions
      ) as never,
      "org-1",
      "seller-1"
    );
    expect(disabled).toBeNull();
  });

  it("no entrega texto libre fuera de la ventana de 24 horas sin plantilla", async () => {
    vi.stubEnv("WHATSAPP_DASHBOARD_TEMPLATE", "");
    mocks.dashboard.mockResolvedValue({
      hasGoals: true,
      zones: null,
      units: { actual: 5 },
      outlets: { actual: 2 },
      revenue: { actual: 1000 },
    });
    const admin = adminFor({
      report_dashboard_delivery_phones: { phone: "5491123456789" },
      whatsapp_integrations: {
        id: "integration-1",
        phone_number_id: "meta-1",
      },
      whatsapp_conversations: { last_customer_message_at: null },
    });
    expect(await deliverDashboard(admin as never, access)).toBe(
      "sin_plantilla"
    );
    expect(mocks.dashboard).toHaveBeenCalledWith(access, {
      withoutSession: true,
    });
  });

  it("manda el tablero personal completo cuando el vendedor escribió dentro de las 24 h", async () => {
    vi.stubEnv("WHATSAPP_META_ACCESS_TOKEN", "token-de-prueba");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ messages: [{ id: "wamid.1" }] }),
      })
    );
    mocks.dashboard.mockResolvedValue({
      hasGoals: true,
      zones: null,
      units: { actual: 5 },
      outlets: { actual: 2 },
      revenue: { actual: 1000 },
    });
    const admin = adminFor({
      report_dashboard_delivery_phones: { phone: "5491123456789" },
      whatsapp_integrations: {
        id: "integration-1",
        phone_number_id: "meta-1",
      },
      whatsapp_conversations: {
        last_customer_message_at: new Date().toISOString(),
      },
    });
    expect(await deliverDashboard(admin as never, access)).toBe("texto");
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/meta-1/messages"),
      expect.objectContaining({
        body: expect.stringContaining('"body":"Tablero"'),
      })
    );
  });

  it("envía un resumen personal con enlace mediante plantilla aprobada fuera de ventana", async () => {
    vi.stubEnv("WHATSAPP_META_ACCESS_TOKEN", "token-de-prueba");
    vi.stubEnv("WHATSAPP_DASHBOARD_TEMPLATE", "resumen_tablero");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ messages: [{ id: "wamid.2" }] }),
      })
    );
    mocks.dashboard.mockResolvedValue({
      hasGoals: true,
      zones: null,
      units: { actual: 5 },
      outlets: { actual: 2 },
      revenue: { actual: 1000 },
    });
    const admin = adminFor({
      report_dashboard_delivery_phones: { phone: "5491123456789" },
      whatsapp_integrations: {
        id: "integration-1",
        phone_number_id: "meta-1",
      },
      whatsapp_conversations: { last_customer_message_at: null },
    });
    expect(await deliverDashboard(admin as never, access)).toBe("plantilla");
    const [, options] = vi.mocked(fetch).mock.calls[0] ?? [];
    const payload = JSON.parse(String(options?.body)) as {
      template: { components: { parameters: { text: string }[] }[] };
    };
    expect(payload.template.components[0]?.parameters).toHaveLength(4);
    expect(payload.template.components[1]?.parameters[0]?.text).toBe(
      "org/demo/reportes"
    );
  });
});
