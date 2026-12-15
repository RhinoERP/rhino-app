import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const { requireAuth, readSheet, generatePdf } = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  readSheet: vi.fn(),
  generatePdf: vi.fn(),
}));

vi.mock("@/lib/supabase/auth", () => ({ requireAuthResponse: requireAuth }));
vi.mock("@/modules/route-sheets/service/route-sheets.service", () => ({
  getRouteSheetWithSales: readSheet,
}));
vi.mock("@/modules/arca/server/fiscal-invoice-pdf.service", () => ({
  generateAuthorizedSaleInvoicePdfDocument: generatePdf,
}));

const params = {
  orgSlug: "distribuidora",
  routeSheetId: "11111111-1111-4111-8111-111111111111",
  saleId: "22222222-2222-4222-8222-222222222222",
};

function downloadInvoice() {
  return GET(new Request("https://example.test/invoice"), {
    params: Promise.resolve(params),
  });
}

describe("downloading an invoice from a route sheet", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    requireAuth.mockResolvedValue(null);
  });

  it("downloads only an authorized invoice listed on the accessible route", async () => {
    readSheet.mockResolvedValue({
      sales: [{ id: params.saleId, arca_status: "authorized" }],
    });
    generatePdf.mockResolvedValue({ content: Buffer.from("%PDF-test") });

    const response = await downloadInvoice();

    expect(readSheet).toHaveBeenCalledWith(
      params.orgSlug,
      params.routeSheetId,
      params.saleId
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(await response.text()).toBe("%PDF-test");
  });

  it("does not render invoices from another route, pending invoices, or inaccessible routes", async () => {
    readSheet.mockResolvedValueOnce({ sales: [] });
    readSheet.mockResolvedValueOnce({
      sales: [{ id: params.saleId, arca_status: "pending" }],
    });
    readSheet.mockRejectedValueOnce(new Error("Acceso denegado"));
    for (let attempt = 0; attempt < 3; attempt += 1) {
      expect((await downloadInvoice()).status).toBe(404);
    }
    expect(generatePdf).not.toHaveBeenCalled();
  });
});
