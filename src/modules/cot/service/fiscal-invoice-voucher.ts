/**
 * Selects vouchers for the organization-specific FISCAL_INVOICES_ONLY policy.
 * This is Souverain's document workflow, not a determination that the
 * underlying transport is exempt under ARBA's COT regulations.
 *
 * The numeric ARCA voucher code is authoritative: invoice_type alone can
 * describe a sale that was never authorized or identify a different voucher.
 */
export type CotFiscalInvoiceCandidate = {
  document_type: string;
  invoice_type: string;
  status: string;
  arca_status: string;
  arca_voucher_type_code: number | null;
  arca_point_of_sale: number | null;
  arca_voucher_number: number | null;
};

export type CotFiscalInvoiceVoucher = {
  voucherType: "001" | "006" | "201" | "206" | "211";
  pointOfSale: string;
  voucherNumber: string;
  voucherUniqueCode: string;
};

export type CotFiscalInvoiceSelection =
  | { state: "EXCLUDED" }
  | { state: "BLOCKED"; reason: "MISSING_VOUCHER_IDENTIFICATION" }
  | { state: "INCLUDED"; voucher: CotFiscalInvoiceVoucher };

const COT_INVOICE_TYPES = new Map<
  number,
  CotFiscalInvoiceVoucher["voucherType"]
>([
  [1, "001"], // Factura A
  [6, "006"], // Factura B
  [201, "201"], // Factura de Crédito Electrónica MiPyME A
  [206, "206"], // Factura de Crédito Electrónica MiPyME B
  [211, "211"], // Factura de Crédito Electrónica MiPyME C
]);

export function selectCotFiscalInvoiceVoucher(
  invoice: CotFiscalInvoiceCandidate
): CotFiscalInvoiceSelection {
  if (
    invoice.document_type !== "STANDARD" ||
    invoice.invoice_type === "NOTA_DE_VENTA" ||
    invoice.status === "CANCELLED" ||
    invoice.arca_status !== "authorized"
  ) {
    return { state: "EXCLUDED" };
  }

  const voucherType = COT_INVOICE_TYPES.get(
    invoice.arca_voucher_type_code ?? -1
  );
  if (!voucherType) {
    return { state: "EXCLUDED" };
  }

  const pointOfSale = invoice.arca_point_of_sale;
  const voucherNumber = invoice.arca_voucher_number;
  if (
    !Number.isSafeInteger(pointOfSale) ||
    pointOfSale === null ||
    pointOfSale < 1 ||
    pointOfSale > 99_999 ||
    !Number.isSafeInteger(voucherNumber) ||
    voucherNumber === null ||
    voucherNumber < 1 ||
    voucherNumber > 99_999_999
  ) {
    return { state: "BLOCKED", reason: "MISSING_VOUCHER_IDENTIFICATION" };
  }

  const pointOfSaleText = String(pointOfSale).padStart(5, "0");
  const voucherNumberText = String(voucherNumber).padStart(8, "0");
  return {
    state: "INCLUDED",
    voucher: {
      voucherType,
      pointOfSale: pointOfSaleText,
      voucherNumber: voucherNumberText,
      voucherUniqueCode: `${voucherType}${pointOfSaleText}${voucherNumberText}`,
    },
  };
}
