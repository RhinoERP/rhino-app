import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({
  requireAuthResponse: vi.fn(),
  getOrganizationLayoutData: vi.fn(),
  getOrganizationBySlug: vi.fn(),
  createClient: vi.fn(),
  readLinkedRemittances: vi.fn(),
  renderPdf: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/auth", () => ({
  requireAuthResponse: mocks.requireAuthResponse,
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/modules/organizations/service/organizations.service", () => ({
  getOrganizationBySlug: mocks.getOrganizationBySlug,
  getOrganizationLayoutData: mocks.getOrganizationLayoutData,
}));
vi.mock("@/modules/organizations/service/members.service", () => ({
  getOrganizationMembersWithUsersAdmin: async () => [],
}));
vi.mock("@/modules/arca/server/html-to-pdf.service", () => ({
  renderHtmlToPdfBuffer: mocks.renderPdf,
}));
vi.mock("@/modules/sales/server/sale-detail-pdf-dispatch.service", () => ({
  getSaleDetailPdfLinkedRemittances: mocks.readLinkedRemittances,
}));

const params = {
  orgSlug: "distribuidora",
  saleId: "22222222-2222-4222-8222-222222222222",
};

const organization = {
  id: "org-a",
  name: "Distribuidora",
  wholesale_enabled: true,
};
const savedSale = {
  id: params.saleId,
  organization_id: organization.id,
  sales_channel: "WHOLESALE",
  document_type: "STANDARD",
  is_historical: false,
  user_id: "seller-a",
  customer_id: "customer-a",
  customer: { business_name: "Comercio" },
  status: "CONFIRMED",
  sale_number: 42,
  sale_date: "2026-12-29",
  currency: "ARS",
  sub_total: 800,
  total_amount: 800,
};

function mockSessionSale(
  overrides: Partial<typeof savedSale> = {},
  permissions = ["sales.read"]
) {
  const record = { ...savedSale, ...overrides };
  const filters = new Map<string, unknown>();
  const query = {
    select: () => query,
    eq: (key: keyof typeof record, value: unknown) => {
      filters.set(key, record[key] === value);
      return query;
    },
    maybeSingle: async () => ({
      data: [...filters.values()].every(Boolean) ? record : null,
      error: null,
    }),
  };
  mocks.createClient.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: { id: "seller-a" } } }) },
    rpc: async () => ({ data: permissions }),
    from: (table: string) => {
      if (table !== "sales_orders") {
        throw new Error(`Tabla inesperada: ${table}`);
      }
      return query;
    },
  });
}

function download(overrides = {}) {
  return GET(new Request("https://example.test/detalle-pdf"), {
    params: Promise.resolve({ ...params, ...overrides }),
  });
}

describe("descarga de detalle de venta mayorista", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireAuthResponse.mockResolvedValue(null);
    mocks.getOrganizationLayoutData.mockResolvedValue({
      currentOrganization: organization,
      permissions: ["sales.read"],
    });
    mocks.getOrganizationBySlug.mockResolvedValue(organization);
    mocks.renderPdf.mockResolvedValue(Buffer.from("%PDF-test"));
  });

  it.each([
    ["CONFIRMED", "venta"],
    ["DRAFT", "preventa"],
  ])("permite descargar %s con permiso de solo lectura", async (status, kind) => {
    mockSessionSale({ status });
    const response = await download();

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Content-Disposition")).toBe(
      `attachment; filename="detalle-${kind}-42.pdf"`
    );
    expect(await response.text()).toBe("%PDF-test");
    expect(mocks.renderPdf).toHaveBeenCalledWith(
      expect.stringContaining(`Detalle de ${kind} N.º 42`)
    );
    expect(mocks.readLinkedRemittances).not.toHaveBeenCalled();
  });

  it("incluye los remitos del pedido solo después de autorizar la venta", async () => {
    const permissions = ["sales.read", "orders.read"];
    mocks.getOrganizationLayoutData.mockResolvedValue({
      currentOrganization: organization,
      permissions,
    });
    mocks.readLinkedRemittances.mockResolvedValue([
      { number: "R-43", dispatchedAt: null },
    ]);
    mockSessionSale({ user_id: "seller-b" }, permissions);
    expect((await download()).status).toBe(404);
    expect(mocks.readLinkedRemittances).not.toHaveBeenCalled();

    mockSessionSale({ status: "DRAFT" }, permissions);
    expect((await download()).status).toBe(200);
    expect(mocks.readLinkedRemittances).not.toHaveBeenCalled();

    mockSessionSale({ status: "DISPATCH" }, permissions);
    expect((await download()).status).toBe(200);
    expect(mocks.readLinkedRemittances).toHaveBeenCalledWith(
      params.orgSlug,
      expect.objectContaining({ id: params.saleId, organization_id: "org-a" })
    );
    expect(mocks.renderPdf).toHaveBeenLastCalledWith(
      expect.stringContaining("N.º de remito: R-43")
    );
  });

  it("rechaza sin sesión o con un ID inválido sin consultar la venta", async () => {
    mocks.requireAuthResponse.mockResolvedValueOnce(
      NextResponse.json({ error: "No autorizado" }, { status: 401 })
    );
    expect((await download()).status).toBe(401);
    expect((await download({ saleId: "id-invalido" })).status).toBe(404);
    expect(mocks.getOrganizationLayoutData).not.toHaveBeenCalled();
    expect(mocks.renderPdf).not.toHaveBeenCalled();
  });

  it("permite leer una venta de otro vendedor con alcance total en la misma organización", async () => {
    const permissions = ["sales.read.all"];
    mocks.getOrganizationLayoutData.mockResolvedValue({
      currentOrganization: organization,
      permissions,
    });
    mockSessionSale({ user_id: "seller-b" }, permissions);
    expect((await download()).status).toBe(200);

    mockSessionSale({ organization_id: "org-b" }, permissions);
    expect((await download()).status).toBe(404);
  });

  it("rechaza sin membresía activa, sin permiso de ventas o sin módulo mayorista", async () => {
    mocks.getOrganizationLayoutData
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        currentOrganization: organization,
        permissions: ["pos.read"],
      })
      .mockResolvedValueOnce({
        currentOrganization: { ...organization, wholesale_enabled: false },
        permissions: ["sales.read.all"],
      });

    for (let attempt = 0; attempt < 3; attempt++) {
      expect((await download()).status).toBe(404);
    }
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.renderPdf).not.toHaveBeenCalled();
  });

  it.each([
    { organization_id: "org-b" },
    { user_id: "seller-b" },
    { sales_channel: "POS" },
    { sales_channel: "MERCADO_LIBRE" },
    { document_type: "ADVANCE" },
    { is_historical: true },
  ])("rechaza una operación fuera de alcance (%j)", async (overrides) => {
    mockSessionSale(overrides);
    const response = await download();

    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mocks.renderPdf).not.toHaveBeenCalled();
  });
});
