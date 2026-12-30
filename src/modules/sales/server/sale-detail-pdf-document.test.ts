import { existsSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";
import { formatCurrency } from "@/lib/format";
import { renderHtmlToPdfBuffer } from "@/modules/arca/server/html-to-pdf.service";
import type {
  SalesOrderDetail,
  SalesOrderItemDetail,
} from "../service/sales.service";
import { buildSaleDetailPdfHtml } from "./sale-detail-pdf-document";

vi.mock("server-only", () => ({}));

function line(
  overrides: Partial<SalesOrderItemDetail> = {}
): SalesOrderItemDetail {
  return {
    id: "line-a",
    type: "product",
    productId: "product-a",
    name: "Producto de prueba",
    sku: "SKU-1",
    quantity: 1,
    weightQuantity: null,
    unitPrice: 100,
    basePrice: 100,
    discountPercent: 0,
    subtotal: 100,
    unitOfMeasure: "UN",
    tracksStockUnits: false,
    averageQuantityPerUnit: null,
    ...overrides,
  };
}

function saleFixture(items: SalesOrderItemDetail[]): SalesOrderDetail {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    sale_number: 42,
    sale_date: "2026-12-29",
    status: "CONFIRMED",
    currency: "USD",
    customer: { business_name: "Cliente & Asociados", cuit: "30-12345678-9" },
    items,
    sub_total: 600,
    global_discount_amount: 15,
    taxes: [{ taxId: "iva", name: "IVA", rate: 21, taxAmount: 122.85 }],
    // El total guardado puede diferir de un nuevo cálculo.
    total_amount: 707.84,
  } as SalesOrderDetail;
}

describe("contenido del PDF de detalle", () => {
  it.each([
    "DRAFT",
    "INCOMPLETE",
    "CANCELLED",
    "CONFIRMED",
  ] as const)("muestra comprobantes solo a partir de la confirmación (%s)", (status) => {
    const html = buildSaleDetailPdfHtml(
      {
        ...saleFixture([]),
        status,
        invoice_number: "0001-00000420",
        remittance_number: "R-42",
        dispatched_at: "2026-12-30T01:30:00Z",
      },
      "Distribuidora"
    );

    expect(html.includes("N.º de factura: 0001-00000420")).toBe(
      status === "CONFIRMED"
    );
    expect(html.includes("N.º de remito: R-42")).toBe(status === "CONFIRMED");
    expect(html).not.toContain("Fecha de despacho:");
  });

  it.each([
    "DISPATCH",
    "DELIVERED",
  ] as const)("agrupa remitos y conserva las fechas de despacho de Argentina (%s)", (status) => {
    const html = buildSaleDetailPdfHtml(
      {
        ...saleFixture([]),
        status,
        invoice_number: " ",
        remittance_number: "R-0042",
        dispatched_at: "2026-12-30T15:00:00Z",
      },
      "Distribuidora",
      [
        { number: "R-42", dispatchedAt: "2026-12-30T01:30:00Z" },
        { number: "R-43", dispatchedAt: "2026-12-30T15:00:00Z" },
        { number: "R-44", dispatchedAt: null },
      ]
    );

    expect(html).toContain("Fecha de despacho: 30/12/2026</p>");
    expect(html).toContain(
      "N.º de remito: R-42 · Fecha de despacho: 29/12/2026"
    );
    expect(html).toContain(
      "N.º de remito: R-43 · Fecha de despacho: 30/12/2026"
    );
    expect(html).toContain("N.º de remito: R-44</p>");
    expect(html).not.toContain("R-0042");
    expect(html).not.toContain("N.º de factura:");
  });

  it("conserva subtotales, descuentos, impuestos y total en la moneda de la venta", () => {
    const sale = saleFixture([
      line({ subtotal: 0, discountPercent: 100, discountAmount: 100 }),
      line({ type: "adjustment", name: "Ajuste manual", subtotal: -12.4 }),
    ]);
    const html = buildSaleDetailPdfHtml(sale, "Distribuidora");
    const money = (value: number) => formatCurrency(value, "USD");

    expect(html).toContain("Cliente &amp; Asociados");
    expect(html).toContain("Fecha: 29/12/2026");
    expect(html).toContain("Moneda: USD");
    expect(html).toContain(`${money(-100)} · 100%`);
    expect(html).toContain(`<strong>${money(0)}</strong>`);
    expect(html).toContain(`<strong>${money(-12.4)}</strong>`);
    expect(html).toContain(
      `Descuento de la orden</th><td class="amount">${money(-15)}`
    );
    expect(html).toContain(`IVA (21%)</th><td class="amount">${money(122.85)}`);
    expect(html).toContain(`Total</th><td class="amount">${money(707.84)}`);
    expect(html).not.toContain(money(707.85));
  });

  it("muestra cajas y peso guardado sin usar estimaciones de stock, y escapa las descripciones", () => {
    const html = buildSaleDetailPdfHtml(
      saleFixture([
        line({
          name: "Producto <especial>",
          productVariantName: "L & azul",
          unitOfMeasure: "CAJA",
          quantity: 7,
          unitsPerBox: 6,
        }),
        line({
          unitOfMeasure: "KG",
          quantity: 2,
          unitQuantity: 3.5,
          weightQuantity: 3.5,
          basePrice: 200,
          tracksStockUnits: true,
        }),
        line({
          unitOfMeasure: "KG",
          quantity: 2,
          weightQuantity: 99,
          tracksStockUnits: true,
        }),
      ]),
      "Distribuidora"
    );

    expect(html).toContain("Producto &lt;especial&gt;");
    expect(html).toContain("L &amp; azul");
    expect(html).toContain("1 caja + 1 unidad");
    expect(html).toContain(
      `${formatCurrency(600, "USD")}<div class="muted">/ caja`
    );
    expect(html).toContain("3,5 kg · 2 un.");
    expect(html).toContain(
      `${formatCurrency(200, "USD")}<div class="muted">/ kg`
    );
    expect(html).not.toContain("99 kg");
  });
});

const chromePath =
  process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_EXECUTABLE_PATH;

describe.skipIf(!(chromePath && existsSync(chromePath)))(
  "PDF impreso en Chromium",
  () => {
    it("genera páginas A4 adicionales para operaciones con muchos ítems", async () => {
      const items = Array.from({ length: 100 }, (_, index) =>
        line({ id: `line-${index}`, name: `Producto de prueba ${index}` })
      );
      const pdf = await PDFDocument.load(
        await renderHtmlToPdfBuffer(
          buildSaleDetailPdfHtml(saleFixture(items), "Distribuidora")
        )
      );

      expect(pdf.getPageCount()).toBeGreaterThan(2);
      for (const page of pdf.getPages()) {
        expect(Math.abs(page.getWidth() - 595)).toBeLessThan(1);
        expect(Math.abs(page.getHeight() - 842)).toBeLessThan(1);
      }
    }, 45_000);
  }
);
