import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  admin: vi.fn(),
}));

vi.mock("@/lib/supabase/admin-client", () => ({
  createAdminClient: mocks.admin,
}));
vi.mock("./run-report", () => ({
  resolveReportAccess: mocks.access,
  ReportError: class ReportError extends Error {},
}));
vi.mock("./dashboard.service", () => ({ loadDashboard: vi.fn() }));

import {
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
});
