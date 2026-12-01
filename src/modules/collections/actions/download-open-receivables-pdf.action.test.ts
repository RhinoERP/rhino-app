import { beforeEach, describe, expect, it, vi } from "vitest";
import { downloadOpenReceivablesPdfAction } from "./download-open-receivables-pdf.action";

const mocks = vi.hoisted(() => ({
  ensure: vi.fn(),
  customer: vi.fn(),
  group: vi.fn(),
  render: vi.fn(),
}));

vi.mock("@/modules/collections/utils/permissions", () => ({
  ensureCollectionsRead: mocks.ensure,
}));
vi.mock("./get-customer-open-receivables.action", () => ({
  getCustomerOpenReceivablesAction: mocks.customer,
}));
vi.mock("./get-group-open-receivables.action", () => ({
  getGroupOpenReceivablesAction: mocks.group,
}));
vi.mock("@/modules/arca/server/html-to-pdf.service", () => ({
  renderHtmlToPdfBuffer: mocks.render,
}));

const invoice = {
  id: "receivable",
  customerName: "Casino Norte",
  invoiceNumber: "FC-100",
  saleNumber: 100,
  saleDate: "2026-11-01",
  dueDate: "2026-11-23",
  currency: "ARS",
  totalAmount: 120,
  pendingBalance: 20,
};

describe("descarga PDF de preventa", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.customer.mockResolvedValue([invoice]);
    mocks.group.mockResolvedValue({
      group: { id: "grupo", name: "Casinos" },
      accounts: [invoice],
    });
    mocks.render.mockResolvedValue(Buffer.from("%PDF-1.4"));
  });

  it("vuelve a consultar las facturas del cliente antes de generar el PDF", async () => {
    const result = await downloadOpenReceivablesPdfAction(
      "org",
      "cliente",
      "customer"
    );
    expect(mocks.ensure).toHaveBeenCalledWith("org");
    expect(mocks.customer).toHaveBeenCalledWith("org", "cliente");
    expect(mocks.group).not.toHaveBeenCalled();
    expect(mocks.render).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      success: true,
      filename: "facturas-pendientes-casino-norte.pdf",
    });
    if (result.success) {
      expect(Buffer.from(result.pdfBase64, "base64").toString()).toBe(
        "%PDF-1.4"
      );
    }
  });

  it("incluye al grupo en el nombre y usa su consulta de cobranzas", async () => {
    const result = await downloadOpenReceivablesPdfAction(
      "org",
      "cliente",
      "group"
    );
    expect(mocks.group).toHaveBeenCalledWith("org", "cliente");
    expect(mocks.customer).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      success: true,
      filename: "facturas-pendientes-grupo-casinos.pdf",
    });
  });

  it("no entrega PDF si el cliente ya no pertenece a un grupo", async () => {
    mocks.group.mockResolvedValue(null);
    expect(
      await downloadOpenReceivablesPdfAction("org", "cliente", "group")
    ).toMatchObject({ success: false });
    expect(mocks.render).not.toHaveBeenCalled();
  });
});
