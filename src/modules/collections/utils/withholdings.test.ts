import { describe, expect, it } from "vitest";
import { buildCobro } from "@/lib/accounting-client";
import { generateReceiptHTML } from "../service/receipt-generator.service";
import {
  allocateBulkWithholdings,
  withholdingsSchema,
  withholdingTotal,
} from "./withholdings";

const items = withholdingsSchema.parse([
  { type: "ganancias", amount: 30_000, certificateNumber: "5707" },
  { type: "iibb", amount: 20_000, jurisdiction: "Buenos Aires" },
]);

describe("retenciones sufridas", () => {
  it("cancela $1M con $950k recibidos y $50k retenidos sin inflar caja", () => {
    expect(withholdingTotal(items)).toBe(50_000);
    const event = buildCobro(
      {
        id: "payment",
        organization_id: "org",
        amount: 950_000,
        payment_method: "transferencia",
        payment_date: "2026-12-21",
      },
      { customer_id: "customer" },
      { withholdings: items }
    );
    expect(event.datos).toMatchObject({
      montoCobrado: "950000.0000",
      montoRetGanancias: "30000.0000",
      montoRetIibb: "20000.0000",
    });
  });

  it("distribuye retenciones de un certificado entre facturas sin duplicar sus importes", () => {
    const result = allocateBulkWithholdings(
      [
        { accountId: "a", appliedAmount: 970_000, pendingBalance: 970_000 },
        { accountId: "b", appliedAmount: 30_000, pendingBalance: 30_000 },
      ],
      950_000,
      items
    );
    expect(
      result.map((row) => [row.cash, withholdingTotal(row.withholdings)])
    ).toEqual([
      [950_000, 20_000],
      [0, 30_000],
    ]);
    expect(result[0].withholdings[0].certificateGroupId).toBe(
      result[1].withholdings[0].certificateGroupId
    );
    expect(result[1].withholdings[0].certificateAmount).toBe(30_000);
  });

  it("rechaza conceptos e importes inválidos", () => {
    expect(
      withholdingsSchema.safeParse([{ type: "otro", amount: 100 }]).success
    ).toBe(false);
    expect(
      withholdingsSchema.safeParse([{ type: "iva", amount: 0 }]).success
    ).toBe(false);
    expect(
      withholdingsSchema.safeParse([{ type: "iibb", amount: -5 }]).success
    ).toBe(false);
  });

  it("imprime el dinero recibido, los certificados y el total aplicado", () => {
    const html = generateReceiptHTML({
      receiptNumber: "1",
      date: "2026-12-21",
      customer: { businessName: "Cliente" },
      issuer: { businessName: "Safe" },
      currencyLabel: "ARS",
      currency: "ARS",
      totalAmount: 1_000_000,
      receivedAmount: 950_000,
      withholdings: items,
      appliedDocuments: [
        {
          date: "2026-12-20",
          documentLabel: "FCA 100",
          originBalance: 1_000_000,
          appliedAmount: 1_000_000,
        },
      ],
    });
    expect(html).toContain("Importe recibido");
    expect(html).toContain("Retención Ganancias");
    expect(html).toContain("5707");
    expect(html).toContain("Total aplicado a la deuda");
    expect(html).toContain("950.000");
    expect(html).toContain("1.000.000");
  });
});
