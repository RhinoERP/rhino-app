import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ReportsPage } from "./reports-page";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/modules/reports/reports.actions", () => ({
  deleteReportAction: vi.fn(),
  getReportsHomeAction: vi.fn(),
  runReportAction: vi.fn(),
  saveReportAction: vi.fn(),
}));
vi.mock("@/modules/reports/dashboard.actions", () => ({
  getDashboardAction: vi.fn(),
  setVolumetricAction: vi.fn(),
  saveKpiGoalsAction: vi.fn(),
}));

describe("Reportes", () => {
  it("abre con el Tablero comercial y conserva el constructor de reportes", () => {
    const html = renderToStaticMarkup(
      <ReportsPage isManager orgName="Demo" orgSlug="demo" />
    );
    expect(html).toContain("Tablero comercial");
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("Reportes");
  });
});
