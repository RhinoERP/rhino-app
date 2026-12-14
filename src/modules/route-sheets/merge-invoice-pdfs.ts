type InvoicePdf = {
  label: string;
  bytes: Uint8Array;
};

export async function mergeInvoicePdfs(
  invoices: AsyncIterable<InvoicePdf>
): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const document = await PDFDocument.create();
  for await (const invoice of invoices) {
    try {
      const source = await PDFDocument.load(invoice.bytes);
      const pages = await document.copyPages(source, source.getPageIndices());
      for (const page of pages) {
        document.addPage(page);
      }
    } catch {
      throw new Error(`No se pudo leer el PDF de la factura ${invoice.label}.`);
    }
  }
  if (document.getPageCount() === 0) {
    throw new Error("La hoja no tiene facturas autorizadas para imprimir.");
  }
  return await document.save();
}
