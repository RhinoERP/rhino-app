import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { mergeInvoicePdfs } from "./merge-invoice-pdfs";

async function makePdf(pageWidths: number[]) {
  const pdf = await PDFDocument.create();
  for (const width of pageWidths) {
    pdf.addPage([width, 600]);
  }
  return await pdf.save();
}

describe("merging route invoice PDFs", () => {
  it("preserves all pages in invoice order, including multi-page invoices", async () => {
    const first = await makePdf([400, 410]);
    const second = await makePdf([420]);
    async function* invoices() {
      await Promise.resolve();
      yield { label: "FC-1", bytes: first };
      yield { label: "FC-2", bytes: second };
    }
    const merged = await PDFDocument.load(await mergeInvoicePdfs(invoices()));
    expect(merged.getPages().map((page) => page.getWidth())).toEqual([
      400, 410, 420,
    ]);
  });

  it("identifies the affected invoice instead of returning an incomplete PDF", async () => {
    const first = await makePdf([400]);
    async function* invoices() {
      await Promise.resolve();
      yield { label: "FC-1", bytes: first };
      yield { label: "FC-2", bytes: new Uint8Array([1, 2, 3]) };
    }
    await expect(mergeInvoicePdfs(invoices())).rejects.toThrow("FC-2");
  });
});
