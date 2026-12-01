import { formatCurrency } from "@/lib/format";
import type { CustomerOpenReceivable } from "@/modules/collections/actions/get-customer-open-receivables.action";
import { summarizeOpenReceivables } from "./customer-open-receivables";

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function displayDate(value: string | null | undefined) {
  const date = value?.slice(0, 10);
  return date
    ? `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`
    : "—";
}

export function buildOpenReceivablesPdfHtml({
  title,
  accounts,
  groupMode,
  today,
  generatedAt,
}: {
  title: string;
  accounts: CustomerOpenReceivable[];
  groupMode: boolean;
  today: string;
  generatedAt: string;
}): string {
  const summary = summarizeOpenReceivables(accounts, today);
  return `<!doctype html>
<html lang="es"><head><meta charset="UTF-8">
<style>
  @page { size: A4; margin: 16mm 13mm; }
  * { box-sizing: border-box; }
  body { margin: 0; color: #172338; font: 11px Arial, sans-serif; }
  h1 { margin: 0 0 5px; font-size: 20px; }
  .subtitle { color: #596579; margin: 0 0 20px; }
  .summary { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 20px; }
  .currency { border: 1px solid #dae0e8; border-radius: 6px; padding: 10px 13px; min-width: 175px; break-inside: avoid; }
  .currency strong { display: block; margin-bottom: 6px; font-size: 12px; }
  .currency p { margin: 4px 0; }
  .overdue { color: #b42318; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  thead { display: table-header-group; background: #f1f5f9; }
  th, td { padding: 8px 5px; border-bottom: 1px solid #dce2ea; text-align: left; overflow-wrap: anywhere; }
  th { font-size: 10px; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  .amount { text-align: right; white-space: nowrap; }
  .date { white-space: nowrap; }
  .note { margin-top: 14px; color: #596579; font-size: 10px; }
</style></head><body>
  <h1>Facturas pendientes</h1>
  <p class="subtitle">${groupMode ? "Grupo" : "Cliente"}: ${escapeHtml(title)} · Emitido ${escapeHtml(generatedAt)}</p>
  <div class="summary">${summary
    .map(
      (bucket) => `<div class="currency">
        <strong>${escapeHtml(bucket.currency)}</strong>
        <p>Pendiente: ${escapeHtml(formatCurrency(bucket.total, bucket.currency))}</p>
        <p class="overdue">Vencido: ${escapeHtml(formatCurrency(bucket.overdue, bucket.currency))}</p>
        <p>No vencido: ${escapeHtml(formatCurrency(bucket.notOverdue, bucket.currency))}</p>
      </div>`
    )
    .join("")}</div>
  <table><thead><tr>
    ${groupMode ? '<th style="width:21%">Cliente</th>' : ""}
    <th style="width:${groupMode ? 17 : 23}%">Comprobante</th>
    <th class="date" style="width:13%">Fecha</th>
    <th class="date" style="width:13%">Vence</th>
    <th style="width:8%">Moneda</th>
    <th class="amount" style="width:14%">Importe</th>
    <th class="amount" style="width:14%">Pendiente</th>
  </tr></thead><tbody>${accounts
    .map(
      (account) => `<tr>
      ${groupMode ? `<td>${escapeHtml(account.customerName ?? "—")}</td>` : ""}
      <td>${escapeHtml(account.invoiceNumber || (account.saleNumber ? `Venta ${account.saleNumber}` : "Sin número"))}</td>
      <td class="date">${escapeHtml(displayDate(account.saleDate))}</td>
      <td class="date">${escapeHtml(displayDate(account.dueDate))}</td>
      <td>${escapeHtml(account.currency)}</td>
      <td class="amount">${escapeHtml(formatCurrency(account.totalAmount, account.currency))}</td>
      <td class="amount">${escapeHtml(formatCurrency(account.pendingBalance, account.currency))}</td>
    </tr>`
    )
    .join("")}</tbody></table>
  <p class="note">Los saldos a favor no se descuentan de estos importes. Solo se incluyen facturas visibles para tu usuario al momento de generar el documento.</p>
</body></html>`;
}
