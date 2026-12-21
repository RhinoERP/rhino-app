import { describe, expect, it } from "vitest";
import {
  type ArcaCreditNoteLoadedSale,
  buildArcaCreditNoteVoucherRequest,
  buildArcaDebitNoteVoucherRequest,
  mapInvoiceTypeToArcaDebitNoteVoucherType,
} from "./credit-note-invoice-payload";

const TEST_CBTE_FCH = 20_260_610;
const TEST_ASSOCIATED_CBTE_FCH = 20_260_601;
const UNSUPPORTED_INVOICE_TYPE_ERROR_PATTERN = /no está soportado/;

function buildSale(
  overrides: Partial<ArcaCreditNoteLoadedSale> = {}
): ArcaCreditNoteLoadedSale {
  return {
    id: "sale-1",
    saleDate: "2026-06-01",
    invoiceType: "FACTURA_A",
    totalAmount: 1210,
    arcaPointOfSale: 3,
    arcaVoucherNumber: 42,
    arcaVoucherTypeCode: 1,
    customer: {
      cuit: "20-12345678-3",
      taxCondition: "RESPONSABLE_INSCRIPTO",
    },
    taxes: [
      {
        id: "tax-1",
        taxId: "tax-config-1",
        name: "IVA 21%",
        rate: 21,
        baseAmount: 1000,
        taxAmount: 210,
        taxCodeSnapshot: "IVA_21",
      },
    ],
    ...overrides,
  };
}

describe("buildArcaCreditNoteVoucherRequest", () => {
  it.each([
    {
      invoiceType: "FACTURA_CREDITO_MIPYME_A",
      invoiceCode: 201,
      creditCode: 203,
      debitCode: 202,
    },
    {
      invoiceType: "FACTURA_CREDITO_MIPYME_B",
      invoiceCode: 206,
      creditCode: 208,
      debitCode: 207,
    },
  ] as const)("genera notas FCE $invoiceType asociadas con CUIT y opción 22", ({
    invoiceType,
    invoiceCode,
    creditCode,
    debitCode,
  }) => {
    const context = {
      creditNote: { id: "note-1", amount: 100, invoiceType },
      sale: buildSale({ invoiceType, arcaVoucherTypeCode: invoiceCode }),
      pointOfSale: 4,
      issuerCuit: "30-12345678-9",
      fceMode: "adjustment" as const,
      cbteFch: TEST_CBTE_FCH,
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    };
    const credit = buildArcaCreditNoteVoucherRequest(context);
    const debit = buildArcaDebitNoteVoucherRequest(context);
    expect(credit).toMatchObject({
      CbteTipo: creditCode,
      DocTipo: 80,
      CbtesAsoc: [
        {
          Tipo: invoiceCode,
          PtoVta: 3,
          Nro: 42,
          CbteFch: TEST_ASSOCIATED_CBTE_FCH,
          Cuit: 30_123_456_789,
        },
      ],
      Opcionales: [{ Id: 22, Valor: "N" }],
    });
    expect(debit).toMatchObject({
      CbteTipo: debitCode,
      CbtesAsoc: credit.CbtesAsoc,
      Opcionales: credit.Opcionales,
    });
    expect(
      buildArcaCreditNoteVoucherRequest({
        ...context,
        creditNote: { ...context.creditNote, amount: 1210 },
        fceMode: "cancellation",
      }).Opcionales
    ).toEqual([{ Id: 22, Valor: "S" }]);
  });

  it("bloquea notas FCE sin estado o con múltiples facturas asociadas", () => {
    const sale = buildSale({
      invoiceType: "FACTURA_CREDITO_MIPYME_A",
      arcaVoucherTypeCode: 201,
    });
    const source = {
      id: "source-1",
      salesOrderId: sale.id,
      appliedAmount: 1210,
      invoiceType: sale.invoiceType,
      invoiceNumber: null,
      arcaStatus: "authorized",
      arcaPointOfSale: sale.arcaPointOfSale,
      arcaVoucherNumber: sale.arcaVoucherNumber,
      arcaVoucherTypeCode: sale.arcaVoucherTypeCode,
      arcaVoucherDate: sale.saleDate,
    };
    const context = {
      creditNote: {
        id: "note-1",
        amount: 100,
        invoiceType: sale.invoiceType,
      },
      sale,
      pointOfSale: 4,
      issuerCuit: "30123456789",
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    };
    expect(() => buildArcaCreditNoteVoucherRequest(context)).toThrow(
      "estado verificado"
    );
    expect(() =>
      buildArcaCreditNoteVoucherRequest({
        ...context,
        fceMode: "adjustment",
        creditNote: {
          ...context.creditNote,
          sourceDocuments: [source, { ...source, id: "source-2" }],
        },
      })
    ).toThrow("única factura");
    expect(() =>
      buildArcaDebitNoteVoucherRequest({
        ...context,
        fceMode: "adjustment",
        creditNote: {
          ...context.creditNote,
          sourceDocuments: [{ ...source, arcaVoucherNumber: 43 }],
        },
      })
    ).toThrow("no coincide");
    expect(() =>
      buildArcaDebitNoteVoucherRequest({
        ...context,
        fceMode: "cancellation",
        creditNote: { ...context.creditNote, amount: 1210 },
      })
    ).toThrow("no puede anular");
  });

  it("respeta exención de IVA en una nota de débito FCE B", () => {
    const request = buildArcaDebitNoteVoucherRequest({
      creditNote: {
        id: "debit-exempt",
        amount: 100,
        invoiceType: "FACTURA_CREDITO_MIPYME_B",
        taxes: [],
        useExplicitTaxes: true,
      },
      sale: buildSale({
        invoiceType: "FACTURA_CREDITO_MIPYME_B",
        arcaVoucherTypeCode: 206,
        isVatExempt: true,
        taxes: [],
        customer: { cuit: "30-54139510-1", taxCondition: "EXENTO" },
      }),
      pointOfSale: 4,
      issuerCuit: "30123456789",
      fceMode: "adjustment",
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    });
    expect(request).toMatchObject({
      CbteTipo: 207,
      DocTipo: 80,
      ImpOpEx: 100,
      ImpIVA: 0,
      Opcionales: [{ Id: 22, Valor: "N" }],
    });
  });

  it.each([
    { invoiceType: "FACTURA_B", invoiceVoucher: 6, creditVoucher: 8 },
    { invoiceType: "FACTURA_C", invoiceVoucher: 11, creditVoucher: 13 },
  ] as const)("conserva el DNI del snapshot Meli para $invoiceType", ({
    invoiceType,
    invoiceVoucher,
    creditVoucher,
  }) => {
    const request = buildArcaCreditNoteVoucherRequest({
      creditNote: { id: "meli-note", amount: 605, invoiceType },
      sale: buildSale({
        invoiceType,
        arcaVoucherTypeCode: invoiceVoucher,
        customer: { cuit: null, taxCondition: "CONSUMIDOR_FINAL" },
        receiverDocument: { type: "DNI", number: "12345678" },
        ...(invoiceType === "FACTURA_C" ? { taxes: [] } : {}),
      }),
      pointOfSale: 5,
      cbteFch: TEST_CBTE_FCH,
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    });
    expect(request).toMatchObject({
      DocTipo: 96,
      DocNro: 12_345_678,
      CbteTipo: creditVoucher,
      CbtesAsoc: [
        {
          Tipo: invoiceVoucher,
          PtoVta: 3,
          Nro: 42,
          CbteFch: TEST_ASSOCIATED_CBTE_FCH,
        },
      ],
    });
  });

  it("conserva el tratamiento legacy del consumidor final cuando no hay documento explícito", () => {
    const request = buildArcaCreditNoteVoucherRequest({
      creditNote: { id: "legacy-note", amount: 605, invoiceType: "FACTURA_B" },
      sale: buildSale({
        invoiceType: "FACTURA_B",
        arcaVoucherTypeCode: 6,
        customer: { cuit: null, taxCondition: "CONSUMIDOR_FINAL" },
      }),
      pointOfSale: 5,
      cbteFch: TEST_CBTE_FCH,
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    });
    expect(request).toMatchObject({ DocTipo: 99, DocNro: 0 });
  });

  it("rechaza un DNI incompatible con una nota de crédito A", () => {
    expect(() =>
      buildArcaCreditNoteVoucherRequest({
        creditNote: {
          id: "invalid-note",
          amount: 605,
          invoiceType: "FACTURA_A",
        },
        sale: buildSale({
          receiverDocument: { type: "DNI", number: "12345678" },
        }),
        pointOfSale: 5,
        cbteFch: TEST_CBTE_FCH,
        associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
      })
    ).toThrow("DNI");
  });

  it.each([
    10, 17.33, 100.01,
  ])("concilia centavos entre bases desiguales y neto para una NC de %s", (amount) => {
    const request = buildArcaCreditNoteVoucherRequest({
      creditNote: { id: "fractional", amount, invoiceType: "FACTURA_A" },
      sale: buildSale({
        totalAmount: 342,
        taxes: [
          {
            id: "vat21",
            taxId: null,
            name: "IVA",
            rate: 21,
            baseAmount: 100,
            taxAmount: 21,
            taxCodeSnapshot: "IVA_21",
          },
          {
            id: "vat105",
            taxId: null,
            name: "IVA",
            rate: 10.5,
            baseAmount: 200,
            taxAmount: 21,
            taxCodeSnapshot: "IVA_10_5",
          },
        ],
      }),
      pointOfSale: 5,
      cbteFch: TEST_CBTE_FCH,
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    });
    expect(request.Iva?.reduce((sum, tax) => sum + tax.BaseImp, 0)).toBeCloseTo(
      request.ImpNeto,
      8
    );
    expect(request.ImpNeto + request.ImpIVA + request.ImpTrib).toBeCloseTo(
      amount,
      8
    );
    expect(request.Iva?.every((tax) => tax.BaseImp >= 0)).toBe(true);
    expect(request.Iva?.[0].BaseImp).toBeLessThan(
      request.Iva?.[1].BaseImp ?? 0
    );
  });

  it.each([
    { amount: 2315, base: 1000, vat21: 210, vat105: 105 },
    { amount: 1157.5, base: 500, vat21: 105, vat105: 52.5 },
  ])("conserva la base de cada alícuota para una NC de $amount", ({
    amount,
    base,
    vat21,
    vat105,
  }) => {
    const request = buildArcaCreditNoteVoucherRequest({
      creditNote: { id: "multi-rate-note", amount, invoiceType: "FACTURA_A" },
      sale: buildSale({
        totalAmount: 2315,
        taxes: [
          {
            id: "vat21",
            taxId: null,
            name: "IVA 21%",
            rate: 21,
            baseAmount: 1000,
            taxAmount: 210,
            taxCodeSnapshot: "IVA_21",
          },
          {
            id: "vat105",
            taxId: null,
            name: "IVA 10.5%",
            rate: 10.5,
            baseAmount: 1000,
            taxAmount: 105,
            taxCodeSnapshot: "IVA_10_5",
          },
        ],
      }),
      pointOfSale: 5,
      cbteFch: TEST_CBTE_FCH,
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    });
    expect(request.Iva).toEqual([
      { Id: 5, BaseImp: base, Importe: vat21 },
      { Id: 4, BaseImp: base, Importe: vat105 },
    ]);
    expect(request.ImpNeto).toBe(base * 2);
    expect(request.ImpIVA).toBe(vat21 + vat105);
    expect(request.ImpTotal).toBe(amount);
  });

  it("mapea Factura A a Nota de Crédito A y asocia el comprobante original", () => {
    const request = buildArcaCreditNoteVoucherRequest({
      creditNote: {
        id: "credit-note-1",
        amount: 1210,
        invoiceType: "FACTURA_A",
      },
      sale: buildSale(),
      pointOfSale: 5,
      cbteFch: TEST_CBTE_FCH,
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    });

    expect(request).toMatchObject({
      CbteTipo: 3,
      PtoVta: 5,
      CbteFch: TEST_CBTE_FCH,
      ImpTotal: 1210,
      ImpNeto: 1000,
      ImpIVA: 210,
      ImpTrib: 0,
      CbtesAsoc: [
        {
          Tipo: 1,
          PtoVta: 3,
          Nro: 42,
          CbteFch: TEST_ASSOCIATED_CBTE_FCH,
        },
      ],
    });
    expect(request.Iva).toEqual([{ Id: 5, BaseImp: 1000, Importe: 210 }]);
  });

  it("mapea Factura B a Nota de Crédito B", () => {
    const request = buildArcaCreditNoteVoucherRequest({
      creditNote: {
        id: "credit-note-1",
        amount: 1210,
        invoiceType: "FACTURA_B",
      },
      sale: buildSale({
        invoiceType: "FACTURA_B",
        arcaVoucherTypeCode: 6,
        customer: {
          cuit: "20-12345678-3",
          taxCondition: "MONOTRIBUTO",
        },
      }),
      pointOfSale: 5,
      cbteFch: TEST_CBTE_FCH,
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    });

    expect(request.CbteTipo).toBe(8);
  });

  it("mantiene moneda, cotización y cancelación USD de la factura asociada", () => {
    const request = buildArcaCreditNoteVoucherRequest({
      creditNote: {
        id: "credit-note-usd",
        amount: 1210,
        invoiceType: "FACTURA_A",
      },
      sale: buildSale({
        arcaRequestJson: {
          fiscalCurrency: {
            code: "DOL",
            rate: 1234.56,
            sameCurrencySettlement: true,
          },
        },
      }),
      pointOfSale: 5,
      cbteFch: TEST_CBTE_FCH,
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    });

    expect(request).toMatchObject({
      MonId: "DOL",
      MonCotiz: 1234.56,
      CanMisMonExt: "S",
    });
    expect(
      buildArcaDebitNoteVoucherRequest({
        creditNote: {
          id: "debit-note-usd",
          amount: 1210,
          invoiceType: "FACTURA_A",
        },
        sale: buildSale({
          arcaRequestJson: {
            fiscalCurrency: {
              code: "DOL",
              rate: 1234.56,
              sameCurrencySettlement: true,
            },
          },
        }),
        pointOfSale: 5,
        cbteFch: TEST_CBTE_FCH,
        associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
      })
    ).toMatchObject({ MonId: "DOL", MonCotiz: 1234.56, CanMisMonExt: "S" });
  });

  it("mapea Factura C a Nota de Crédito C", () => {
    const request = buildArcaCreditNoteVoucherRequest({
      creditNote: {
        id: "credit-note-1",
        amount: 500,
        invoiceType: "FACTURA_C",
      },
      sale: buildSale({
        invoiceType: "FACTURA_C",
        totalAmount: 500,
        arcaVoucherTypeCode: 11,
        customer: {
          cuit: "20-12345678-3",
          taxCondition: "MONOTRIBUTO",
        },
        taxes: [],
      }),
      pointOfSale: 5,
      cbteFch: TEST_CBTE_FCH,
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    });

    expect(request).toMatchObject({
      CbteTipo: 13,
      ImpTotal: 500,
      ImpNeto: 500,
      ImpIVA: 0,
      ImpTrib: 0,
    });
    expect(request.Iva).toBeUndefined();
  });

  it("mapea Factura A con retención a NC tipo 53 y asocia el comprobante tipo 51", () => {
    const request = buildArcaCreditNoteVoucherRequest({
      creditNote: {
        id: "credit-note-1",
        amount: 1210,
        invoiceType: "FACTURA_A_RETENCION",
      },
      sale: buildSale({
        invoiceType: "FACTURA_A_RETENCION",
        arcaVoucherTypeCode: 51,
      }),
      pointOfSale: 5,
      cbteFch: TEST_CBTE_FCH,
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    });

    expect(request).toMatchObject({
      CbteTipo: 53,
      CbtesAsoc: [
        {
          Tipo: 51,
          PtoVta: 3,
          Nro: 42,
          CbteFch: TEST_ASSOCIATED_CBTE_FCH,
        },
      ],
    });
  });

  it("prorratea importes fiscales para una NC parcial de Factura A con retención", () => {
    const request = buildArcaCreditNoteVoucherRequest({
      creditNote: {
        id: "credit-note-1",
        amount: 605,
        invoiceType: "FACTURA_A_RETENCION",
      },
      sale: buildSale({
        invoiceType: "FACTURA_A_RETENCION",
        arcaVoucherTypeCode: 51,
      }),
      pointOfSale: 5,
      cbteFch: TEST_CBTE_FCH,
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    });

    expect(request).toMatchObject({
      ImpTotal: 605,
      ImpNeto: 500,
      ImpIVA: 105,
      ImpTrib: 0,
    });
    expect(request.Iva).toEqual([{ Id: 5, BaseImp: 500, Importe: 105 }]);
  });

  it("mantiene el rechazo para tipos de comprobante no soportados", () => {
    expect(() =>
      buildArcaCreditNoteVoucherRequest({
        creditNote: {
          id: "credit-note-1",
          amount: 1210,
          invoiceType: "FACTURA_E",
        },
        sale: buildSale({
          invoiceType: "FACTURA_E",
        }),
        pointOfSale: 5,
      })
    ).toThrow(UNSUPPORTED_INVOICE_TYPE_ERROR_PATTERN);
  });

  it("usa impuestos propios de la nota de crédito cuando existen", () => {
    const request = buildArcaCreditNoteVoucherRequest({
      creditNote: {
        id: "credit-note-1",
        amount: 242,
        invoiceType: "FACTURA_A",
        taxes: [
          {
            id: "credit-tax-1",
            taxId: "tax-config-1",
            name: "IVA 21%",
            rate: 21,
            baseAmount: 200,
            taxAmount: 42,
            taxCodeSnapshot: "IVA_21",
          },
        ],
      },
      sale: buildSale(),
      pointOfSale: 5,
      cbteFch: TEST_CBTE_FCH,
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    });

    expect(request).toMatchObject({
      ImpTotal: 242,
      ImpNeto: 200,
      ImpIVA: 42,
      ImpTrib: 0,
    });
    expect(request.Iva).toEqual([{ Id: 5, BaseImp: 200, Importe: 42 }]);
  });

  it("asocia múltiples comprobantes cuando la NC tiene facturas fuente", () => {
    const request = buildArcaCreditNoteVoucherRequest({
      creditNote: {
        id: "credit-note-1",
        amount: 242,
        invoiceType: "FACTURA_A",
        taxes: [
          {
            id: "credit-tax-1",
            taxId: "tax-config-1",
            name: "IVA 21%",
            rate: 21,
            baseAmount: 200,
            taxAmount: 42,
            taxCodeSnapshot: "IVA_21",
          },
        ],
        sourceDocuments: [
          {
            id: "source-1",
            salesOrderId: "sale-1",
            appliedAmount: 121,
            invoiceType: "FACTURA_A",
            invoiceNumber: "0003-00000042",
            arcaStatus: "authorized",
            arcaPointOfSale: 3,
            arcaVoucherNumber: 42,
            arcaVoucherTypeCode: 1,
            arcaVoucherDate: "2026-06-01",
          },
          {
            id: "source-2",
            salesOrderId: "sale-2",
            appliedAmount: 121,
            invoiceType: "FACTURA_A",
            invoiceNumber: "0003-00000043",
            arcaStatus: "authorized",
            arcaPointOfSale: 3,
            arcaVoucherNumber: 43,
            arcaVoucherTypeCode: 1,
            arcaVoucherDate: "2026-06-02",
          },
        ],
      },
      sale: buildSale(),
      pointOfSale: 5,
      cbteFch: TEST_CBTE_FCH,
    });

    expect(request.CbtesAsoc).toEqual([
      { Tipo: 1, PtoVta: 3, Nro: 42, CbteFch: 20_260_601 },
      { Tipo: 1, PtoVta: 3, Nro: 43, CbteFch: 20_260_602 },
    ]);
  });

  it("usa la fecha fiscal de la factura original si está en el request ARCA persistido", () => {
    const request = buildArcaCreditNoteVoucherRequest({
      creditNote: {
        id: "credit-note-1",
        amount: 1210,
        invoiceType: "FACTURA_A",
      },
      sale: buildSale({
        arcaRequestJson: {
          wsfeRequest: {
            CbteFch: TEST_ASSOCIATED_CBTE_FCH,
          },
        },
      }),
      pointOfSale: 5,
      cbteFch: TEST_CBTE_FCH,
    });

    expect(request.CbtesAsoc[0]?.CbteFch).toBe(TEST_ASSOCIATED_CBTE_FCH);
  });

  it("informa el importe como exento cuando la venta original no tiene IVA", () => {
    const request = buildArcaCreditNoteVoucherRequest({
      creditNote: {
        id: "credit-note-exempt",
        amount: 1210,
        invoiceType: "FACTURA_B",
      },
      sale: buildSale({
        invoiceType: "FACTURA_B",
        isVatExempt: true,
        arcaVoucherTypeCode: 6,
        taxes: [],
      }),
      pointOfSale: 5,
      cbteFch: TEST_CBTE_FCH,
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    });

    expect(request.ImpNeto).toBe(0);
    expect(request.ImpOpEx).toBe(1210);
    expect(request.ImpIVA).toBe(0);
    expect(request.ImpTrib).toBe(0);
    expect(request.Iva).toBeUndefined();
  });
});

describe("buildArcaDebitNoteVoucherRequest", () => {
  it("mapea Factura A, B, C y A con retención a los comprobantes de débito ARCA", () => {
    expect(mapInvoiceTypeToArcaDebitNoteVoucherType("FACTURA_A")).toBe(2);
    expect(mapInvoiceTypeToArcaDebitNoteVoucherType("FACTURA_B")).toBe(7);
    expect(mapInvoiceTypeToArcaDebitNoteVoucherType("FACTURA_C")).toBe(12);
    expect(
      mapInvoiceTypeToArcaDebitNoteVoucherType("FACTURA_A_RETENCION")
    ).toBe(52);
  });

  it("conserva la asociación única y prorratea importes de la factura origen", () => {
    const request = buildArcaDebitNoteVoucherRequest({
      creditNote: { id: "debit-note-1", amount: 605, invoiceType: "FACTURA_A" },
      sale: buildSale(),
      pointOfSale: 5,
      cbteFch: TEST_CBTE_FCH,
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    });

    expect(request).toMatchObject({
      CbteTipo: 2,
      ImpTotal: 605,
      ImpNeto: 500,
      ImpIVA: 105,
      CbtesAsoc: [{ Tipo: 1, PtoVta: 3, Nro: 42 }],
    });
    expect(request.CbtesAsoc).toHaveLength(1);
  });

  it("usa el desglose explícito de la ND sin prorratear la factura origen", () => {
    const request = buildArcaDebitNoteVoucherRequest({
      creditNote: {
        id: "debit-note-1",
        amount: 130,
        invoiceType: "FACTURA_A",
        useExplicitTaxes: true,
        taxes: [
          {
            id: "iva",
            taxId: "iva",
            name: "IVA 21%",
            rate: 21,
            baseAmount: 100,
            taxAmount: 21,
            taxCodeSnapshot: "IVA_21",
          },
          {
            id: "iibb",
            taxId: "iibb",
            name: "IIBB",
            rate: 3,
            baseAmount: 100,
            taxAmount: 9,
            taxCodeSnapshot: "TRIBUTO_02",
          },
        ],
      },
      sale: buildSale(),
      pointOfSale: 5,
      cbteFch: TEST_CBTE_FCH,
      associatedVoucherDate: TEST_ASSOCIATED_CBTE_FCH,
    });

    expect(request).toMatchObject({
      ImpTotal: 130,
      ImpNeto: 100,
      ImpIVA: 21,
      ImpTrib: 9,
    });
    expect(request.Iva).toEqual([{ Id: 5, BaseImp: 100, Importe: 21 }]);
    expect(request.Tributos).toEqual([
      expect.objectContaining({ Id: 2, BaseImp: 100, Importe: 9 }),
    ]);
  });
});
