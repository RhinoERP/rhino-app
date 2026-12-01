import { describe, expect, it } from "vitest";
import type { CustomerOpenReceivable } from "@/modules/collections/actions/get-customer-open-receivables.action";
import { buildOpenReceivablesPdfHtml } from "./open-receivables-pdf";

const invoice: CustomerOpenReceivable = {
  id: "account-a",
  customerName: "Sucursal <Norte> & Sur",
  invoiceNumber: "FC-100",
  saleNumber: 100,
  saleDate: "2026-11-01",
  dueDate: "2026-11-23",
  currency: "ARS",
  totalAmount: 120,
  pendingBalance: 20,
};

describe("PDF de facturas pendientes", () => {
  it("incluye integrantes, resumen por moneda y escapa nombres y comprobantes", () => {
    const html = buildOpenReceivablesPdfHtml({
      title: 'Grupo "Casinos" <b>',
      accounts: [
        invoice,
        {
          ...invoice,
          id: "account-b",
          invoiceNumber: "<script>alert(1)</script>",
          currency: "USD",
          pendingBalance: 5,
          dueDate: "2026-12-02",
        },
      ],
      groupMode: true,
      today: "2026-12-01",
      generatedAt: "01/12/2026",
    });
    expect(html).toContain("Grupo &quot;Casinos&quot; &lt;b&gt;");
    expect(html).toContain("Sucursal &lt;Norte&gt; &amp; Sur");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("Vencido:");
    expect(html).toContain("No vencido:");
    expect(html).toContain("USD");
    expect(html).toContain("break-inside: avoid");
  });

  it("no incluye la columna de integrantes en el PDF individual", () => {
    const html = buildOpenReceivablesPdfHtml({
      title: "Cliente",
      accounts: [invoice],
      groupMode: false,
      today: "2026-12-01",
      generatedAt: "01/12/2026",
    });
    expect(html).not.toContain('<th style="width:21%">Cliente</th>');
    expect(html).toContain("FC-100");
  });
});
