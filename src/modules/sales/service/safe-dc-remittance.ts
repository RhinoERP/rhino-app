import { formatDateOnly } from "@/lib/format";
import { isOrganizationModuleEnabled } from "@/modules/organizations/utils/module-flags";
import type { RemittanceData } from "./remittance-generator.service";
import { escapeHtml as html } from "./remittance-html";

const SAFE_DC_CUIT = "30719497841";
const separators = /[-\s]/g;
const cuitPattern = /^(\d{2})(\d{8})(\d)$/;
const quantity = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 3 });
const amount = new Intl.NumberFormat("es-AR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export type RemittanceOrganization = {
  production_enabled?: boolean;
  cuit?: string | null;
};

export function isSafeDcOrganization(org?: RemittanceOrganization | null) {
  return (
    org?.cuit?.replace(separators, "") === SAFE_DC_CUIT &&
    isOrganizationModuleEnabled(org, "production")
  );
}

export function isSafeDcRemittance(
  data: RemittanceData,
  org?: RemittanceOrganization | null
) {
  return (
    data.type === "REMITO_FINAL" &&
    isSafeDcOrganization(org) &&
    (data.fiscal?.cuit ?? data.issuer.cuit)?.replace(separators, "") ===
      SAFE_DC_CUIT
  );
}

function cuit(value?: string | null) {
  return html(value?.replace(cuitPattern, "$1-$2-$3"));
}

function authorization(fiscal: RemittanceData["fiscal"]) {
  if (!fiscal) {
    return "";
  }
  const point = String(fiscal.pointOfSale).padStart(5, "0");
  const printer =
    fiscal.mode === "preprinted"
      ? `${html(fiscal.printerName)} · CUIT: ${cuit(fiscal.printerCuit)} · Hab.: ${html(fiscal.printerRegistration)}<br>
       Del N° ${point}-${String(fiscal.firstNumber).padStart(8, "0")} al ${fiscal.lastNumber == null ? "—" : String(fiscal.lastNumber).padStart(8, "0")} · ${formatDateOnly(fiscal.printedAt)}`
      : "";
  return `<div>${printer}</div><div>C.A.I.: ${html(fiscal.cai)}<br>Fecha Vto.: ${formatDateOnly(fiscal.expiresAt)}</div>`;
}

function detail(item: RemittanceData["items"][number]) {
  const units =
    item.unitOfMeasure.toUpperCase() === "UN" ? "" : ` ${item.unitOfMeasure}`;
  const label =
    item.quantityLabel || `${quantity.format(item.quantity)}${units}`;
  return `<tr><td>${html(label)}</td><td>${html(item.name)} <small>${html(item.variantName)}</small></td></tr>`;
}

const styles = `
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 10pt/1.2 Arial, sans-serif; color: black; background: white; }
  .safe-dc {
    width: 210mm; min-height: 296.8mm; padding: 18mm 7mm 13mm;
    display: flex; flex-direction: column; overflow-wrap: anywhere;
  }
  .safe-dc[data-remittance-paginated] { height: 296.8mm; }
  .safe-dc + .safe-dc { break-before: page; }
  .safe-dc > * { flex: none; }
  header, .customer, .items, .receipt { border: 1px solid; }
  header { display: grid; grid-template-columns: 44% 11% 45%; min-height: 52mm; }
  .issuer, .number { padding: 2mm 4mm; display: flex; flex-direction: column; justify-content: space-between; gap: 1mm; }
  .issuer img { width: 57mm; height: 22mm; object-fit: contain; object-position: left center; }
  .letter { text-align: center; font-size: 8pt; }
  .letter b { display: block; margin: -1px auto 1mm; border: 1px solid; width: 14mm; font: 32pt/1.1 Arial; }
  .title { font-size: 19pt; }
  .number strong { font-size: 16pt; font-weight: normal; }
  .sequence { padding-left: 18mm; }
  .date { word-spacing: 4mm; }
  .customer, .items, .receipt { border-top: none; }
  .customer { min-height: 22mm; padding: 1.5mm 5mm; display: grid; grid-template-columns: 56% 44%; gap: 1mm 0; align-items: center; }
  .customer div { display: flex; gap: 2mm; padding-right: 2mm; }
  .customer span { white-space: nowrap; }
  .customer .carrier { grid-column: 1 / -1; }
  .safe-dc .items { flex: 1 0 auto; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th { height: 7mm; font-weight: normal; border-bottom: 1px solid; }
  th:first-child, td:first-child { width: 21%; text-align: center; }
  td { padding: .5mm 2mm; vertical-align: top; }
  small { font-size: 9pt; margin-left: 2mm; }
  .obs { margin: 3mm 5mm; white-space: pre-wrap; }
  .receipt { min-height: 20mm; display: grid; grid-template-columns: repeat(4,1fr); text-align: center; padding: 1mm; align-items: center; }
  .signature { display: flex; flex-direction: column; justify-content: space-between; align-self: stretch; }
  footer { padding-top: 4mm; display: flex; justify-content: space-between; gap: 3mm; font-size: 8pt; }
  footer > :last-child, .fiscal-copy { white-space: nowrap; }
  .fiscal-copy { align-self: center; }
`;

function renderCarrier({ transport, carrierName }: RemittanceData) {
  return transport
    ? `${html(transport.name)} · CUIT: ${cuit(transport.cuit)} · ${html(transport.address)}`
    : html(carrierName);
}

export function renderSafeDcRemittance(data: RemittanceData) {
  const { fiscal, issuer, customer } = data;
  const number = html(data.documentNumber || "—");
  const content = `
    <header>
      <div class="issuer">
        ${issuer.logoUrl ? `<img src="${html(issuer.logoUrl)}" alt="SAFE DC">` : '<b class="title">SAFE DC</b>'}
        <b>${html(fiscal?.businessName ?? "SAFE DC SAU")}</b>
        <div>${html(fiscal?.address || issuer.legalAddress || "Gral. Enrique Martínez 864 -5- (1426) Ciudad Aut. de Buenos Aires")}</div>
        <div>${html(fiscal?.vatCondition ?? "I.V.A.: Responsable Inscripto")}</div>
      </div>
      <div class="letter"><b>${fiscal ? "R" : "X"}</b>${fiscal ? "Código 91<br>" : ""}Comprobante no válido como factura</div>
      <div class="number">
        <div class="title">REMITO</div>
        <strong>N° ${number}</strong>
        ${fiscal ? `<b class="sequence">${String(fiscal.number).padStart(5, "0")}</b>` : ""}
        <div class="date">Fecha <b>${html(formatDateOnly(data.date).replaceAll("/", " / "))}</b></div>
        <div>C.U.I.T.: ${cuit(fiscal?.cuit ?? SAFE_DC_CUIT)}<br>
          Ingresos Brutos: ${html(fiscal?.grossIncome ?? "CM: 901-10040188")}<br>
          Inicio de Actividades: ${fiscal ? formatDateOnly(fiscal.activityStart) : "07/2026"}</div>
      </div>
    </header>
    <section class="customer">
      <div><span>Señor (es):</span><b>${html(customer.businessName)}</b></div>
      <div><span>I.V.A.:</span><b>${html(customer.taxCondition)}</b></div>
      <div><span>Domicilio:</span><b>${html(customer.address)}</b></div>
      <div><span>C.U.I.T.:</span><b>${cuit(customer.cuit)}</b></div>
      <div class="carrier"><span>Transporte:</span>${renderCarrier(data)}</div>
    </section>
    <section class="items">
      <table><thead><tr><th>Cant.</th><th>Descripción</th></tr></thead>
      <tbody>${data.items.map(detail).join("")}</tbody></table>
      ${data.observations ? `<div class="obs">${html(data.observations)}</div>` : ""}
    </section>`;
  return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
    <title>REMITO ${number}</title><style>${styles}</style></head><body>
    <article class="safe-dc${fiscal ? " document-copy--fiscal" : ""}">
      ${content}
      <div class="sig-wrap">
        <section class="receipt">
          <div><b>BULTOS:</b> ${data.packageCount ?? ""}</div>
          <div><b>O.C.:</b> ${html(data.purchaseOrderNumber)}</div>
          <div class="signature">Recibí Conforme<div class="total-row"><b>V.D.:</b> ${data.declaredValue == null ? "" : amount.format(data.declaredValue)}</div><span></span></div>
          <div class="signature">Firma<span>Aclaración</span></div>
        </section>
        <footer><b class="fiscal-copy">Remito N° ${number}</b>${authorization(fiscal)}</footer>
      </div>
    </article></body></html>`;
}
