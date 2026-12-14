import { describe, expect, it } from "vitest";
import { generateRouteSheetHTML } from "./route-sheet-pdf.service";

describe("route sheet delivery destination", () => {
  it("prints the selected sale snapshot, escaped and independent of customer master data", () => {
    const html = generateRouteSheetHTML({
      issuer: { businessName: "Organización" },
      carrierName: "Transporte",
      scheduledDate: "2026-11-18",
      statusLabel: "Pendiente",
      rows: [
        {
          date: "2026-11-18",
          saleNumber: 12,
          remittanceNumber: "R1",
          invoiceNumber: "00001-00000123",
          customer: "Cliente",
          siteName: "Depósito norte",
          address: "Calle <Nueva> 120",
          city: "Rosario",
          amount: 100,
          currency: "ARS",
          bultos: null,
          unidades: null,
          kilograms: null,
        },
      ],
    });
    expect(html).toContain("Depósito norte");
    expect(html).toContain("Calle &lt;Nueva&gt; 120");
    expect(html).not.toContain("Calle <Nueva> 120");
    expect(html).toContain("Pedido #12");
    expect(html).toContain("Remito R1");
    expect(html).toContain("Factura 00001-00000123");
  });

  it("prints each amount and the footer totals in their own currencies", () => {
    const baseRow = {
      date: null,
      saleNumber: 12,
      remittanceNumber: "R1",
      invoiceNumber: null,
      customer: "Cliente",
      city: null,
      bultos: null,
      unidades: null,
      kilograms: null,
    };
    const data = {
      issuer: { businessName: "Organización" },
      carrierName: "Transporte",
      scheduledDate: "2026-12-09",
      statusLabel: "Pendiente",
      rows: [
        { ...baseRow, currency: "ARS", amount: 1000.1 },
        { ...baseRow, currency: "USD", amount: 9.51 },
        { ...baseRow, currency: "USD", amount: 2.02 },
      ],
    };
    const html = generateRouteSheetHTML(data);
    expect(html).toContain("USD 9,51");
    expect(html).toContain("<div>ARS 1.000,10</div><div>USD 11,53</div>");
    const withoutAmounts = generateRouteSheetHTML(data, {
      includeAmounts: false,
    });
    expect(withoutAmounts).not.toContain("USD 11,53");
    expect(withoutAmounts).not.toContain("ARS 1.000,10");
  });
});
