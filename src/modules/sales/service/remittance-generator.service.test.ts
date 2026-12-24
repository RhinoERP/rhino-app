import { describe, expect, it } from "vitest";
import type { RemittanceData } from "./remittance-generator.service";
import {
  buildRemittanceFromSale,
  generateRemittanceHTML,
  REMITTANCE_FINAL_VISIBILITY_DEFAULTS,
} from "./remittance-generator.service";
import type { SalesOrderItemDetail } from "./sales.service";

const HIDDEN_MONEY_VALUES_REGEX = /9876[,.]?54|19753[,.]?08|17777[,.]?77/;

function saleWithArcaStatus(arcaStatus: string, invoiceNumber: string | null) {
  return {
    arca_status: arcaStatus,
    invoice_number: invoiceNumber,
    remittance_number: "R-0001",
    sale_number: 1,
    sale_date: "2026-08-12",
    expiration_date: null,
    customer: {
      business_name: "Cliente",
      fantasy_name: null,
      cuit: null,
      phone: null,
      address: null,
      city: null,
      delivery_address: null,
      delivery_city: null,
      tax_condition: null,
    },
    seller: null,
    items: [],
    taxes: [],
    global_discount_amount: 0,
    observations: null,
  } as unknown as Parameters<typeof buildRemittanceFromSale>[0];
}

describe("remittance invoice reference", () => {
  it("shows the ARCA invoice number on an authorized sale remittance", () => {
    const data = buildRemittanceFromSale(
      saleWithArcaStatus("authorized", "0001-00000042"),
      "REMITO_FINAL"
    );

    expect(data.invoiceNumber).toBe("0001-00000042");
    expect(generateRemittanceHTML(data)).toContain(
      "Factura:</span> 0001-00000042"
    );
  });

  it.each([
    "not_requested",
    "pending",
    "error",
  ])("hides an invoice number unless ARCA is authorized (%s)", (arcaStatus) => {
    const data = buildRemittanceFromSale(
      saleWithArcaStatus(arcaStatus, "MANUAL-42"),
      "REMITO_FINAL"
    );

    expect(data.invoiceNumber).toBeUndefined();
    expect(generateRemittanceHTML(data)).not.toContain("Factura:</span>");
  });
});

function weightedSaleItem(
  overrides: Partial<SalesOrderItemDetail> = {}
): SalesOrderItemDetail {
  return {
    id: "weighted-line",
    type: "product",
    productId: "weighted-product",
    name: "Panceta ahumada en mitades",
    sku: "800-605",
    quantity: 10,
    weightQuantity: 21,
    unitPrice: 25_229.4,
    basePrice: 12_014,
    discountPercent: 0,
    subtotal: 252_294,
    unitOfMeasure: "KG",
    tracksStockUnits: true,
    averageQuantityPerUnit: 2.1,
    ...overrides,
  };
}

describe("budget price per measurement unit", () => {
  it("prints the kg price for 800-605 and preserves 800-314 prices, line discounts and totals", () => {
    const sale = saleWithArcaStatus("not_requested", null);
    sale.items = [
      weightedSaleItem(),
      weightedSaleItem({
        id: "other-line",
        productId: "other-product",
        sku: "800-314",
        quantity: 4,
        weightQuantity: 20,
        unitPrice: 4511,
        basePrice: 4511,
        subtotal: 90_220,
        averageQuantityPerUnit: 5,
      }),
      weightedSaleItem({
        id: "discounted-line",
        sku: "800-210",
        quantity: 4,
        weightQuantity: 20,
        unitPrice: 5689,
        basePrice: 5689,
        discountPercent: 4,
        subtotal: 109_228.8,
        averageQuantityPerUnit: 5,
      }),
    ];

    const budget = buildRemittanceFromSale(sale, "PRESUPUESTO");
    expect(budget.items.map((item) => item.unitPrice)).toEqual([
      12_014, 4511, 5689,
    ]);
    expect(budget.items.map((item) => item.subtotal)).toEqual([
      252_294, 90_220, 109_228.8,
    ]);
    expect(budget.items[2].discountPercentage).toBe(4);
    expect(budget.subtotal).toBe(451_742.8);
    expect(budget.total).toBe(451_742.8);
    const html = generateRemittanceHTML(budget);
    expect(html).toContain("12.014,00");
    expect(html).toContain("4.511,00");
    expect(html).not.toContain("25.229,40");
    expect(sale.items[0].unitPrice).toBe(25_229.4);
  });

  it.each([
    { tracksStockUnits: false },
    { unitOfMeasure: "UN", tracksStockUnits: false, weightQuantity: null },
    { weightQuantity: null },
    { weightQuantity: 0 },
    { type: "adjustment", productId: null },
    { basePrice: Number.NaN },
  ] satisfies Partial<SalesOrderItemDetail>[])("keeps the stored unit price when weight pricing is not available: %j", (overrides) => {
    const sale = saleWithArcaStatus("not_requested", null);
    sale.items = [weightedSaleItem(overrides)];
    expect(
      buildRemittanceFromSale(sale, "PRESUPUESTO").items[0].unitPrice
    ).toBe(25_229.4);
  });

  it("keeps the existing final-remittance price mapping", () => {
    const sale = saleWithArcaStatus("not_requested", null);
    sale.items = [weightedSaleItem()];
    const remittance = buildRemittanceFromSale(sale, "REMITO_FINAL");
    expect(remittance.items[0].unitPrice).toBe(25_229.4);
    expect(remittance.items[0].subtotal).toBe(252_294);
  });
});

function remittanceWithItems(type: RemittanceData["type"]): RemittanceData {
  return {
    type,
    documentNumber: "R-0001",
    saleNumber: 1,
    date: "2026-08-12",
    issuer: {
      businessName: "Empresa de prueba",
      cuit: "30-12345678-9",
      legalAddress: "Calle 123",
    },
    customer: {
      businessName: "Cliente de prueba",
    },
    seller: { name: "Vendedor" },
    items: [
      {
        sku: "SKU-001",
        name: "Producto de prueba",
        quantity: 2,
        unitOfMeasure: "unid",
        weightQuantity: 4.5,
        unitPrice: 9876.54,
        subtotal: 19_753.08,
        discountPercentage: 10,
      },
    ],
    subtotal: 19_753.08,
    taxesTotal: 0,
    discountTotal: 1975.31,
    total: 17_777.77,
  };
}

describe("remittance commercial information", () => {
  it("uses SAFE DC's form only for final remittances, without inventing a CAI", () => {
    const data = remittanceWithItems("REMITO_FINAL");
    data.issuer.cuit = "30-71949784-1";
    data.singlePageDuplicate = true;
    data.packageCount = 3;
    data.purchaseOrderNumber = "OC-123";
    data.declaredValue = 40_000;
    data.carrierName = "Expreso <Sur>";
    data.items[0].variantName = "M - Negro";
    const org = { cuit: "30719497841", production_enabled: true };
    expect(generateRemittanceHTML(data)).not.toContain("safe-dc");
    expect(
      generateRemittanceHTML(data, { ...org, production_enabled: false })
    ).not.toContain("safe-dc");
    expect(
      generateRemittanceHTML(data, { ...org, cuit: "30123456789" })
    ).not.toContain("safe-dc");
    const html = generateRemittanceHTML(data, org);
    expect(html).toContain("BULTOS:</b> 3");
    expect(html).toContain("OC-123");
    expect(html).toContain("40.000,00");
    expect(html).toContain("Expreso &lt;Sur&gt;");
    expect(html).toContain("M - Negro");
    expect(html).not.toContain("C.A.I.");
    expect(html).not.toContain("Código 91");
    expect(html).not.toContain("TOTAL");
    expect(html).not.toContain("cut-line");
    data.type = "PRESUPUESTO";
    expect(generateRemittanceHTML(data, org)).not.toContain("safe-dc");
  });
  it("shows product brands only when enabled", () => {
    const data = remittanceWithItems("REMITO_FINAL");
    data.items[0].brand = "Marca de prueba";

    expect(generateRemittanceHTML(data)).not.toContain("Marca de prueba");

    data.showProductBrand = true;
    expect(generateRemittanceHTML(data)).toContain("Marca de prueba");
  });

  it("hides product prices, discounts, and totals on final remittances", () => {
    const html = generateRemittanceHTML(remittanceWithItems("REMITO_FINAL"));
    const documentContent = html.slice(html.indexOf("</style>"));

    expect(html).toContain("<title>REMITO DE VENTA R-0001</title>");
    expect(documentContent).toContain(
      '<th style="width:78px;text-align:center">Cant.</th>'
    );
    expect(documentContent).toContain("<th>Descripción</th>");
    expect(documentContent).toContain(
      'class="document-copy document-copy--remittance document-copy--remittance-expanded"'
    );
    expect(documentContent).toContain(
      '2 <span class="unit-inline">unid</span>'
    );
    expect(documentContent).not.toContain("SKU-001");
    expect(documentContent).not.toContain("Peso</th>");
    expect(documentContent).not.toContain("Precio U.");
    expect(documentContent).not.toContain("Desc.");
    expect(documentContent).not.toContain("Importe");
    expect(documentContent).not.toContain('class="total-row"');
    expect(documentContent).not.toContain("DIECISIETE MIL");
    expect(documentContent).not.toMatch(HIDDEN_MONEY_VALUES_REGEX);
  });

  it.each([
    ["showSku", "SKU-001"],
    ["showWeight", "4.50"],
    ["showUnitPrice", "Precio U."],
    ["showDiscount", "Desc."],
    ["showLineTotal", "Importe"],
    ["showTotal", "DIECISIETE MIL"],
  ] as const)("shows %s only when it is enabled", (setting, expected) => {
    const data = remittanceWithItems("REMITO_FINAL");
    data.finalRemittanceVisibility = {
      ...REMITTANCE_FINAL_VISIBILITY_DEFAULTS,
      [setting]: true,
    };

    expect(generateRemittanceHTML(data)).toContain(expected);
  });

  it("shows all opted-in commercial fields on final remittances", () => {
    const data = remittanceWithItems("REMITO_FINAL");
    data.finalRemittanceVisibility = {
      showSku: true,
      showWeight: true,
      showUnitPrice: true,
      showDiscount: true,
      showLineTotal: true,
      showTotal: true,
    };
    const html = generateRemittanceHTML(data);
    const documentContent = html.slice(html.indexOf("</style>"));

    expect(documentContent).toContain("SKU-001");
    expect(documentContent).toContain("Peso</th>");
    expect(documentContent).toContain("Precio U.");
    expect(documentContent).toContain("Desc.");
    expect(documentContent).toContain("Importe");
    expect(documentContent).toContain('class="total-row"');
    expect(documentContent).toContain("DIECISIETE MIL");
  });

  it("keeps prices and totals on budgets", () => {
    const html = generateRemittanceHTML(remittanceWithItems("PRESUPUESTO"));
    const documentContent = html.slice(html.indexOf("</style>"));

    expect(documentContent).toContain("Precio U.");
    expect(documentContent).toContain("Desc.");
    expect(documentContent).toContain("Importe");
    expect(documentContent).toContain('class="total-row"');
    expect(documentContent).toContain("SKU-001");
    expect(documentContent).toContain('class="document-copy"');
    expect(documentContent).not.toContain(
      'class="document-copy document-copy--remittance-expanded"'
    );
  });
});

describe("remittance product variants", () => {
  it("shows the variant as secondary text next to the product name", () => {
    const data = remittanceWithItems("REMITO_FINAL");
    data.items[0].variantName = "M · Azul";

    const html = generateRemittanceHTML(data);

    expect(html).toContain(`<span class="variant">M · Azul</span>`);
  });

  it("omits the variant span when there is no variant", () => {
    const data = remittanceWithItems("PRESUPUESTO");
    data.items[0].variantName = undefined;

    expect(generateRemittanceHTML(data)).not.toContain('class="variant"');
  });
});

describe("fiscal remittance rendering", () => {
  it("keeps fiscal identity, authorization and transport on full-page original and duplicate", () => {
    const data = remittanceWithItems("REMITO_FINAL");
    data.singlePageDuplicate = true;
    data.fiscal = {
      authorizationId: "60000000-0000-4000-8000-000000000001",
      cai: "12345678901234",
      expiresAt: "2026-12-31",
      pointOfSale: 9,
      number: 1,
      mode: "self_printed",
      firstNumber: 1,
      lastNumber: null,
      businessName: "Safe fiscal <SA>",
      cuit: "30710158230",
      address: "Domicilio histórico",
      vatCondition: "IVA RESPONSABLE INSCRITO",
      grossIncome: "123",
      activityStart: "2020-01-01",
      printerName: "",
      printerCuit: "",
      printerRegistration: "",
      printedAt: "",
    };
    data.transport = {
      name: "Transporte Ejemplo",
      cuit: "20111111112",
      address: "Calle Transporte 123",
    };
    const html = generateRemittanceHTML(data);
    expect(html).toContain("Safe fiscal &lt;SA&gt;");
    expect(html).toContain("12345678901234");
    expect(html).toContain("31/12/2026");
    expect(html).toContain("DOCUMENTO NO VALIDO COMO FACTURA");
    expect(html).toContain('class="fiscal-letter">R');
    expect(html).toContain("ORIGINAL");
    expect(html).toContain("DUPLICADO");
    expect(html).toContain("Transporte Ejemplo");
    expect(html).toContain("Calle Transporte 123");
    expect(html).not.toContain('class="single-page"');
  });
});
