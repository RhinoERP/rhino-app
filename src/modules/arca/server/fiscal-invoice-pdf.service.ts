import "server-only";

import QRCode from "qrcode";
import { remittanceIssuerConfig } from "@/config/remittance";
import { truncateMoney } from "@/lib/decimal";
import { formatCurrency, formatDateOnly } from "@/lib/format";
import { computeLineGross } from "@/lib/line-values";
import { getCustomerTaxConditionLabel } from "@/modules/customers/tax-conditions";
import { getOrderQuotePaymentConditionBySaleId } from "@/modules/orders/service/orders.service";
import { getOrgSettings } from "@/modules/organizations/service/org-settings.service";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import {
  getInvoiceTypeLabel,
  getInvoiceTypeLetter,
} from "@/modules/sales/invoice-type-utils";
import {
  getSalesOrderById,
  type SalesOrderDetail,
  type SalesOrderItemDetail,
} from "@/modules/sales/service/sales.service";
import type { Json } from "@/types/supabase";
import {
  type ArcaQrPayload,
  buildArcaQrVerifierUrl,
  buildArcaQrPayload as buildSharedArcaQrPayload,
} from "../arca-qr";
import { formatCommercialExchangeRate } from "../commercial-exchange-rate";
import { ArcaValidationError } from "../errors";
import { readAuthorizedFiscalCurrency } from "../fiscal-currency";
import {
  paginateFiscalInvoiceHtml,
  renderHtmlToPdfDocument,
} from "./html-to-pdf.service";
import { getOrganizationArcaSettingsByOrganizationId } from "./repository";

type OrganizationSummary = {
  name: string | null | undefined;
  cuit: string | null | undefined;
};

export type FiscalInvoicePrintableSale = Pick<
  SalesOrderDetail,
  | "id"
  | "sale_date"
  | "credit_days"
  | "arca_request_json"
  | "arca_authorized_at"
  | "arca_point_of_sale"
  | "arca_voucher_number"
  | "arca_voucher_type_code"
  | "arca_cae"
  | "arca_cae_expires_at"
  | "arca_status"
  | "total_amount"
  | "commercial_exchange_rate"
  | "invoice_type"
  | "invoice_number"
  | "sale_number"
  | "items"
  | "taxes"
  | "seller"
  | "remittance_number"
  | "observations"
  | "sub_total"
  | "global_discount_amount"
> & {
  customer: Pick<
    SalesOrderDetail["customer"],
    | "business_name"
    | "fantasy_name"
    | "cuit"
    | "tax_condition"
    | "address"
    | "city"
  >;
  receiverDocument?: { type: "DNI" | "CUIT"; number: string };
  shippingAmount?: number;
};

type StoredWsfeRequest = {
  DocTipo?: number;
  DocNro?: number;
  CbteFch?: number;
  MonId?: string;
  MonCotiz?: number;
  ImpNeto?: number;
  ImpOpEx?: number;
  FchVtoPago?: number;
  Opcionales?: Array<{ Id: number; Valor: string }>;
};

type PrintableFiscalInvoice = {
  filename: string;
  html: string;
};

type PrintableFiscalInvoiceDocument = PrintableFiscalInvoice & {
  content: Buffer;
};

type ArcaInvoiceBranding = {
  issuerBusinessName: string | null;
  issuerLogoUrl: string | null;
  issuerLegalAddress: string | null;
};

const TRAILING_ZERO_DECIMALS_REGEX = /\.00$/;
const ARCA_DATE_NUMBER_REGEX = /^\d{8}$/;

type FiscalInvoicePage = {
  items: SalesOrderItemDetail[];
  pageNumber: number;
  totalPages: number;
  isFirstPage: boolean;
  isLastPage: boolean;
};

type CommercialPreventaDetail = {
  saleNumber: number | null;
  items: SalesOrderItemDetail[];
};

function escapeHtml(value: string | null | undefined): string {
  if (!value) {
    return "";
  }

  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function displayValue(
  value: string | null | undefined,
  fallback = "—"
): string {
  const trimmed = value?.trim();
  return escapeHtml(trimmed || fallback);
}

function sanitizeFilenamePart(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]+/g, "_");
}

function asRecord(value: Json | null | undefined): Record<string, Json> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, Json>;
}

function extractWsfeRequest(
  value: Json | null | undefined
): StoredWsfeRequest | null {
  const root = asRecord(value);
  const wsfeRequest = asRecord(root?.wsfeRequest ?? null);

  if (!wsfeRequest) {
    return null;
  }

  const docType =
    typeof wsfeRequest.DocTipo === "number" ? wsfeRequest.DocTipo : undefined;
  const docNumber =
    typeof wsfeRequest.DocNro === "number" ? wsfeRequest.DocNro : undefined;
  const cbteDate =
    typeof wsfeRequest.CbteFch === "number" ? wsfeRequest.CbteFch : undefined;
  const currency =
    typeof wsfeRequest.MonId === "string" ? wsfeRequest.MonId : undefined;
  const quote =
    typeof wsfeRequest.MonCotiz === "number" ? wsfeRequest.MonCotiz : undefined;
  const netAmount =
    typeof wsfeRequest.ImpNeto === "number" ? wsfeRequest.ImpNeto : undefined;
  const exemptAmount =
    typeof wsfeRequest.ImpOpEx === "number" ? wsfeRequest.ImpOpEx : undefined;

  return {
    DocTipo: docType,
    DocNro: docNumber,
    CbteFch: cbteDate,
    MonId: currency,
    MonCotiz: quote,
    ImpNeto: netAmount,
    ImpOpEx: exemptAmount,
    FchVtoPago:
      typeof wsfeRequest.FchVtoPago === "number"
        ? wsfeRequest.FchVtoPago
        : undefined,
    Opcionales: Array.isArray(wsfeRequest.Opcionales)
      ? wsfeRequest.Opcionales.filter(
          (item): item is { Id: number; Valor: string } =>
            typeof item === "object" &&
            item !== null &&
            !Array.isArray(item) &&
            typeof item.Id === "number" &&
            typeof item.Valor === "string"
        )
      : undefined,
  };
}

function formatArcaDateNumberToIso(
  dateNumber: number | undefined
): string | null {
  if (!dateNumber) {
    return null;
  }

  const raw = String(dateNumber).padStart(8, "0");

  if (!ARCA_DATE_NUMBER_REGEX.test(raw)) {
    return null;
  }

  return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
}

function formatTaxAmountLabel(name: string, rate: number): string {
  const normalizedRate = Number.isInteger(rate)
    ? String(rate)
    : String(rate).replace(".", ",");

  return `${name} (${normalizedRate}%)`;
}

function formatDiscountPercent(value: number): string {
  if (Number.isInteger(value)) {
    return String(value);
  }

  return value.toFixed(2).replace(".", ",");
}

function formatQuantityValue(value: number): string {
  return value.toFixed(2).replace(TRAILING_ZERO_DECIMALS_REGEX, "") || "0";
}

function getVoucherTypeCodeLabel(value: number | null | undefined): string {
  if (!value) {
    return "—";
  }

  return String(value).padStart(3, "0");
}

function getPaymentConditionLabel(
  sale: FiscalInvoicePrintableSale,
  orderQuotePaymentCondition: string | null
): string {
  if (orderQuotePaymentCondition) {
    return orderQuotePaymentCondition;
  }

  if (sale.credit_days && sale.credit_days > 0) {
    return `Cuenta corriente ${sale.credit_days} días`;
  }

  return "Contado";
}

function resolveIssuerLogoUrl(
  branding: ArcaInvoiceBranding | null | undefined
): string | null {
  const customLogo = branding?.issuerLogoUrl?.trim();

  if (customLogo) {
    return customLogo;
  }

  return remittanceIssuerConfig.logoUrl;
}

function resolveIssuerLegalAddress(
  branding: ArcaInvoiceBranding | null | undefined
): string | null {
  const customAddress = branding?.issuerLegalAddress?.trim();

  if (customAddress) {
    return customAddress;
  }

  return remittanceIssuerConfig.legalAddress;
}

function resolveIssuerBusinessName(params: {
  branding: ArcaInvoiceBranding | null | undefined;
  organizationName: string | null | undefined;
}): string | null | undefined {
  return params.branding?.issuerBusinessName?.trim() || params.organizationName;
}

function buildArcaQrPayload(params: {
  sale: FiscalInvoicePrintableSale;
  organization: OrganizationSummary;
  request: StoredWsfeRequest | null;
}): ArcaQrPayload {
  const fiscalCurrency = readAuthorizedFiscalCurrency(
    params.sale.arca_request_json
  );
  const issuerCuit = Number(
    (params.organization.cuit ?? "").replace(/\D/g, "")
  );
  const issueDate =
    formatArcaDateNumberToIso(params.request?.CbteFch) ??
    params.sale.arca_authorized_at?.slice(0, 10) ??
    params.sale.sale_date.slice(0, 10);

  if (!Number.isFinite(issuerCuit) || issuerCuit <= 0) {
    throw new ArcaValidationError(
      "La organización no tiene un CUIT válido para generar el QR fiscal."
    );
  }

  if (
    !(
      params.sale.arca_point_of_sale &&
      params.sale.arca_voucher_number &&
      params.sale.arca_voucher_type_code &&
      params.sale.arca_cae
    )
  ) {
    throw new ArcaValidationError(
      "La venta no tiene todos los datos fiscales necesarios para generar el QR."
    );
  }

  return buildSharedArcaQrPayload({
    issueDate,
    issuerCuit,
    pointOfSale: params.sale.arca_point_of_sale,
    voucherTypeCode: params.sale.arca_voucher_type_code,
    voucherNumber: params.sale.arca_voucher_number,
    totalAmount: params.sale.total_amount,
    currency: fiscalCurrency.code,
    currencyRate: fiscalCurrency.rate,
    receiverDocumentType: params.request?.DocTipo ?? null,
    receiverDocumentNumber: params.request?.DocNro ?? null,
    authorizationCode: params.sale.arca_cae,
  });
}

function generateFiscalQrDataUrl(verificationUrl: string): Promise<string> {
  return QRCode.toDataURL(verificationUrl, {
    errorCorrectionLevel: "M",
    margin: 1,
    width: 180,
  });
}

function generateInvoiceItemsRows(
  items: SalesOrderItemDetail[],
  currency: string
): string {
  return items
    .map((item) => {
      const quantityLabel = formatQuantityValue(item.quantity);
      const weightLabel =
        item.weightQuantity !== null && item.weightQuantity !== undefined
          ? formatQuantityValue(item.weightQuantity)
          : null;

      return `
        <tr>
          <td class="cell-code">${displayValue(item.sku)}</td>
          <td class="cell-description">
            <div class="item-name">${displayValue(item.name)}</div>
            ${item.description ? `<div class="item-secondary">${displayValue(item.description)}</div>` : ""}
          </td>
          <td class="cell-right">${quantityLabel}</td>
           <td class="cell-center">${displayValue(item.unitOfMeasure === "CAJA" ? "UN" : item.unitOfMeasure)}</td>
          <td class="cell-right">${weightLabel ?? "—"}</td>
          <td class="cell-right">${formatCurrency(item.unitPrice, currency)}</td>
          <td class="cell-right">${formatDiscountPercent(item.discountPercent)}</td>
          <td class="cell-right cell-amount">${formatCurrency(
            computeLineGross(
              item.unitPrice,
              item.quantity,
              item.extras ?? undefined
            ),
            currency
          )}</td>
        </tr>
      `;
    })
    .join("");
}

function generateTaxesRows(
  sale: FiscalInvoicePrintableSale,
  currency: string,
  hasExemptAmount: boolean
): string {
  if (sale.taxes.length === 0 && !hasExemptAmount) {
    return `
      <tr>
        <td>Impuestos</td>
        <td class="cell-right">${formatCurrency(0, currency)}</td>
      </tr>
    `;
  }

  return sale.taxes
    .map(
      (tax) => `
        <tr>
          <td>${escapeHtml(formatTaxAmountLabel(tax.name, tax.rate))}</td>
          <td class="cell-right">${formatCurrency(tax.taxAmount, currency)}</td>
        </tr>
      `
    )
    .join("");
}

function generateShippingRow(amount: number, currency: string): string {
  if (amount <= 0) {
    return "";
  }
  return `<tr><td>Costo de envío (neto)</td><td class="cell-right">${formatCurrency(amount, currency)}</td></tr>`;
}

function getFiscalSummaryAmounts(
  sale: FiscalInvoicePrintableSale,
  request: StoredWsfeRequest | null
): {
  hasExemptAmount: boolean;
  taxableBase: number;
  exemptBase: number;
} {
  const hasExemptAmount = (request?.ImpOpEx ?? 0) > 0;
  if (!hasExemptAmount) {
    return {
      hasExemptAmount: false,
      taxableBase: truncateMoney(sale.sub_total ?? 0),
      exemptBase: 0,
    };
  }

  const taxableBase = truncateMoney(request?.ImpNeto ?? 0);
  const exemptNetBase = truncateMoney(request?.ImpOpEx ?? 0);
  const discount = truncateMoney(sale.global_discount_amount ?? 0);
  const fiscalBaseTotal = taxableBase + exemptNetBase;
  const taxableDiscount =
    fiscalBaseTotal > 0
      ? truncateMoney((discount * taxableBase) / fiscalBaseTotal)
      : 0;

  return {
    hasExemptAmount: true,
    taxableBase: truncateMoney(taxableBase + taxableDiscount),
    exemptBase: truncateMoney(exemptNetBase + discount - taxableDiscount),
  };
}

function generateInvoiceItemsTable(
  page: FiscalInvoicePage,
  currency: string,
  options?: { title?: string; description?: string }
): string {
  const title =
    options?.title ??
    (page.isFirstPage
      ? "Detalle de productos"
      : `Detalle de productos - continuación ${page.pageNumber}`);

  return `
    <section class="detail-table-block">
      <div class="block-title">${escapeHtml(title)}</div>
      ${
        options?.description
          ? `<p class="table-note">${escapeHtml(options.description)}</p>`
          : ""
      }
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th style="width: 18mm;">Código</th>
              <th>Producto / Servicio</th>
              <th style="width: 14mm;" class="cell-right">Cant.</th>
              <th style="width: 18mm;" class="cell-center">U. medida</th>
              <th style="width: 15mm;" class="cell-right">Kgs</th>
              <th style="width: 22mm;" class="cell-right">Precio Unit.</th>
              <th style="width: 15mm;" class="cell-right">% Bonif</th>
              <th style="width: 24mm;" class="cell-right">Importe</th>
            </tr>
          </thead>
          <tbody>
            ${generateInvoiceItemsRows(page.items, currency)}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

export async function generateFiscalInvoiceHtml(params: {
  sale: FiscalInvoicePrintableSale;
  organization: OrganizationSummary;
  branding: ArcaInvoiceBranding;
  commercialPreventaDetail?: CommercialPreventaDetail | null;
  orderQuotePaymentCondition?: string | null;
  printDuplicate: boolean;
}): Promise<string> {
  const {
    sale,
    organization,
    branding,
    commercialPreventaDetail,
    orderQuotePaymentCondition,
  } = params;

  if (sale.arca_status !== "authorized") {
    throw new ArcaValidationError(
      "La venta todavía no tiene una factura fiscal autorizada para imprimir."
    );
  }

  const request = extractWsfeRequest(sale.arca_request_json);
  const fiscalSummaryAmounts = getFiscalSummaryAmounts(sale, request);
  const fiscalCurrency = readAuthorizedFiscalCurrency(sale.arca_request_json);
  const displayCurrency = fiscalCurrency.code === "DOL" ? "USD" : "ARS";
  const commercialRate = formatCommercialExchangeRate(
    displayCurrency,
    sale.commercial_exchange_rate
  );
  const qrPayload = buildArcaQrPayload({
    sale,
    organization,
    request,
  });
  const qrVerificationUrl = buildArcaQrVerifierUrl(qrPayload);
  const qrDataUrl = await generateFiscalQrDataUrl(qrVerificationUrl);
  const invoiceTypeLabel = getInvoiceTypeLabel(sale.invoice_type);
  const fceCbu = request?.Opcionales?.find((item) => item.Id === 2101)?.Valor;
  const fceTransferOption = request?.Opcionales?.find(
    (item) => item.Id === 27
  )?.Valor;
  const fceDueDate = formatArcaDateNumberToIso(request?.FchVtoPago);
  const invoiceLegend =
    sale.invoice_type === "FACTURA_A_RETENCION"
      ? "Operación sujeta a retención"
      : null;
  const issueDate =
    formatArcaDateNumberToIso(request?.CbteFch) ??
    sale.arca_authorized_at?.slice(0, 10) ??
    sale.sale_date;
  const customerTaxCondition =
    getCustomerTaxConditionLabel(sale.customer.tax_condition) ??
    sale.customer.tax_condition ??
    "No informada";
  const issuerLogoUrl = resolveIssuerLogoUrl(branding);
  const issuerBusinessName = resolveIssuerBusinessName({
    branding,
    organizationName: organization.name,
  });
  const customerName =
    sale.customer.business_name?.trim() ||
    sale.customer.fantasy_name?.trim() ||
    "Cliente";
  const issuerLegalAddress = resolveIssuerLegalAddress(branding);
  const customerAddress =
    [sale.customer.address, sale.customer.city].filter(Boolean).join(" - ") ||
    "No informado";
  const pointOfSaleLabel = sale.arca_point_of_sale
    ? String(sale.arca_point_of_sale).padStart(5, "0")
    : "—";
  const voucherNumberLabel = sale.arca_voucher_number
    ? String(sale.arca_voucher_number).padStart(8, "0")
    : "—";
  const voucherTypeCodeLabel = getVoucherTypeCodeLabel(
    sale.arca_voucher_type_code
  );
  const paymentConditionLabel = getPaymentConditionLabel(
    sale,
    orderQuotePaymentCondition ?? null
  );
  const pointAndNumber =
    sale.arca_point_of_sale && sale.arca_voucher_number
      ? `${String(sale.arca_point_of_sale).padStart(4, "0")}-${String(
          sale.arca_voucher_number
        ).padStart(8, "0")}`
      : (sale.invoice_number ?? "—");
  const invoicePage: FiscalInvoicePage = {
    items: sale.items,
    pageNumber: 1,
    totalPages: 1,
    isFirstPage: true,
    isLastPage: true,
  };
  const continuationPage: FiscalInvoicePage = {
    items: [],
    pageNumber: 2,
    totalPages: 2,
    isFirstPage: false,
    isLastPage: false,
  };
  const renderFullHeader = (): string => `
      <header class="invoice-header">
        <section class="issuer-panel">
          <div class="issuer-brand">
            ${issuerLogoUrl ? `<img src="${escapeHtml(issuerLogoUrl)}" alt="Logo del emisor" class="issuer-logo" />` : ""}
            <div>
              <h1 class="issuer-name">${displayValue(organization.name, "Organización")}</h1>
              <p class="issuer-subtitle">Comprobante autorizado por ARCA</p>
            </div>
          </div>
          <div class="issuer-meta">
            <div class="meta-line"><span class="meta-key">Razón social:</span><span class="meta-value">${displayValue(issuerBusinessName, "Organización")}</span></div>
            <div class="meta-line"><span class="meta-key">Domicilio comercial:</span><span class="meta-value">${displayValue(issuerLegalAddress, "No informado")}</span></div>
            <div class="meta-line"><span class="meta-key">CUIT:</span><span class="meta-value">${displayValue(organization.cuit)}</span></div>
          </div>
        </section>

        <section class="letter-panel">
          <div class="letter-box">
            <div class="letter-value">${escapeHtml(getInvoiceTypeLetter(sale.invoice_type))}</div>
            <div class="letter-code">Cod. ${escapeHtml(voucherTypeCodeLabel)}</div>
          </div>
        </section>

        <section class="voucher-panel">
          <div class="voucher-title-block">
            <p class="invoice-copy-label">ORIGINAL</p>
            <h2 class="voucher-heading">${escapeHtml(invoiceTypeLabel)}</h2>
            <p class="voucher-number">Nº ${escapeHtml(pointAndNumber)}</p>
            ${invoiceLegend ? `<p class="voucher-legend">${escapeHtml(invoiceLegend)}</p>` : ""}
          </div>
          <div class="voucher-grid">
            <div class="voucher-row"><span>Punto de venta</span><strong>${escapeHtml(pointOfSaleLabel)}</strong></div>
            <div class="voucher-row"><span>Comp. nro.</span><strong>${escapeHtml(voucherNumberLabel)}</strong></div>
            <div class="voucher-row"><span>Fecha de emisión</span><strong>${formatDateOnly(issueDate)}</strong></div>
            <div class="voucher-row"><span>Fecha de venta</span><strong>${formatDateOnly(sale.sale_date)}</strong></div>
            ${fceDueDate ? `<div class="voucher-row"><span>Vencimiento de pago</span><strong>${formatDateOnly(fceDueDate)}</strong></div>` : ""}
            ${fceCbu ? `<div class="voucher-row"><span>CBU de pago</span><strong>${escapeHtml(fceCbu)}</strong></div>` : ""}
            ${fceTransferOption ? `<div class="voucher-row"><span>Circulación FCE</span><strong>${escapeHtml(fceTransferOption)}</strong></div>` : ""}
            <div class="voucher-row"><span>Venta interna</span><strong>#${sale.sale_number ?? "—"}</strong></div>
            <div class="voucher-row"><span>Moneda</span><strong>${displayCurrency}</strong></div>
            ${commercialRate ? `<div class="voucher-row"><span>Tipo de cambio comercial USD → ARS</span><strong>${commercialRate}</strong></div>` : ""}
          </div>
        </section>
      </header>
  `;
  const renderContinuationHeader = (page: FiscalInvoicePage): string => `
      <header class="continuation-header">
        <p class="invoice-copy-label">ORIGINAL</p>
        <div>
          <p class="continuation-title">${escapeHtml(invoiceTypeLabel)} Nº ${escapeHtml(pointAndNumber)}</p>
          <p class="continuation-meta">${displayValue(customerName)} · CAE ${displayValue(sale.arca_cae)}</p>
        </div>
        <div class="continuation-page">Pág. ${page.pageNumber}/${page.totalPages}</div>
      </header>
  `;
  const renderCustomerDetails = (): string => `
      <section class="detail-block">
        <div class="block-title">Datos del receptor</div>
        <div class="detail-grid">
          <div class="detail-cell">
            <span class="detail-label">Cliente</span>
            <span class="detail-value">${displayValue(customerName)}</span>
          </div>
          <div class="detail-cell">
            <span class="detail-label">${sale.receiverDocument?.type ?? "Documento"}</span>
            <span class="detail-value">${displayValue(sale.receiverDocument?.number ?? sale.customer.cuit)}</span>
          </div>
          <div class="detail-cell">
            <span class="detail-label">Condición frente al IVA</span>
            <span class="detail-value">${displayValue(customerTaxCondition)}</span>
          </div>
          <div class="detail-cell">
            <span class="detail-label">Domicilio comercial</span>
            <span class="detail-value">${displayValue(customerAddress)}</span>
          </div>
          <div class="detail-cell">
            <span class="detail-label">Condición de venta</span>
            <span class="detail-value">${escapeHtml(paymentConditionLabel)}</span>
          </div>
          <div class="detail-cell">
            <span class="detail-label">Vendedor</span>
            <span class="detail-value">${displayValue(sale.seller?.name ?? sale.seller?.email, "No informado")}</span>
          </div>
          <div class="detail-cell">
            <span class="detail-label">Remito</span>
            <span class="detail-value">${displayValue(sale.remittance_number)}</span>
          </div>
          <div class="detail-cell">
            <span class="detail-label">Estado fiscal</span>
            <span class="detail-value">Autorizada</span>
          </div>
        </div>
      </section>
  `;
  const renderSummary = (): string => `
      <div class="summary-layout">
        <section class="summary-card">
          <div class="block-title">Datos de la operación</div>
          <div class="summary-body">
            <div class="summary-row"><span class="summary-label">CAE</span><strong>${displayValue(sale.arca_cae)}</strong></div>
            <div class="summary-row"><span class="summary-label">Vencimiento CAE</span><strong>${sale.arca_cae_expires_at ? formatDateOnly(sale.arca_cae_expires_at) : "—"}</strong></div>
            <div class="summary-row"><span class="summary-label">Autorizada el</span><strong>${sale.arca_authorized_at ? formatDateOnly(sale.arca_authorized_at) : "—"}</strong></div>
            <div class="summary-row"><span class="summary-label">Punto y número</span><strong>${escapeHtml(pointAndNumber)}</strong></div>
            <div class="summary-row"><span class="summary-label">Condición de venta</span><strong>${escapeHtml(paymentConditionLabel)}</strong></div>
            <div class="summary-row"><span class="summary-label">QR fiscal</span><strong>Disponible</strong></div>
            ${
              sale.observations
                ? `
            <div class="summary-notes">
              <p class="summary-notes-title">Observaciones</p>
              <p class="summary-notes-copy">${displayValue(sale.observations)}</p>
            </div>
            `
                : ""
            }
          </div>
        </section>

        <section class="summary-card">
          <div class="block-title">Totales</div>
          <div class="summary-body">
            <table class="totals-table">
              <tbody>
                <tr>
                  <td>${sale.shippingAmount ? "Productos (neto)" : "Importe neto gravado"}</td>
                  <td class="cell-right">${formatCurrency(truncateMoney(fiscalSummaryAmounts.taxableBase - (sale.shippingAmount ?? 0)), displayCurrency)}</td>
                </tr>
                ${generateShippingRow(sale.shippingAmount ?? 0, displayCurrency)}
                ${
                  fiscalSummaryAmounts.hasExemptAmount
                    ? `
                <tr>
                  <td>Importe exento</td>
                  <td class="cell-right">${formatCurrency(fiscalSummaryAmounts.exemptBase, displayCurrency)}</td>
                </tr>
                `
                    : ""
                }
                ${
                  sale.global_discount_amount && sale.global_discount_amount > 0
                    ? `
                <tr>
                  <td>Bonificación global</td>
                  <td class="cell-right">-${formatCurrency(sale.global_discount_amount, displayCurrency)}</td>
                </tr>
                `
                    : ""
                }
                ${generateTaxesRows(
                  sale,
                  displayCurrency,
                  fiscalSummaryAmounts.hasExemptAmount
                )}
                <tr>
                  <td>Importe total</td>
                  <td class="cell-right">${formatCurrency(sale.total_amount, displayCurrency)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
  `;
  const renderFooter = (page: FiscalInvoicePage): string => `
      <footer class="footer-bar">
        <div class="footer-qr">
          ${
            page.isLastPage
              ? `
          <img src="${qrDataUrl}" alt="QR fiscal ARCA" />
          <div class="footer-qr-copy">
            <p class="footer-qr-brand">ARCA</p>
            <p class="footer-qr-caption">Comprobante autorizado</p>
            <p class="footer-note">Escaneá el QR para validar este comprobante en ARCA.</p>
          </div>
          `
              : `
          <div class="footer-qr-copy">
            <p class="footer-qr-caption">Continúa en la página siguiente</p>
            <p class="footer-note">Los totales y el QR fiscal se incluyen al final del comprobante.</p>
          </div>
          `
          }
        </div>

        <div class="footer-center">
          <p class="footer-page">Pág. ${page.pageNumber}/${page.totalPages}</p>
          <p class="footer-copy">Conservá el CAE y el QR fiscal para su validación.</p>
        </div>

        <div class="footer-right">
          <p class="footer-right-row">CAE Nº: <strong>${displayValue(sale.arca_cae)}</strong></p>
          <p class="footer-right-row">Fecha de Vto. de CAE: <strong>${sale.arca_cae_expires_at ? formatDateOnly(sale.arca_cae_expires_at) : "—"}</strong></p>
        </div>
      </footer>
  `;
  const renderInvoicePage = (page: FiscalInvoicePage): string => `
  <div class="document-copy" data-pagination-group="invoice">
    <div class="sheet">
      ${issuerLogoUrl ? `<img src="${escapeHtml(issuerLogoUrl)}" alt="" aria-hidden="true" class="watermark" />` : ""}
      ${page.isFirstPage ? renderFullHeader() : renderContinuationHeader(page)}
      ${page.isFirstPage ? renderCustomerDetails() : ""}
      ${generateInvoiceItemsTable(page, displayCurrency)}
      ${page.isLastPage ? renderSummary() : ""}
      ${renderFooter(page)}
    </div>
  </div>
  `;
  const renderCommercialPreventaPage = (page: FiscalInvoicePage): string => `
  <div class="document-copy" data-pagination-group="commercial">
    <div class="sheet">
      ${issuerLogoUrl ? `<img src="${escapeHtml(issuerLogoUrl)}" alt="" aria-hidden="true" class="watermark" />` : ""}
      <header class="continuation-header">
        <p class="invoice-copy-label">ORIGINAL</p>
        <div>
          <p class="continuation-title">Detalle comercial de la preventa</p>
          <p class="continuation-meta">Comprobante fiscal asociado: ${escapeHtml(invoiceTypeLabel)} Nº ${escapeHtml(pointAndNumber)}</p>
        </div>
        <div class="continuation-page">Anexo ${page.pageNumber}/${page.totalPages}</div>
      </header>
      ${generateInvoiceItemsTable(page, displayCurrency, {
        title: page.isFirstPage
          ? "Detalle comercial de la preventa"
          : `Detalle comercial de la preventa - continuación ${page.pageNumber}`,
        description: `Productos correspondientes a la venta interna #${commercialPreventaDetail?.saleNumber ?? "—"}. Este detalle es informativo y no modifica el comprobante ARCA de anticipo.`,
      })}
      <footer class="commercial-footer">
        <p>Este anexo detalla los productos comprometidos en la preventa. El comprobante fiscal autorizado por ARCA registra el anticipo de producción.</p>
        <p>Factura asociada: ${escapeHtml(pointAndNumber)} · CAE ${displayValue(sale.arca_cae)}</p>
      </footer>
    </div>
  </div>
  `;

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(invoiceTypeLabel)} ${displayValue(sale.invoice_number, "sin-numero")}</title>
  <style>
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      color: #111827;
      background: #ffffff;
      font-family: "Arial", "Helvetica", sans-serif;
      font-size: 11px;
      line-height: 1.3;
    }
    .document-copy {
      width: 210mm;
      height: 297mm;
      padding: 5mm;
      background: #ffffff;
      page-break-after: always;
      break-inside: avoid;
    }
    .document-copy:last-child {
      page-break-after: auto;
    }
    .sheet {
      position: relative;
      height: 287mm;
      border: 1px solid #4b5563;
      padding: 5mm 6mm 6mm;
      background: #ffffff;
      display: flex;
      flex-direction: column;
    }
    .sheet > * {
      position: relative;
      z-index: 1;
      flex-shrink: 0;
    }
    .invoice-copy-label {
      margin: 0 0 4px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.08em;
    }
    .watermark {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 140mm;
      max-height: 100mm;
      transform: translate(-50%, -42%);
      object-fit: contain;
      opacity: 0.05;
      filter: grayscale(100%);
      z-index: 0;
    }
    .invoice-header {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      border: 1px solid #4b5563;
      background: #ffffff;
    }
    .issuer-panel,
    .letter-panel {
      min-height: 30mm;
    }
    .issuer-panel {
      padding: 7px 9px;
      border-right: 1px solid #4b5563;
    }
    .issuer-brand {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      margin-bottom: 6px;
    }
    .issuer-logo {
      width: 27mm;
      max-height: 13mm;
      object-fit: contain;
      object-position: left center;
      flex-shrink: 0;
    }
    .issuer-name {
      margin: 0;
      font-size: 17px;
      font-weight: 700;
      line-height: 1.12;
    }
    .issuer-subtitle {
      margin: 2px 0 0;
      color: #374151;
      font-size: 11px;
      font-style: italic;
    }
    .issuer-meta {
      display: grid;
      gap: 2px;
      font-size: 10px;
    }
    .meta-line {
      display: flex;
      gap: 6px;
      align-items: flex-start;
    }
    .meta-key {
      min-width: 94px;
      color: #4b5563;
    }
    .meta-value {
      font-weight: 600;
    }
    .letter-panel {
      display: flex;
      justify-content: center;
      align-items: center;
      padding: 5px 8px;
    }
    .letter-box {
      width: 34mm;
      height: 23mm;
      border: 1px solid #4b5563;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
    }
    .letter-value {
      font-size: 25px;
      font-weight: 700;
      line-height: 1;
    }
            .letter-code {
      margin-top: 4px;
      font-size: 10px;
      font-weight: 700;
    }
    .voucher-panel {
      display: grid;
      grid-column: 1 / -1;
      grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
      gap: 10px;
      align-items: start;
      min-height: 28mm;
      padding: 7px 9px;
      border-top: 1px solid #4b5563;
    }
    .voucher-title-block {
      min-width: 0;
    }
    .voucher-heading {
      margin: 0 0 4px;
      font-size: 18px;
      font-weight: 700;
      text-transform: uppercase;
      line-height: 1.05;
    }
    .voucher-number {
      margin: 0 0 6px;
      font-size: 12px;
      font-weight: 700;
    }
    .voucher-legend {
      margin: 0;
      font-size: 9px;
      font-weight: 700;
      line-height: 1.2;
      text-transform: uppercase;
    }
    .voucher-grid {
      display: grid;
      gap: 2px;
    }
    .voucher-row {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      border-bottom: 1px solid #d1d5db;
      padding-bottom: 2px;
    }
    .voucher-row span {
      color: #4b5563;
    }
    .detail-block {
      margin-top: 5px;
      border: 1px solid #4b5563;
    }
    .block-title {
      padding: 3px 6px;
      border-bottom: 1px solid #4b5563;
      background: #ececec;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .detail-grid {
      display: grid;
      grid-template-columns: 1.2fr 0.8fr 0.8fr 1.2fr;
    }
    .detail-cell {
      min-height: 26px;
      padding: 4px 6px;
      border-right: 1px solid #d1d5db;
      border-bottom: 1px solid #e5e7eb;
    }
    .detail-cell:nth-child(4n) {
      border-right: none;
    }
    .detail-label {
      display: block;
      margin-bottom: 1px;
      color: #4b5563;
      font-size: 9px;
    }
    .detail-value {
      display: block;
      font-weight: 700;
      word-break: break-word;
    }
    .table-wrap {
      border-top: none;
      break-inside: avoid;
    }
    .detail-table-block {
      margin-top: 5px;
      border: 1px solid #4b5563;
      break-inside: avoid;
    }
    .table-note {
      margin: 0;
      padding: 4px 6px;
      border-bottom: 1px solid #d1d5db;
      color: #4b5563;
      background: #f9fafb;
      font-size: 9px;
      line-height: 1.3;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    thead {
      background: #e5e7eb;
    }
    th,
    td {
      padding: 4px 5px;
      border-right: 1px solid #d1d5db;
      border-bottom: 1px solid #e5e7eb;
      vertical-align: top;
      font-size: 9.5px;
    }
    th {
      font-size: 9.5px;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      color: #111827;
      text-align: left;
      font-weight: 700;
    }
    th:last-child,
    td:last-child {
      border-right: none;
    }
    tbody tr:last-child td {
      border-bottom: none;
    }
    .cell-right { text-align: right; }
    .cell-center { text-align: center; }
    .cell-code {
      font-family: "Courier New", monospace;
      font-size: 10px;
      white-space: nowrap;
    }
    .item-name {
      font-weight: 700;
    }
    .item-secondary {
      margin-top: 1px;
      color: #6b7280;
    }
    .cell-amount {
      font-weight: 700;
    }
    .summary-layout {
      display: grid;
      grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
      gap: 6px;
      margin-top: 6px;
      align-items: stretch;
    }
    .summary-card {
      border: 1px solid #4b5563;
    }
    .summary-body {
      padding: 6px 7px;
    }
    .summary-row {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      padding: 3px 0;
      border-bottom: 1px solid #e5e7eb;
    }
    .summary-row:last-child {
      border-bottom: none;
    }
    .summary-label {
      color: #4b5563;
    }
    .summary-notes {
      margin-top: 8px;
      padding-top: 7px;
      border-top: 1px solid #d1d5db;
    }
    .summary-notes-title {
      margin: 0 0 3px;
      font-size: 10px;
      color: #4b5563;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .summary-notes-copy {
      margin: 0;
      color: #374151;
      font-size: 10px;
      white-space: pre-wrap;
    }
    .totals-table td {
      padding: 5px 0;
      border-bottom: 1px solid #e5e7eb;
      font-size: 11px;
    }
    .totals-table tr:last-child td {
      padding-top: 8px;
      border-bottom: none;
      font-size: 15px;
      font-weight: 700;
    }
    .totals-table td:first-child {
      color: #374151;
    }
    .footer-bar {
      display: grid;
      grid-template-columns: 58mm 1fr 74mm;
      gap: 8px;
      align-items: end;
      margin-top: auto;
      padding-top: 7px;
      break-inside: avoid;
    }
    .continuation-header {
      display: block;
      border: 1px solid #4b5563;
      padding: 6px 8px;
      font-size: 10px;
    }
    .continuation-header > div:first-of-type {
      margin-right: 24mm;
    }
    .continuation-header > .continuation-page {
      position: absolute;
      top: 6px;
      right: 8px;
    }
    .continuation-title {
      margin: 0;
      font-size: 14px;
      font-weight: 700;
      text-transform: uppercase;
    }
    .continuation-meta {
      margin: 2px 0 0;
      color: #4b5563;
    }
    .continuation-page {
      font-weight: 700;
      white-space: nowrap;
    }
    .footer-qr {
      display: flex;
      gap: 8px;
      align-items: flex-end;
    }
    .footer-qr img {
      width: 28mm;
      height: 28mm;
      border: 1px solid #d1d5db;
      padding: 2mm;
      background: #ffffff;
    }
    .footer-qr-copy {
      min-width: 0;
    }
    .footer-qr-brand {
      margin: 0;
      font-size: 19px;
      font-weight: 700;
      line-height: 1;
    }
    .footer-qr-caption {
      margin: 4px 0 0;
      font-size: 11px;
      font-weight: 700;
    }
    .footer-note {
      margin: 4px 0 0;
      color: #6b7280;
      font-size: 9px;
      line-height: 1.25;
    }
    .footer-center {
      padding-bottom: 2px;
      text-align: center;
    }
    .footer-page {
      margin: 0;
      font-size: 14px;
      font-weight: 700;
    }
    .footer-copy {
      margin: 4px 0 0;
      color: #4b5563;
      font-size: 9px;
      line-height: 1.3;
    }
    .footer-right {
      padding-bottom: 2px;
      text-align: right;
    }
    .footer-right-row {
      margin: 0 0 4px;
      font-size: 11px;
    }
    .footer-right-row strong {
      font-size: 12px;
      font-weight: 700;
    }
    .commercial-footer {
      margin-top: auto;
      padding-top: 7px;
      border-top: 1px solid #4b5563;
      color: #4b5563;
      font-size: 9px;
      line-height: 1.35;
    }
    .commercial-footer p {
      margin: 0 0 3px;
    }
  </style>
</head>
<body data-invoice-duplicate="${params.printDuplicate}">
  <template data-pagination-template="invoice">${renderInvoicePage(continuationPage)}</template>
  ${commercialPreventaDetail?.items.length ? `<template data-pagination-template="commercial">${renderCommercialPreventaPage(continuationPage)}</template>` : ""}
  ${renderInvoicePage(invoicePage)}
  ${commercialPreventaDetail?.items.length ? renderCommercialPreventaPage({ ...invoicePage, items: commercialPreventaDetail.items }) : ""}
</body>
</html>
  `;
}

async function buildAuthorizedSaleInvoiceHtml(params: {
  orgSlug: string;
  saleId: string;
}): Promise<PrintableFiscalInvoice> {
  const [sale, organization, orderQuotePaymentCondition, orgSettings] =
    await Promise.all([
      getSalesOrderById(params.orgSlug, params.saleId),
      getOrganizationBySlug(params.orgSlug),
      getOrderQuotePaymentConditionBySaleId(params.orgSlug, params.saleId),
      getOrgSettings(params.orgSlug),
    ]);

  if (!sale) {
    throw new ArcaValidationError("Venta no encontrada.");
  }

  if (!organization) {
    throw new ArcaValidationError("Organización no encontrada.");
  }

  const commercialPreventaDetail =
    sale.document_type === "ADVANCE" && sale.parent_sales_order_id
      ? await getSalesOrderById(params.orgSlug, sale.parent_sales_order_id)
      : null;

  const arcaSettings = await getOrganizationArcaSettingsByOrganizationId(
    organization.id
  );

  const html = await generateFiscalInvoiceHtml({
    sale,
    organization,
    branding: {
      issuerBusinessName: arcaSettings?.issuer_business_name ?? null,
      issuerLogoUrl: arcaSettings?.issuer_logo_data_url ?? null,
      issuerLegalAddress: arcaSettings?.issuer_legal_address ?? null,
    },
    commercialPreventaDetail: commercialPreventaDetail?.items.length
      ? {
          saleNumber: commercialPreventaDetail.sale_number,
          items: commercialPreventaDetail.items,
        }
      : null,
    orderQuotePaymentCondition,
    printDuplicate: orgSettings.invoice_print_duplicate,
  });
  const filename = `Factura_${sanitizeFilenamePart(
    sale.invoice_number ?? String(sale.sale_number ?? sale.id)
  )}.pdf`;

  return {
    filename,
    html,
  };
}

export async function generateAuthorizedSaleInvoicePdf(params: {
  orgSlug: string;
  saleId: string;
}): Promise<PrintableFiscalInvoice> {
  const invoice = await buildAuthorizedSaleInvoiceHtml(params);
  return { ...invoice, html: await paginateFiscalInvoiceHtml(invoice.html) };
}

export async function generateAuthorizedSaleInvoicePdfDocument(params: {
  orgSlug: string;
  saleId: string;
}): Promise<PrintableFiscalInvoiceDocument> {
  const printableInvoice = await buildAuthorizedSaleInvoiceHtml(params);
  const document = await renderHtmlToPdfDocument(printableInvoice.html);

  return {
    ...printableInvoice,
    ...document,
  };
}
