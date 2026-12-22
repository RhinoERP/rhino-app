import { truncateMoney } from "@/lib/decimal";
import { isFceInvoiceType } from "@/modules/sales/invoice-type-utils";
import type { Database } from "@/types/supabase";
import { ArcaValidationError } from "./errors";
import type { FceNoteMode } from "./fce-note-policy";
import { readAuthorizedFiscalCurrency } from "./fiscal-currency";
import { buildArcaReceiverDocument } from "./receiver-document";
import { mapCustomerTaxConditionToArcaReceiverVatConditionId } from "./receiver-tax-conditions";
import {
  ARCA_TAX_CODE_METADATA,
  type ArcaTaxCode,
  normalizeArcaTaxCode,
} from "./tax-codes";

type InvoiceType = Database["public"]["Enums"]["invoice_type"];

export type ArcaCreditNoteInvoiceType =
  | "FACTURA_A"
  | "FACTURA_A_RETENCION"
  | "FACTURA_B"
  | "FACTURA_C"
  | "FACTURA_CREDITO_MIPYME_A"
  | "FACTURA_CREDITO_MIPYME_B";

export type ArcaCreditNoteLoadedTax = {
  id: string;
  taxId: string | null;
  name: string;
  rate: number;
  taxAmount: number;
  baseAmount: number;
  taxCodeSnapshot: string | null;
  currentTaxCode?: string | null;
};

export type ArcaCreditNoteLoadedSale = {
  id: string;
  saleDate: string;
  invoiceType: InvoiceType;
  totalAmount: number;
  isVatExempt?: boolean;
  arcaPointOfSale: number;
  arcaVoucherNumber: number;
  arcaVoucherTypeCode: number;
  arcaRequestJson?: unknown;
  receiverDocument?: Parameters<
    typeof buildArcaReceiverDocument
  >[0]["receiverDocument"];
  customer: {
    cuit: string | null;
    taxCondition: string | null;
  };
  taxes: ArcaCreditNoteLoadedTax[];
};

export type ArcaCreditNoteLoadedCreditNote = {
  id: string;
  amount: number;
  invoiceType: InvoiceType;
  taxes?: ArcaCreditNoteLoadedTax[];
  useExplicitTaxes?: boolean;
  sourceDocuments?: ArcaCreditNoteLoadedSourceDocument[];
};

export type ArcaCreditNoteLoadedSourceDocument = {
  id: string;
  salesOrderId: string | null;
  appliedAmount: number;
  invoiceType: InvoiceType | null;
  invoiceNumber: string | null;
  arcaStatus: string | null;
  arcaPointOfSale: number | null;
  arcaVoucherNumber: number | null;
  arcaVoucherTypeCode: number | null;
  arcaVoucherDate: string | null;
};

export type ArcaCreditNoteVoucherRequestContext = {
  creditNote: ArcaCreditNoteLoadedCreditNote;
  sale: ArcaCreditNoteLoadedSale;
  pointOfSale: number;
  cbteFch?: number;
  associatedVoucherDate?: number;
  issuerCuit?: string;
  fceMode?: FceNoteMode;
};

export type ArcaCreditNoteVoucherRequest = {
  Concepto: number;
  DocTipo: number;
  DocNro: number;
  CondicionIVAReceptorId: number;
  CbteFch: number;
  ImpTotal: number;
  ImpTotConc: number;
  ImpNeto: number;
  ImpOpEx: number;
  ImpIVA: number;
  ImpTrib: number;
  MonId: string;
  MonCotiz: number;
  CanMisMonExt?: "S";
  PtoVta: number;
  CbteTipo: number;
  CbteDesde?: number;
  CbteHasta?: number;
  CbtesAsoc: Array<{
    Tipo: number;
    PtoVta: number;
    Nro: number;
    CbteFch: number;
    Cuit?: number;
  }>;
  Opcionales?: Array<{ Id: number; Valor: "S" | "N" }>;
  Iva?: Array<{
    Id: number;
    BaseImp: number;
    Importe: number;
  }>;
  Tributos?: Array<{
    Id: number;
    Desc: string;
    BaseImp: number;
    Alic: number;
    Importe: number;
  }>;
};

type ClassifiedSaleTax = ArcaCreditNoteLoadedTax & {
  resolvedCode: ArcaTaxCode;
  classification: {
    kind: "iva" | "tributo";
    arcaId: number;
  };
};

const ARCA_CREDIT_NOTE_VOUCHER_TYPE_MAP: Record<
  ArcaCreditNoteInvoiceType,
  number
> = {
  FACTURA_A: 3,
  FACTURA_A_RETENCION: 53,
  FACTURA_B: 8,
  FACTURA_C: 13,
  FACTURA_CREDITO_MIPYME_A: 203,
  FACTURA_CREDITO_MIPYME_B: 208,
};
const ARCA_DEBIT_NOTE_VOUCHER_TYPE_MAP: Record<
  ArcaCreditNoteInvoiceType,
  number
> = {
  FACTURA_A: 2,
  FACTURA_A_RETENCION: 52,
  FACTURA_B: 7,
  FACTURA_C: 12,
  FACTURA_CREDITO_MIPYME_A: 202,
  FACTURA_CREDITO_MIPYME_B: 207,
};
const ARCA_COMPACT_DATE_REGEX = /^\d{8}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const CUIT_REGEX = /^\d{11}$/;

function getCurrentArcaDateNumber(): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  if (!(year && month && day)) {
    throw new ArcaValidationError(
      "No se pudo derivar la fecha fiscal de emisión para ARCA."
    );
  }

  return Number(`${year}${month}${day}`);
}

function sanitizeCode(value: string | null | undefined): string | null {
  const normalized = value?.trim().toUpperCase();
  return normalized ? normalized : null;
}

export function mapInvoiceTypeToArcaCreditNoteVoucherType(
  invoiceType: InvoiceType
): number {
  if (
    invoiceType === "FACTURA_A" ||
    invoiceType === "FACTURA_A_RETENCION" ||
    invoiceType === "FACTURA_B" ||
    invoiceType === "FACTURA_C" ||
    invoiceType === "FACTURA_CREDITO_MIPYME_A" ||
    invoiceType === "FACTURA_CREDITO_MIPYME_B"
  ) {
    return ARCA_CREDIT_NOTE_VOUCHER_TYPE_MAP[invoiceType];
  }

  throw new ArcaValidationError(
    `El tipo de comprobante ${invoiceType} todavía no está soportado para emitir notas de crédito ARCA.`
  );
}

export function mapInvoiceTypeToArcaDebitNoteVoucherType(
  invoiceType: InvoiceType
): number {
  if (
    invoiceType === "FACTURA_A" ||
    invoiceType === "FACTURA_A_RETENCION" ||
    invoiceType === "FACTURA_B" ||
    invoiceType === "FACTURA_C" ||
    invoiceType === "FACTURA_CREDITO_MIPYME_A" ||
    invoiceType === "FACTURA_CREDITO_MIPYME_B"
  ) {
    return ARCA_DEBIT_NOTE_VOUCHER_TYPE_MAP[invoiceType];
  }

  throw new ArcaValidationError(
    `El tipo de comprobante ${invoiceType} todavía no está soportado para emitir notas de débito ARCA.`
  );
}

function resolveTaxCode(tax: ArcaCreditNoteLoadedTax): ArcaTaxCode {
  const snapshotCode = sanitizeCode(tax.taxCodeSnapshot);
  const currentCode = sanitizeCode(tax.currentTaxCode);

  const resolvedSnapshotCode = snapshotCode
    ? normalizeArcaTaxCode(snapshotCode)
    : null;
  if (resolvedSnapshotCode) {
    return resolvedSnapshotCode;
  }

  const resolvedCurrentCode = currentCode
    ? normalizeArcaTaxCode(currentCode)
    : null;
  if (resolvedCurrentCode) {
    return resolvedCurrentCode;
  }

  throw new ArcaValidationError(
    `El impuesto "${tax.name}" no tiene un código fiscal reconocido para ARCA.`
  );
}

function classifySaleTaxes(sale: ArcaCreditNoteLoadedSale): {
  ivaTaxes: ClassifiedSaleTax[];
  tributeTaxes: ClassifiedSaleTax[];
} {
  return classifyTaxes(sale.taxes);
}

function classifyTaxes(taxes: ArcaCreditNoteLoadedTax[]): {
  ivaTaxes: ClassifiedSaleTax[];
  tributeTaxes: ClassifiedSaleTax[];
} {
  const classifiedTaxes = taxes.map((tax) => {
    const resolvedCode = resolveTaxCode(tax);
    const metadata = ARCA_TAX_CODE_METADATA[resolvedCode];

    return {
      ...tax,
      resolvedCode,
      classification: {
        kind: metadata.kind,
        arcaId: metadata.arcaId,
      },
    };
  });

  const ivaTaxes = classifiedTaxes.filter(
    (tax) => tax.classification.kind === "iva"
  );
  const tributeTaxes = classifiedTaxes.filter(
    (tax) => tax.classification.kind === "tributo"
  );

  return { ivaTaxes, tributeTaxes };
}

function extractAssociatedVoucherDateFromRequest(
  value: unknown
): number | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const maybeRequest = value as {
    wsfeRequest?: { CbteFch?: unknown };
  };
  const cbteFch = maybeRequest.wsfeRequest?.CbteFch;

  if (typeof cbteFch === "number" && Number.isInteger(cbteFch)) {
    return cbteFch;
  }

  if (typeof cbteFch === "string" && ARCA_COMPACT_DATE_REGEX.test(cbteFch)) {
    return Number(cbteFch);
  }

  return null;
}

function formatDateToArcaDateNumber(value: string): number {
  const dateOnly = value.includes("T") ? value.slice(0, 10) : value;

  if (!ISO_DATE_REGEX.test(dateOnly)) {
    throw new ArcaValidationError(
      "La venta original no tiene una fecha válida para asociar el comprobante fiscal."
    );
  }

  return Number(dateOnly.replaceAll("-", ""));
}

export function resolveAssociatedVoucherDate(
  sale: ArcaCreditNoteLoadedSale
): number {
  return (
    extractAssociatedVoucherDateFromRequest(sale.arcaRequestJson) ??
    formatDateToArcaDateNumber(sale.saleDate)
  );
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: supports legacy prorated and itemized fiscal NC paths.
function buildCreditNoteAmounts(params: {
  creditNote: ArcaCreditNoteLoadedCreditNote;
  sale: ArcaCreditNoteLoadedSale;
}): Pick<
  ArcaCreditNoteVoucherRequest,
  "ImpNeto" | "ImpOpEx" | "ImpIVA" | "ImpTrib" | "Iva" | "Tributos"
> {
  const creditNoteAmount = truncateMoney(params.creditNote.amount);
  const creditNoteTaxes = params.creditNote.taxes ?? [];
  const isVatExempt = Boolean(params.sale.isVatExempt);

  if (params.creditNote.useExplicitTaxes || creditNoteTaxes.length > 0) {
    const { ivaTaxes: itemizedIvaTaxes, tributeTaxes: itemizedTributeTaxes } =
      classifyTaxes(creditNoteTaxes);

    if (isVatExempt && itemizedIvaTaxes.length > 0) {
      throw new ArcaValidationError(
        "La nota de crédito corresponde a una operación exenta de IVA y no puede informar IVA."
      );
    }

    const ivaAmount = truncateMoney(
      itemizedIvaTaxes.reduce((total, tax) => total + tax.taxAmount, 0)
    );
    const tributeAmount = truncateMoney(
      itemizedTributeTaxes.reduce((total, tax) => total + tax.taxAmount, 0)
    );
    const exemptAmount = isVatExempt
      ? truncateMoney(creditNoteAmount - tributeAmount)
      : 0;
    const taxableBase = isVatExempt
      ? 0
      : truncateMoney(creditNoteAmount - ivaAmount - tributeAmount);

    if (!Number.isFinite(taxableBase) || taxableBase < 0 || exemptAmount < 0) {
      throw new ArcaValidationError(
        "No se pudo derivar la base imponible fiscal de la nota de crédito."
      );
    }

    return {
      ImpNeto: taxableBase,
      ImpOpEx: exemptAmount,
      ImpIVA: ivaAmount,
      ImpTrib: tributeAmount,
      ...(itemizedIvaTaxes.length > 0
        ? {
            Iva: itemizedIvaTaxes.map((tax) => ({
              Id: tax.classification.arcaId,
              BaseImp: truncateMoney(tax.baseAmount),
              Importe: truncateMoney(tax.taxAmount),
            })),
          }
        : {}),
      ...(itemizedTributeTaxes.length > 0
        ? {
            Tributos: itemizedTributeTaxes.map((tax) => ({
              Id: tax.classification.arcaId,
              Desc: tax.name,
              BaseImp: truncateMoney(tax.baseAmount),
              Alic: truncateMoney(tax.rate),
              Importe: truncateMoney(tax.taxAmount),
            })),
          }
        : {}),
    };
  }

  const saleTotal = truncateMoney(params.sale.totalAmount);

  if (saleTotal <= 0) {
    throw new ArcaValidationError(
      "La venta original no tiene un total válido para calcular importes fiscales."
    );
  }

  if (creditNoteAmount <= 0 || creditNoteAmount > saleTotal + 0.01) {
    throw new ArcaValidationError(
      "La nota de crédito no tiene un importe válido para emitir en ARCA."
    );
  }

  const isTotalCreditNote = Math.abs(creditNoteAmount - saleTotal) <= 0.01;
  const ratio = isTotalCreditNote ? 1 : creditNoteAmount / saleTotal;
  const { ivaTaxes, tributeTaxes } = classifySaleTaxes(params.sale);

  if (isVatExempt && ivaTaxes.length > 0) {
    throw new ArcaValidationError(
      "La nota de crédito corresponde a una operación exenta de IVA y no puede informar IVA."
    );
  }

  const scaledIvaTaxes = ivaTaxes.map((tax) => ({
    ...tax,
    baseAmount: truncateMoney(tax.baseAmount * ratio),
    taxAmount: truncateMoney(tax.taxAmount * ratio),
  }));
  const scaledTributeTaxes = tributeTaxes.map((tax) => ({
    ...tax,
    baseAmount: truncateMoney(tax.baseAmount * ratio),
    taxAmount: truncateMoney(tax.taxAmount * ratio),
  }));

  const ivaAmount = truncateMoney(
    scaledIvaTaxes.reduce((total, tax) => total + tax.taxAmount, 0)
  );
  const tributeAmount = truncateMoney(
    scaledTributeTaxes.reduce((total, tax) => total + tax.taxAmount, 0)
  );
  const exemptAmount = isVatExempt
    ? truncateMoney(creditNoteAmount - tributeAmount)
    : 0;
  const taxableBase = isVatExempt
    ? 0
    : truncateMoney(creditNoteAmount - ivaAmount - tributeAmount);

  if (!Number.isFinite(taxableBase) || taxableBase < 0 || exemptAmount < 0) {
    throw new ArcaValidationError(
      "No se pudo derivar la base imponible fiscal de la nota de crédito."
    );
  }

  // Independently truncated bases can differ from the net obtained by
  // subtracting taxes from the total. Assign that residual to the largest
  // base so the declared net and its VAT breakdown remain consistent.
  if (scaledIvaTaxes.length > 1) {
    // Inputs are already truncated to cents. Serialize those cents before
    // subtraction to avoid losing a cent to binary floating-point cancellation.
    const cents = (amount: number) =>
      Number(amount.toFixed(2).replace(".", ""));
    const baseTotalCents = scaledIvaTaxes.reduce(
      (sum, tax) => sum + cents(tax.baseAmount),
      0
    );
    const residualCents = cents(taxableBase) - baseTotalCents;
    const largest = scaledIvaTaxes.reduce((selected, tax) =>
      tax.baseAmount > selected.baseAmount ? tax : selected
    );
    const reconciledBase = (cents(largest.baseAmount) + residualCents) / 100;
    if (reconciledBase < 0) {
      throw new ArcaValidationError(
        "No se pudieron conciliar las bases imponibles de la nota de crédito."
      );
    }
    largest.baseAmount = reconciledBase;
  }

  return {
    ImpNeto: taxableBase,
    ImpOpEx: exemptAmount,
    ImpIVA: ivaAmount,
    ImpTrib: tributeAmount,
    ...(scaledIvaTaxes.length > 0
      ? {
          Iva: scaledIvaTaxes.map((tax) => ({
            Id: tax.classification.arcaId,
            BaseImp: scaledIvaTaxes.length === 1 ? taxableBase : tax.baseAmount,
            Importe: truncateMoney(tax.taxAmount),
          })),
        }
      : {}),
    ...(scaledTributeTaxes.length > 0
      ? {
          Tributos: scaledTributeTaxes.map((tax) => ({
            Id: tax.classification.arcaId,
            Desc: tax.name,
            BaseImp: truncateMoney(tax.baseAmount),
            Alic: truncateMoney(tax.rate),
            Importe: truncateMoney(tax.taxAmount),
          })),
        }
      : {}),
  };
}

function validateFceNoteContext(
  context: ArcaCreditNoteVoucherRequestContext
): string {
  if (
    context.creditNote.invoiceType !== context.sale.invoiceType ||
    !context.fceMode
  ) {
    throw new ArcaValidationError(
      "La nota FCE necesita una factura de origen coincidente y un estado verificado en el Registro."
    );
  }
  if ((context.creditNote.sourceDocuments?.length ?? 0) > 1) {
    throw new ArcaValidationError(
      "Cada nota FCE debe asociarse a una única factura de crédito electrónica."
    );
  }
  if (
    context.creditNote.sourceDocuments?.some(
      (source) =>
        source.salesOrderId !== context.sale.id ||
        source.arcaVoucherTypeCode !== context.sale.arcaVoucherTypeCode ||
        source.arcaPointOfSale !== context.sale.arcaPointOfSale ||
        source.arcaVoucherNumber !== context.sale.arcaVoucherNumber ||
        (source.invoiceType !== null &&
          source.invoiceType !== context.sale.invoiceType)
    )
  ) {
    throw new ArcaValidationError(
      "La factura asociada a la nota FCE no coincide con su venta de origen."
    );
  }
  const issuerCuit = context.issuerCuit?.replace(/\D/g, "");
  if (!CUIT_REGEX.test(issuerCuit ?? "")) {
    throw new ArcaValidationError(
      "La nota FCE requiere la CUIT del emisor en el comprobante asociado."
    );
  }
  if (
    context.fceMode === "cancellation" &&
    Math.round(context.creditNote.amount * 100) !==
      Math.round(context.sale.totalAmount * 100)
  ) {
    throw new ArcaValidationError(
      "La anulación FCE debe cubrir el importe total de la factura."
    );
  }
  return issuerCuit as string;
}

export function buildArcaCreditNoteVoucherRequest(
  context: ArcaCreditNoteVoucherRequestContext
): ArcaCreditNoteVoucherRequest {
  const isFce = isFceInvoiceType(context.sale.invoiceType);
  const issuerCuit = isFce ? validateFceNoteContext(context) : undefined;
  const voucherTypeCode = mapInvoiceTypeToArcaCreditNoteVoucherType(
    context.creditNote.invoiceType
  );
  const receiverDocument = buildArcaReceiverDocument({
    receiverDocument: context.sale.receiverDocument,
    customerCuit: context.sale.customer.cuit,
    customerTaxCondition: context.sale.customer.taxCondition,
    invoiceType: context.creditNote.invoiceType,
    totalAmount: context.creditNote.amount,
  });
  if (isFce && receiverDocument.documentType !== 80) {
    throw new ArcaValidationError("La nota FCE requiere el CUIT del receptor.");
  }
  const receiverVatConditionId =
    mapCustomerTaxConditionToArcaReceiverVatConditionId(
      context.sale.customer.taxCondition
    );
  const amounts = buildCreditNoteAmounts({
    creditNote: context.creditNote,
    sale: context.sale,
  });
  const sourceDocuments = context.creditNote.sourceDocuments ?? [];
  const fiscalCurrency = readAuthorizedFiscalCurrency(
    context.sale.arcaRequestJson
  );
  const associatedVouchers =
    sourceDocuments.length > 0
      ? sourceDocuments.map((source) => {
          if (
            !(
              source.arcaPointOfSale &&
              source.arcaVoucherNumber &&
              source.arcaVoucherTypeCode
            )
          ) {
            throw new ArcaValidationError(
              "Todas las facturas asociadas a la nota de crédito deben tener comprobante ARCA autorizado."
            );
          }

          return {
            Tipo: source.arcaVoucherTypeCode,
            PtoVta: source.arcaPointOfSale,
            Nro: source.arcaVoucherNumber,
            CbteFch:
              isFce || !source.arcaVoucherDate
                ? (context.associatedVoucherDate ??
                  resolveAssociatedVoucherDate(context.sale))
                : formatDateToArcaDateNumber(source.arcaVoucherDate),
            ...(isFce ? { Cuit: Number(issuerCuit) } : {}),
          };
        })
      : [
          {
            Tipo: context.sale.arcaVoucherTypeCode,
            PtoVta: context.sale.arcaPointOfSale,
            Nro: context.sale.arcaVoucherNumber,
            CbteFch:
              context.associatedVoucherDate ??
              resolveAssociatedVoucherDate(context.sale),
            ...(isFce ? { Cuit: Number(issuerCuit) } : {}),
          },
        ];

  return {
    Concepto: 1,
    DocTipo: receiverDocument.documentType,
    DocNro: receiverDocument.documentNumber,
    CondicionIVAReceptorId: receiverVatConditionId,
    CbteFch: context.cbteFch ?? getCurrentArcaDateNumber(),
    ImpTotal: truncateMoney(context.creditNote.amount),
    ImpTotConc: 0,
    MonId: fiscalCurrency.code,
    MonCotiz: fiscalCurrency.rate ?? 1,
    ...(fiscalCurrency.sameCurrencySettlement
      ? { CanMisMonExt: "S" as const }
      : {}),
    PtoVta: context.pointOfSale,
    CbteTipo: voucherTypeCode,
    CbtesAsoc: associatedVouchers,
    ...(isFce
      ? {
          Opcionales: [
            {
              Id: 22,
              Valor:
                context.fceMode === "cancellation"
                  ? ("S" as const)
                  : ("N" as const),
            },
          ],
        }
      : {}),
    ...amounts,
  };
}

/**
 * Debit and credit notes share receiver, tax and associated-voucher rules.
 * Their only fiscal wire difference is the requested voucher type.
 */
export function buildArcaDebitNoteVoucherRequest(
  context: ArcaCreditNoteVoucherRequestContext
): ArcaCreditNoteVoucherRequest {
  if (
    isFceInvoiceType(context.sale.invoiceType) &&
    context.fceMode === "cancellation"
  ) {
    throw new ArcaValidationError(
      "Una nota de débito FCE no puede anular la factura original."
    );
  }
  const creditNoteRequest = buildArcaCreditNoteVoucherRequest(context);

  return {
    ...creditNoteRequest,
    CbteTipo: mapInvoiceTypeToArcaDebitNoteVoucherType(
      context.creditNote.invoiceType
    ),
  };
}
