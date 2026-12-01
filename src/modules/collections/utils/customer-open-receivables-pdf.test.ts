import { describe, expect, it } from "vitest";
import type { CustomerOpenReceivable } from "@/modules/collections/actions/get-customer-open-receivables.action";
import { createCustomerOpenReceivablesPdf } from "./customer-open-receivables-pdf";

const account: CustomerOpenReceivable = {
  id: "one",
  invoiceNumber: "FAC-123",
  saleNumber: 123,
  saleDate: "2026-11-01",
  dueDate: "2026-11-19",
  currency: "ARS",
  totalAmount: 120,
  pendingBalance: 20,
};

describe("pending customer invoices PDF", () => {
  it("includes the customer, invoice details and separate currency totals", () => {
    const pdf = createCustomerOpenReceivablesPdf(
      [account, { ...account, id: "two", currency: "USD", pendingBalance: 5 }],
      "Cliente de prueba",
      "2026-11-20"
    );
    const output = pdf.output();

    expect(output.startsWith("%PDF-")).toBe(true);
    expect(output).toContain("Cliente de prueba");
    expect(output).toContain("FAC-123");
    expect(output).toContain("19/11/2026");
    expect(output).toContain("ARS");
    expect(output).toContain("USD");
    expect(output).toContain("120,00");
    expect(output).toContain("20,00");
    expect(output).toContain("5,00");
  });

  it("repeats column headers and page numbers for a long invoice list", () => {
    const accounts = Array.from({ length: 80 }, (_, i) => ({
      ...account,
      id: `account-${i}`,
      invoiceNumber: `FAC-${i}`,
    }));
    const pdf = createCustomerOpenReceivablesPdf(
      accounts,
      "Cliente de prueba",
      "2026-11-20"
    );

    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
    expect(pdf.output().split("(Comprobante) Tj").length).toBe(
      pdf.getNumberOfPages() + 1
    );
    expect(pdf.output()).toContain("FAC-79");
  });
});
