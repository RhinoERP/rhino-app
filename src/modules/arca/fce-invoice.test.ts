import { describe, expect, it } from "vitest";
import {
  getArcaCbteTipo,
  getInvoiceTypeLetter,
  INVOICE_TYPE_OPTIONS,
  isArcaSupportedInvoiceType,
} from "@/modules/sales/invoice-type-utils";
import { buildFceInvoiceFields } from "./fce-invoice";

const valid = {
  invoiceType: "FACTURA_CREDITO_MIPYME_A" as const,
  enabled: true,
  cbu: "1234567890123456789012",
  transferOption: "SCA",
  receiverDocumentType: 80,
  expirationDate: "2026-12-31",
  issueDate: 20_261_221,
};

describe("FCE MiPyME WSFE request", () => {
  it("maps the two fiscal voucher series without changing their letter", () => {
    expect(getArcaCbteTipo("FACTURA_CREDITO_MIPYME_A")).toBe(201);
    expect(getArcaCbteTipo("FACTURA_CREDITO_MIPYME_B")).toBe(206);
    expect(getInvoiceTypeLetter("FACTURA_CREDITO_MIPYME_A")).toBe("A");
    expect(getInvoiceTypeLetter("FACTURA_CREDITO_MIPYME_B")).toBe("B");
    expect(isArcaSupportedInvoiceType("FACTURA_CREDITO_MIPYME_A")).toBe(true);
    expect(INVOICE_TYPE_OPTIONS.map(({ value }) => value)).toEqual(
      expect.arrayContaining([
        "FACTURA_CREDITO_MIPYME_A",
        "FACTURA_CREDITO_MIPYME_B",
      ])
    );
  });
  it("adds the payment date, issuer CBU and transfer option", () => {
    expect(buildFceInvoiceFields(valid)).toEqual({
      FchVtoPago: 20_261_231,
      Opcionales: [
        { Id: 2101, Valor: valid.cbu },
        { Id: 27, Valor: "SCA" },
      ],
    });
    expect(
      buildFceInvoiceFields({
        ...valid,
        invoiceType: "FACTURA_CREDITO_MIPYME_B",
        transferOption: "ADC",
      })?.Opcionales[1]
    ).toEqual({ Id: 27, Valor: "ADC" });
  });

  it("does not alter ordinary invoice requests", () => {
    expect(
      buildFceInvoiceFields({ ...valid, invoiceType: "FACTURA_A" })
    ).toBeNull();
  });

  it.each([
    [{ enabled: false }, "habilitada"],
    [{ cbu: "123" }, "CBU"],
    [{ receiverDocumentType: 96 }, "CUIT"],
    [{ transferOption: null }, "circulación"],
    [{ expirationDate: null }, "vencimiento"],
    [{ expirationDate: "2026-02-30" }, "no es válida"],
    [{ expirationDate: "2026-12-20" }, "anterior"],
  ])("rejects incomplete fiscal data %j", (overrides, message) => {
    expect(() => buildFceInvoiceFields({ ...valid, ...overrides })).toThrow(
      message
    );
  });
});
