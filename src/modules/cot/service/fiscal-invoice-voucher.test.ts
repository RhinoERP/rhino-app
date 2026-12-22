import { describe, expect, it } from "vitest";
import {
  type CotFiscalInvoiceCandidate,
  selectCotFiscalInvoiceVoucher,
} from "./fiscal-invoice-voucher";

const authorized: CotFiscalInvoiceCandidate = {
  document_type: "STANDARD",
  invoice_type: "FACTURA_A",
  status: "DISPATCH",
  arca_status: "authorized",
  arca_voucher_type_code: 1,
  arca_point_of_sale: 3,
  arca_voucher_number: 184,
};

describe("selección de facturas COT para la política de Souverain", () => {
  it("toma el código AFIP, punto de venta y número de una factura A autorizada", () => {
    expect(selectCotFiscalInvoiceVoucher(authorized)).toEqual({
      state: "INCLUDED",
      voucher: {
        voucherType: "001",
        pointOfSale: "00003",
        voucherNumber: "00000184",
        voucherUniqueCode: "0010000300000184",
      },
    });
  });

  it.each([
    [6, "006"],
    [201, "201"],
    [206, "206"],
    [211, "211"],
  ])("reconoce el tipo fiscal %i (%s) para el TXT", (code, expectedType) => {
    const result = selectCotFiscalInvoiceVoucher({
      ...authorized,
      arca_voucher_type_code: code,
    });
    expect(result.state).toBe("INCLUDED");
    if (result.state === "INCLUDED") {
      expect(result.voucher.voucherType).toBe(expectedType);
    }
  });

  it.each([
    { document_type: "ADVANCE" },
    { invoice_type: "NOTA_DE_VENTA" },
    { status: "CANCELLED" },
    { arca_status: "not_requested" },
    { arca_voucher_type_code: 51 },
    { arca_voucher_type_code: 91 },
    { arca_voucher_type_code: 94 },
    { arca_voucher_type_code: null },
  ])("no incorpora comprobantes fuera de la política: %j", (override) => {
    expect(
      selectCotFiscalInvoiceVoucher({ ...authorized, ...override })
    ).toEqual({
      state: "EXCLUDED",
    });
  });

  it.each([
    { arca_point_of_sale: null },
    { arca_point_of_sale: 100_000 },
    { arca_voucher_number: 0 },
    { arca_voucher_number: 100_000_000 },
  ])("bloquea una factura fiscal incompleta: %j", (override) => {
    expect(
      selectCotFiscalInvoiceVoucher({ ...authorized, ...override })
    ).toEqual({
      state: "BLOCKED",
      reason: "MISSING_VOUCHER_IDENTIFICATION",
    });
  });
});
