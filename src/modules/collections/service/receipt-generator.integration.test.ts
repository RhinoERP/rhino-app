import { existsSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";

// @ts-expect-error Vitest supports a virtual mock for Next's server-only marker.
vi.mock("server-only", () => ({}), { virtual: true });

import { renderHtmlToPdfBuffer } from "@/modules/arca/server/html-to-pdf.service";
import { generateReceiptHTML } from "./receipt-generator.service";

const chromePath =
  process.env.PUPPETEER_EXECUTABLE_PATH ||
  [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find(existsSync);

describe.skipIf(!chromePath)("PDF de cobranza con retenciones", () => {
  it("genera un PDF real con los cuatro impuestos y la deuda totalmente aplicada", async () => {
    const html = generateReceiptHTML({
      receiptNumber: "00000001",
      date: "2026-12-21",
      issuer: { businessName: "Empresa de prueba" },
      customer: { businessName: "Cliente de prueba" },
      currencyLabel: "ARS",
      currency: "ARS",
      totalAmount: 1_000_000,
      receivedAmount: 950_000,
      withholdings: [
        { type: "ganancias", amount: 20_000, certificateNumber: "5707" },
        { type: "iva", amount: 10_000 },
        { type: "iibb", amount: 15_000, jurisdiction: "Buenos Aires" },
        { type: "seguridad_social", amount: 5000 },
      ],
      appliedDocuments: [
        {
          date: "2026-12-20",
          documentLabel: "Factura 123",
          originBalance: 1_000_000,
          appliedAmount: 1_000_000,
        },
      ],
    });
    expect(html).toContain("50.000");
    expect(html).toContain("1.000.000");
    expect(html).toContain("Seguridad Social");
    const content = await renderHtmlToPdfBuffer(html);
    expect(content.subarray(0, 4).toString()).toBe("%PDF");
    expect((await PDFDocument.load(content)).getPageCount()).toBeGreaterThan(0);
  }, 45_000);
});
