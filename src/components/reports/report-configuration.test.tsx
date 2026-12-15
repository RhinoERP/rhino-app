import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ReportExclusionSwitch } from "./report-configuration";

const NESTED_BUTTON = /<label[^>]*>\s*<button/;

vi.mock("server-only", () => ({}));
vi.mock("@/modules/reports/dashboard.actions", () => ({
  getDashboardAction: vi.fn(),
  getReportConfigurationAction: vi.fn(),
  getDashboardDeliverySettingsAction: vi.fn(),
  saveKpiGoalsAction: vi.fn(),
}));
vi.mock("@/modules/organizations/actions/update-org-settings.action", () => ({
  updateOrgSettingsAction: vi.fn(),
}));

describe("switches de exclusión", () => {
  it.each([
    "exclude-seller-123",
    "exclude-customer-456",
  ])("asocia el texto al switch %s sin envolver el botón en el label", (id) => {
    const html = renderToStaticMarkup(
      <ReportExclusionSwitch
        checked={false}
        disabled={false}
        id={id}
        label="Excluir prueba"
        onCheckedChange={vi.fn()}
      />
    );
    expect(html).toContain(`id="${id}"`);
    expect(html).toContain(
      `</button><label for="${id}">Excluir prueba</label>`
    );
    expect(html).not.toMatch(NESTED_BUTTON);
  });
});
