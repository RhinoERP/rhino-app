import { existsSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import puppeteer, { type Browser } from "puppeteer-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  generateRemittanceHTML,
  type RemittanceData,
} from "../service/remittance-generator.service";
import { paginateFiscalRemittanceDocument } from "./remittance-pagination";

const chromePath =
  process.env.PUPPETEER_EXECUTABLE_PATH ||
  [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find(existsSync);

function fixture(long: boolean): RemittanceData {
  return {
    type: "REMITO_FINAL",
    documentNumber: "00009-00000042",
    date: "2026-11-23",
    issuer: { businessName: "Nombre comercial" },
    customer: {
      businessName: "Cliente",
      cuit: "20111111112",
      address: "Calle Ejemplo 456",
    },
    seller: { name: "Operador" },
    transport: {
      name: "Transporte",
      cuit: "20111111112",
      address: "Av. Transporte 789",
    },
    items: Array.from({ length: 26 }, (_, index) => ({
      sku: `SKU-${index}`,
      name: `Producto ${index} ${"Descripción extensa para comprobar la continuidad del remito. ".repeat(long ? 6 : 1)}`,
      quantity: 1,
      unitOfMeasure: "UN",
      unitPrice: 10,
      subtotal: 10,
    })),
    subtotal: 260,
    total: 260,
    taxesTotal: 0,
    discountTotal: 0,
    fiscal: {
      authorizationId: "60000000-0000-4000-8000-000000000001",
      cai: "12345678901234",
      expiresAt: "2026-12-31",
      pointOfSale: 9,
      number: 42,
      mode: "self_printed",
      firstNumber: 1,
      lastNumber: null,
      businessName: "Safe",
      cuit: "30710158230",
      address: "Calle Ejemplo 123",
      vatCondition: "IVA RESPONSABLE INSCRITO",
      grossIncome: "123",
      activityStart: "2020-01-01",
      printerName: "",
      printerCuit: "",
      printerRegistration: "",
      printedAt: "",
    },
  };
}

describe.skipIf(!chromePath)("fiscal remittance pagination in Chromium", () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await puppeteer.launch({
      executablePath: chromePath,
      headless: true,
    });
  });
  afterAll(async () => {
    await browser?.close();
  });

  it("prints one SAFE copy with the preprinted authorization and dispatch data", async () => {
    const data = fixture(false);
    if (!data.fiscal) {
      throw new Error("Missing fiscal fixture");
    }
    data.fiscal = {
      ...data.fiscal,
      cuit: "30719497841",
      mode: "preprinted",
      printerName: "Imprenta del Sur",
      printerCuit: "20111111112",
      printerRegistration: "DI-234",
      printedAt: "2026-08-15",
      lastNumber: 100,
    };
    data.packageCount = 1;
    data.purchaseOrderNumber = "OC-789";
    data.declaredValue = 40_000;
    data.items = data.items.slice(0, 3);
    const page = await browser.newPage();
    try {
      await page.setContent(
        generateRemittanceHTML(data, {
          production_enabled: true,
          cuit: "30-71949784-1",
        })
      );
      await page.evaluate(paginateFiscalRemittanceDocument);
      const copies = await page.$$eval(".safe-dc", (nodes) =>
        nodes.map((node) => node.textContent)
      );
      expect(copies).toHaveLength(1);
      for (const copy of copies) {
        for (const field of [
          "Código 91",
          "00009-00000042",
          "00042",
          "OC-789",
          "40.000,00",
          "Imprenta del Sur",
          "DI-234",
          "15/08/2026",
          "00009-00000001 al 00000100",
          "12345678901234",
          "31/12/2026",
          "Recibí Conforme",
          "Aclaración",
        ]) {
          expect(copy).toContain(field);
        }
      }
      const pdf = await PDFDocument.load(
        await page.pdf({ preferCSSPageSize: true })
      );
      expect(pdf.getPageCount()).toBe(1);
    } finally {
      await page.close();
    }
  });

  it.each([
    false,
    true,
  ])("prints SAFE DC on full A4 sheets (fiscal=%s)", async (fiscal) => {
    const page = await browser.newPage();
    try {
      const data = fixture(fiscal);
      data.issuer.cuit = "30-71949784-1";
      data.singlePageDuplicate = true;
      if (fiscal && data.fiscal) {
        data.fiscal.cuit = "30719497841";
      } else {
        data.fiscal = undefined;
        data.items = data.items.slice(0, 3);
      }
      await page.setContent(
        generateRemittanceHTML(data, {
          production_enabled: true,
          cuit: "30719497841",
        })
      );
      await page.evaluate(paginateFiscalRemittanceDocument);
      const pages = await page.$$eval(".safe-dc", (nodes) =>
        nodes.map((node) => ({
          rows: node.querySelectorAll("tbody tr").length,
          bottom:
            (node.querySelector(".sig-wrap")?.getBoundingClientRect().bottom ??
              0) - node.getBoundingClientRect().top,
        }))
      );
      expect(pages.reduce((sum, entry) => sum + entry.rows, 0)).toBe(
        fiscal ? 26 : 3
      );
      expect(
        pages.every((entry) => entry.bottom > 1060 && entry.bottom < 1080)
      ).toBe(true);
      if (fiscal) {
        expect(pages.length).toBeGreaterThan(1);
        const text = await page.$eval("body", (body) => body.innerText);
        expect(text).not.toContain("DUPLICADO");
        expect(text).not.toContain("TRIPLICADO");
        expect(text).toContain("00042");
        expect(text).toContain("C.A.I.: 12345678901234");
      } else {
        expect(pages).toHaveLength(1);
      }
      const pdf = await PDFDocument.load(
        await page.pdf({ preferCSSPageSize: true })
      );
      expect(pdf.getPageCount()).toBe(pages.length);
    } finally {
      await page.close();
    }
  });

  it.each([
    false,
    true,
  ])("keeps every product, fiscal header and signature within the page (long=%s)", async (long) => {
    const page = await browser.newPage();
    try {
      await page.setViewport({ width: 794, height: 1123 });
      await page.setContent(generateRemittanceHTML(fixture(long)));
      await page.evaluate(paginateFiscalRemittanceDocument);
      const result = await page.evaluate(() => {
        const copies = Array.from(
          document.querySelectorAll<HTMLElement>(".document-copy--fiscal")
        );
        return {
          pages: copies.length,
          rows: document.querySelectorAll("tbody tr").length,
          fits: copies.every(
            (copy) =>
              (copy.querySelector(".sig-wrap")?.getBoundingClientRect()
                .bottom ?? Number.POSITIVE_INFINITY) <=
              copy.getBoundingClientRect().bottom -
                Number.parseFloat(getComputedStyle(copy).paddingBottom) +
                0.5
          ),
          headers: copies.every(
            (copy) =>
              copy.textContent?.includes("12345678901234") &&
              copy.textContent.includes("00009-00000042")
          ),
          labels: copies.every((copy) =>
            copy.querySelector(".fiscal-copy")?.textContent?.includes("Página")
          ),
        };
      });
      expect(result.rows).toBe(52);
      expect(result.fits).toBe(true);
      expect(result.headers).toBe(true);
      expect(result.labels).toBe(true);
      if (long) {
        expect(result.pages).toBeGreaterThan(2);
      } else {
        expect(result.pages).toBe(2);
      }
      await page.evaluate(paginateFiscalRemittanceDocument);
      expect(
        await page.$$eval(".document-copy--fiscal", (copies) => copies.length)
      ).toBe(result.pages);
    } finally {
      await page.close();
    }
  });
});
