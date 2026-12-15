import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock("@/modules/reports/dashboard-delivery.service", () => ({
  runDashboardSchedules: mocks.run,
}));

import { GET } from "./route";

describe("cron de tablero comercial", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("CRON_SECRET", "secret-de-prueba");
  });

  it("rechaza solicitudes sin el secreto del cron", async () => {
    const response = await GET(
      new Request("https://example.com/api/internal/reports/dashboard-delivery")
    );
    expect(response.status).toBe(401);
    expect(mocks.run).not.toHaveBeenCalled();
  });

  it("procesa el envío con autorización válida", async () => {
    mocks.run.mockResolvedValue({ empresas: 1, texto: 1 });
    const response = await GET(
      new Request(
        "https://example.com/api/internal/reports/dashboard-delivery",
        {
          headers: { authorization: "Bearer secret-de-prueba" },
        }
      )
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ empresas: 1, texto: 1 });
    expect(mocks.run).toHaveBeenCalledOnce();
  });
});
