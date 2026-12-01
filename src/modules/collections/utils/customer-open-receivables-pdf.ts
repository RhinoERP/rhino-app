import { jsPDF } from "jspdf";
import { formatDateOnly } from "@/lib/format";
import type { CustomerOpenReceivable } from "@/modules/collections/actions/get-customer-open-receivables.action";
import { summarizeOpenReceivables } from "./customer-open-receivables";

const money = new Intl.NumberFormat("es-AR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const LEFT = 14;
const RIGHT = 283;
const PAGE_BOTTOM = 192;

function writeTableHeader(pdf: jsPDF, y: number): number {
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.text("Comprobante", LEFT, y);
  pdf.text("Venta", 89, y);
  pdf.text("Fecha", 110, y);
  pdf.text("Vencimiento", 137, y);
  pdf.text("Moneda", 165, y);
  pdf.text("Importe", 235, y, { align: "right" });
  pdf.text("Saldo pendiente", RIGHT, y, { align: "right" });
  pdf.setDrawColor(210, 210, 210);
  pdf.line(LEFT, y + 2, RIGHT, y + 2);
  return y + 8;
}

function writePageHeader(
  pdf: jsPDF,
  {
    customerName,
    today,
    firstPage,
    accounts,
  }: {
    customerName: string;
    today: string;
    firstPage: boolean;
    accounts: CustomerOpenReceivable[];
  }
): number {
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(15);
  pdf.text("Facturas pendientes del cliente", LEFT, 17);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  const nameLines = pdf.splitTextToSize(
    `Cliente: ${customerName}`,
    265
  ) as string[];
  pdf.text(nameLines, LEFT, 25);
  let y = 25 + nameLines.length * 5;

  if (firstPage) {
    pdf.text(`Fecha de exportación: ${formatDateOnly(today)}`, LEFT, y);
    y += 5;
    pdf.text(
      "Facturas visibles para tu usuario. Saldos a favor no descontados.",
      LEFT,
      y
    );
    y += 8;
    for (const summary of summarizeOpenReceivables(accounts, today)) {
      pdf.text(
        `${summary.currency}  Pendiente: ${money.format(summary.total)}  |  Vencido: ${money.format(summary.overdue)}  |  No vencido: ${money.format(summary.notOverdue)}`,
        LEFT,
        y
      );
      y += 6;
    }
    y += 3;
  } else {
    y += 8;
  }

  return writeTableHeader(pdf, y);
}

/** Builds the same authorized pending-invoice list shown in customer detail and pre-sale. */
export function createCustomerOpenReceivablesPdf(
  accounts: CustomerOpenReceivable[],
  customerName: string,
  today: string
): jsPDF {
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  pdf.setProperties({ title: "Facturas pendientes del cliente" });
  let y = writePageHeader(pdf, {
    customerName,
    today,
    firstPage: true,
    accounts,
  });

  for (const account of accounts) {
    const label =
      account.invoiceNumber ||
      (account.saleNumber
        ? `Venta ${account.saleNumber}`
        : "Comprobante sin número");
    const lines = pdf.splitTextToSize(label, 70) as string[];
    const height = Math.max(8, lines.length * 4 + 3);
    if (y + height > PAGE_BOTTOM) {
      pdf.addPage();
      y = writePageHeader(pdf, {
        customerName,
        today,
        firstPage: false,
        accounts,
      });
    }

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.text(lines, LEFT, y);
    pdf.text(account.saleNumber?.toString() ?? "-", 89, y);
    pdf.text(account.saleDate ? formatDateOnly(account.saleDate) : "-", 110, y);
    pdf.text(formatDateOnly(account.dueDate), 137, y);
    pdf.text(account.currency, 165, y);
    pdf.text(money.format(account.totalAmount), 235, y, { align: "right" });
    pdf.setFont("helvetica", "bold");
    pdf.text(money.format(account.pendingBalance), RIGHT, y, {
      align: "right",
    });
    y += height;
  }

  for (let page = 1; page <= pdf.getNumberOfPages(); page++) {
    pdf.setPage(page);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(100, 100, 100);
    pdf.text(`Página ${page} de ${pdf.getNumberOfPages()}`, RIGHT, 202, {
      align: "right",
    });
  }

  return pdf;
}
