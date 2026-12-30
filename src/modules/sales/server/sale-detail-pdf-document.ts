import { formatCurrency, formatDate, formatDateOnly } from "@/lib/format";
import { formatCaseUnitQuantityCompact } from "@/modules/inventory/utils/case-units";
import type {
  SalesOrderDetail,
  SalesOrderItemDetail,
} from "../service/sales.service";

const statusLabels: Record<SalesOrderDetail["status"], string> = {
  DRAFT: "Preventa",
  CONFIRMED: "Confirmada",
  DISPATCH: "Despachada",
  DELIVERED: "Entregada",
  CANCELLED: "Cancelada",
  INCOMPLETE: "Incompleta",
};

const measureLabels = { KG: "kg", LT: "l", MT: "m" };
const number = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 4 });
const trailingDigits = /[0-9]+$/;
const leadingZeros = /^0+/;

export type SaleDetailPdfRemittance = {
  number: string;
  dispatchedAt: string | null;
};

export function showsSaleDetailPdfDocuments(
  status: SalesOrderDetail["status"]
) {
  return (
    status === "CONFIRMED" || status === "DISPATCH" || status === "DELIVERED"
  );
}

const htmlEntities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => htmlEntities[character]);
}

function getDisplayReference(sale: SalesOrderDetail): string {
  return String(sale.sale_number ?? sale.id.slice(0, 8));
}

function formatDispatchDate(value: string | null): string {
  return formatDate(value ?? undefined, { day: "2-digit", month: "2-digit" });
}

function remittanceNumberKey(value: string): string {
  return value
    .toUpperCase()
    .replace(
      trailingDigits,
      (digits) => `#${digits.replace(leadingZeros, "") || "0"}`
    );
}

function collectRemittances(
  sale: SalesOrderDetail,
  linkedRemittances: readonly SaleDetailPdfRemittance[]
) {
  const remittances = new Map<string, SaleDetailPdfRemittance>();
  for (const entry of [
    ...linkedRemittances,
    { number: sale.remittance_number ?? "", dispatchedAt: sale.dispatched_at },
  ]) {
    const reference = entry.number.trim();
    if (!reference) {
      continue;
    }
    const key = remittanceNumberKey(reference);
    const existing = remittances.get(key);
    remittances.set(key, {
      number: existing?.number ?? reference,
      dispatchedAt: existing?.dispatchedAt ?? entry.dispatchedAt,
    });
  }
  return [...remittances.values()];
}

function renderDocumentReferences(
  sale: SalesOrderDetail,
  linkedRemittances: readonly SaleDetailPdfRemittance[]
): string {
  if (!showsSaleDetailPdfDocuments(sale.status)) {
    return "";
  }
  const remittances = collectRemittances(sale, linkedRemittances);
  const invoice = sale.invoice_number?.trim();
  const showDispatchDate = sale.status !== "CONFIRMED";
  const saleDispatchDate = showDispatchDate
    ? formatDispatchDate(sale.dispatched_at)
    : "";

  return [
    invoice
      ? `<p class="muted">N.º de factura: ${escapeHtml(invoice)}</p>`
      : "",
    saleDispatchDate
      ? `<p class="muted">Fecha de despacho: ${escapeHtml(saleDispatchDate)}</p>`
      : "",
    ...remittances.map(({ number: reference, dispatchedAt }) => {
      const date = showDispatchDate ? formatDispatchDate(dispatchedAt) : "";
      const detail =
        date && (remittances.length > 1 || date !== saleDispatchDate)
          ? ` · Fecha de despacho: ${escapeHtml(date)}`
          : "";
      return `<p class="muted">N.º de remito: ${escapeHtml(reference)}${detail}</p>`;
    }),
  ].join("");
}

export function getSaleDetailPdfFilename(sale: SalesOrderDetail): string {
  const type = sale.status === "DRAFT" ? "preventa" : "venta";
  const reference = getDisplayReference(sale).replace(/[^a-zA-Z0-9-]/g, "");
  return `detalle-${type}-${reference || "sin-numero"}.pdf`;
}

function getBoxPresentation(item: SalesOrderItemDetail, units: string) {
  const unitsPerBox = item.unitsPerBox ?? 0;
  const hasBox = Number.isSafeInteger(unitsPerBox) && unitsPerBox > 0;
  const canSplit = Number.isSafeInteger(item.quantity) && item.quantity >= 0;
  return {
    quantity:
      hasBox && canSplit
        ? formatCaseUnitQuantityCompact(item.quantity, unitsPerBox)
        : units,
    price: hasBox ? item.unitPrice * unitsPerBox : item.unitPrice,
    priceBasis: hasBox ? "/ caja" : "/ un.",
  };
}

function getItemPresentation(item: SalesOrderItemDetail) {
  if (item.type === "adjustment") {
    return { quantity: "—", price: null, priceBasis: "" };
  }

  const count = number.format(item.quantity);
  const units = `${count} un.`;
  if (item.unitOfMeasure === "CAJA") {
    return getBoxPresentation(item, units);
  }

  if (item.unitOfMeasure !== "UN") {
    const measure = measureLabels[item.unitOfMeasure];
    // unitQuantity is persisted; weightQuantity may be an estimate from today's stock.
    const measuredQuantity = item.unitQuantity ?? 0;
    if (measuredQuantity > 0) {
      return {
        quantity: `${number.format(measuredQuantity)} ${measure} · ${units}`,
        price: item.basePrice,
        priceBasis: `/ ${measure}`,
      };
    }
    if (!item.tracksStockUnits) {
      return {
        quantity: `${count} ${measure}`,
        price: item.unitPrice,
        priceBasis: `/ ${measure}`,
      };
    }
  }

  return { quantity: units, price: item.unitPrice, priceBasis: "/ un." };
}

function renderItem(item: SalesOrderItemDetail, currency: string): string {
  const { quantity, price, priceBasis } = getItemPresentation(item);
  const info = [item.sku, item.productVariantName].filter(Boolean).join(" · ");
  const extras = (item.extras ?? [])
    .map(
      (extra) =>
        `<div class="muted">+ ${escapeHtml(extra.description)} · ${escapeHtml(formatCurrency(extra.price, currency))} / un.</div>`
    )
    .join("");
  const discountAmount = item.discountAmount ?? 0;
  const discountPercent = item.discountPercent || 0;
  const discount = [
    discountAmount > 0 ? formatCurrency(-discountAmount, currency) : "",
    discountPercent > 0 ? `${number.format(discountPercent)}%` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return `<tr>
    <td><strong>${escapeHtml(item.name)}</strong>${info ? `<div class="muted">${escapeHtml(info)}</div>` : ""}${extras}</td>
    <td>${escapeHtml(quantity)}</td>
    <td class="amount">${escapeHtml(formatCurrency(price, currency))}${priceBasis ? `<div class="muted">${escapeHtml(priceBasis)}</div>` : ""}</td>
    <td class="amount">${escapeHtml(discount || "—")}</td>
    <td class="amount"><strong>${escapeHtml(formatCurrency(item.subtotal, currency))}</strong></td>
  </tr>`;
}

function renderSummary(sale: SalesOrderDetail, currency: string): string {
  const row = (label: string, amount: number, className = "") =>
    `<tr class="${className}"><th scope="row">${escapeHtml(label)}</th><td class="amount">${escapeHtml(formatCurrency(amount, currency))}</td></tr>`;
  const discount = sale.global_discount_amount ?? 0;
  const taxes = sale.taxes.map((tax) =>
    row(`${tax.name} (${number.format(tax.rate)}%)`, tax.taxAmount)
  );
  const storedTaxTotal = sale.total_tax_amount ?? 0;

  return `<table class="summary" aria-label="Resumen de importes"><tbody>
    ${row("Subtotal", sale.sub_total ?? 0)}
    ${discount > 0 ? row("Descuento de la orden", -discount) : ""}
    ${taxes.join("")}
    ${taxes.length === 0 && storedTaxTotal !== 0 ? row("Impuestos", storedTaxTotal) : ""}
    ${row("Total", sale.total_amount, "total")}
  </tbody></table>`;
}

export function buildSaleDetailPdfHtml(
  sale: SalesOrderDetail,
  organizationName: string,
  linkedRemittances: readonly SaleDetailPdfRemittance[] = []
): string {
  const type = sale.status === "DRAFT" ? "preventa" : "venta";
  const title = `Detalle de ${type} N.º ${getDisplayReference(sale)}`;
  const currency = sale.currency || "ARS";
  const customer = sale.customer;
  const customerName = customer.business_name || customer.fantasy_name || "—";

  return `<!DOCTYPE html>
<html lang="es-AR">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4; margin: 14mm 13mm; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #152131; font: 10pt/1.4 Arial, sans-serif; overflow-wrap: anywhere; }
    header { padding-bottom: 12px; border-bottom: 2px solid #213c58; }
    h1 { margin: 3px 0; font-size: 19pt; }
    p { margin: 0; }
    .muted { color: #45556a; font-size: 9pt; }
    .info { margin: 12px 0 18px; }
    table { width: 100%; border-collapse: collapse; }
    .items { table-layout: fixed; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    th, td { border-bottom: 1px solid #d7dfe8; padding: 7px 6px; text-align: left; vertical-align: top; }
    thead th { background: #eaf0f6; }
    .amount { text-align: right; font-variant-numeric: tabular-nums; }
    .summary { width: 52%; margin: 14px 0 0 auto; break-inside: avoid; }
    .total { font-size: 12pt; background: #eaf0f6; font-weight: bold; }
    footer { margin-top: 16px; }
  </style>
</head>
<body>
  <header>
    <p>${escapeHtml(organizationName)}</p>
    <h1>${escapeHtml(title)}</h1>
    <p class="muted">Fecha: ${escapeHtml(formatDateOnly(sale.sale_date))} · Estado: ${escapeHtml(statusLabels[sale.status])} · Moneda: ${escapeHtml(currency)}</p>
    ${renderDocumentReferences(sale, linkedRemittances)}
  </header>
  <section class="info" aria-label="Cliente">
    <p><strong>Cliente:</strong> ${escapeHtml(customerName)}</p>
    ${customer.cuit ? `<p class="muted">CUIT: ${escapeHtml(customer.cuit)}</p>` : ""}
  </section>
  <table class="items" aria-label="Ítems de la operación">
    <colgroup><col style="width: 37%"><col style="width: 17%"><col style="width: 16%"><col style="width: 14%"><col style="width: 16%"></colgroup>
    <thead><tr><th scope="col">Ítem</th><th scope="col">Cantidad</th><th scope="col" class="amount">Precio</th><th scope="col" class="amount">Descuento</th><th scope="col" class="amount">Subtotal</th></tr></thead>
    <tbody>${sale.items.length ? sale.items.map((item) => renderItem(item, currency)).join("") : '<tr><td colspan="5">No hay ítems registrados.</td></tr>'}</tbody>
  </table>
  ${renderSummary(sale, currency)}
  <footer class="muted">Documento informativo. No válido como factura, presupuesto ni remito.</footer>
</body>
</html>`;
}
