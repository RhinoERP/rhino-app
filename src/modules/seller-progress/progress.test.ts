import { describe, expect, it } from "vitest";
import {
  isIssuedInvoice,
  monthlySellerKpis,
  type SaleFact,
  salesActivity,
  sellingSitesBySeller,
  soldUnits,
  type VisitFact,
} from "./progress";

const month = "2026-11-01";
// biome-ignore lint/nursery/useMaxParams: explicit fixture fields keep date and overrides readable in KPI scenarios
function sale(
  id: string,
  sellerId: string,
  customerId: string | null,
  date: string,
  overrides: Partial<SaleFact> = {}
): SaleFact {
  return {
    id,
    sellerId,
    customerId,
    date,
    status: "CONFIRMED",
    documentType: "STANDARD",
    amount: 100,
    invoiceType: null,
    invoiceNumber: null,
    arcaStatus: null,
    authorizedAt: null,
    ...overrides,
  };
}

// biome-ignore lint/nursery/useMaxParams: compact fixture for multiple visited sites
function visit(
  id: string,
  sellerId: string,
  customerId: string,
  siteId: string | null,
  checkedIn = true
): VisitFact {
  return { id, sellerId, customerId, siteId, checkedIn };
}

describe("KPI del vendedor", () => {
  it("factura solo comprobantes emitidos en el mes de autorización, sin sumar preventas", () => {
    const result = monthlySellerKpis(
      [
        sale("a", "ana", "c", "2026-10-01", {
          invoiceType: "FACTURA_A",
          arcaStatus: "authorized",
          authorizedAt: "2026-11-01T01:00:00Z",
        }),
        sale("b", "ana", "c", "2026-10-01", {
          invoiceType: "FACTURA_A",
          arcaStatus: "authorized",
          authorizedAt: "2026-11-03T12:00:00Z",
          amount: 300,
        }),
        sale("c", "ana", "c2", "2026-11-04", {
          invoiceType: "FACTURA_B",
          invoiceNumber: "0001-0001",
          amount: 200,
        }),
        sale("d", "ana", "c3", "2026-11-05", {
          invoiceType: "FACTURA_A",
          arcaStatus: "pending",
        }),
        sale("e", "ana", "c4", "2026-11-06", {
          invoiceType: "NOTA_DE_VENTA",
          invoiceNumber: "123",
        }),
        sale("f", "ana", "c5", "2026-11-07", { status: "DRAFT" }),
      ],
      month
    );
    expect(result.get("ana")?.billing).toBe(500);
    expect(
      isIssuedInvoice(
        sale("x", "ana", "c", month, {
          invoiceType: "FACTURA_A",
          invoiceNumber: " ",
        })
      )
    ).toBe(false);
  });

  it("atribuye la facturación al día local de autorización dentro del intervalo", () => {
    const sales = [
      sale("arca", "ana", "c", "2026-10-20", {
        invoiceType: "FACTURA_A",
        arcaStatus: "authorized",
        authorizedAt: "2026-11-03T01:00:00Z",
      }),
      sale("manual", "ana", "c", "2026-11-03", {
        invoiceType: "FACTURA_B",
        invoiceNumber: "0001-0001",
      }),
    ];
    expect(
      monthlySellerKpis(sales, month, {
        from: "2026-11-02",
        to: "2026-11-02",
      }).get("ana")?.billing
    ).toBe(100);
    expect(
      monthlySellerKpis(sales, month, {
        from: "2026-11-03",
        to: "2026-11-03",
      }).get("ana")?.billing
    ).toBe(100);
  });

  it("incluye facturas de anticipo sin contar el anticipo como venta del punto", () => {
    const advance = sale("advance", "ana", "c", month, {
      documentType: "ADVANCE",
      invoiceType: "FACTURA_B",
      arcaStatus: "authorized",
      amount: 40,
    });
    expect(monthlySellerKpis([advance], month).get("ana")?.billing).toBe(40);
    expect(
      sellingSitesBySeller(
        [visit("v", "ana", "c", "site")],
        [{ visitId: "v", saleId: "advance" }],
        [advance]
      ).get("ana")
    ).toBeUndefined();
  });

  it("cuenta cada sucursal visitada con venta una sola vez aunque haya varias ventas y visitas", () => {
    const visits = [
      visit("v1", "ana", "c", "site-1"),
      visit("v2", "ana", "c", "site-1"),
      visit("v3", "ana", "c", "site-2"),
      visit("v4", "ana", "other", "site-3"),
      visit("v5", "ana", "c", "site-4", false),
      visit("v6", "beto", "c", "site-1"),
    ];
    const links = [
      { visitId: "v1", saleId: "s1" },
      { visitId: "v1", saleId: "s2" },
      { visitId: "v2", saleId: "s3" },
      { visitId: "v3", saleId: "draft" },
      { visitId: "v3", saleId: "s6" },
      { visitId: "v4", saleId: "s1" },
      { visitId: "v5", saleId: "s4" },
      { visitId: "v6", saleId: "s5" },
    ];
    const sales = [
      sale("s1", "ana", "c", month),
      sale("s2", "ana", "c", month),
      sale("s3", "ana", "c", month),
      sale("s4", "ana", "c", month),
      sale("s5", "beto", "c", month),
      sale("s6", "ana", "c", month),
      sale("draft", "ana", "c", month, { status: "DRAFT" }),
    ];
    expect([...sellingSitesBySeller(visits, links, sales)]).toEqual([
      ["ana", 2],
      ["beto", 1],
    ]);
  });

  it("usa el cliente para visitas antiguas sin sucursal", () => {
    expect(
      sellingSitesBySeller(
        [visit("v1", "ana", "c", null), visit("v2", "ana", "c", null)],
        [
          { visitId: "v1", saleId: "s1" },
          { visitId: "v2", saleId: "s2" },
        ],
        [sale("s1", "ana", "c", month), sale("s2", "ana", "c", month)]
      ).get("ana")
    ).toBe(1);
  });

  it("suma unidades individuales de productos UN y CAJA, no medidas de peso o volumen", () => {
    expect(soldUnits(20, "CAJA")).toBe(20);
    expect(soldUnits(5, "UN")).toBe(5);
    expect(soldUnits(7.5, "KG")).toBe(0);
    expect(soldUnits(4.25, "LT")).toBe(0);
    expect(soldUnits(8, "MT")).toBe(0);
  });

  it("calcula kg/lt, cajas completas, productos distintos, compradores y visitas sin duplicados", () => {
    const metrics = salesActivity({
      month,
      sales: [
        sale("s1", "ana", "c1", month),
        sale("s2", "ana", "c1", month),
        sale("s3", "ana", "c2", month),
        sale("s4", "beto", "c2", month),
        sale("draft", "ana", "c3", month, { status: "DRAFT" }),
      ],
      firstSales: new Map([
        ["c1", { month: "2026-11", sellerId: "ana" }],
        ["c2", { month: "2026-10", sellerId: "beto" }],
        ["c3", { month: "2026-11", sellerId: "ana" }],
      ]),
      lines: [
        {
          saleId: "s1",
          productId: "box",
          quantity: 13,
          unitQuantity: null,
          subtotal: 100,
          unit: "CAJA",
          unitsPerBox: 6,
          brand: "Sol",
          supplier: "proveedor-1",
        },
        {
          saleId: "s1",
          productId: "kg",
          quantity: 2,
          unitQuantity: 3.5,
          subtotal: 30,
          unit: "KG",
          unitsPerBox: null,
          brand: "Sol",
          supplier: "proveedor-1",
        },
        {
          saleId: "s2",
          productId: "box",
          quantity: 6,
          unitQuantity: null,
          subtotal: 50,
          unit: "CAJA",
          unitsPerBox: 6,
          brand: "Sol",
          supplier: "proveedor-1",
        },
        {
          saleId: "s3",
          productId: "lt",
          quantity: 2,
          unitQuantity: 4.25,
          subtotal: 40,
          unit: "LT",
          unitsPerBox: null,
          brand: "Río",
          supplier: "proveedor-1",
        },
        {
          saleId: "s4",
          productId: "box",
          quantity: 6,
          unitQuantity: null,
          subtotal: 900,
          unit: "CAJA",
          unitsPerBox: 6,
          brand: "Sol",
        },
        {
          saleId: "draft",
          productId: "extra",
          quantity: 100,
          unitQuantity: null,
          subtotal: 900,
          unit: "UN",
          unitsPerBox: null,
          brand: "Sol",
        },
      ],
      visits: [
        visit("v1", "ana", "c1", null),
        visit("v2", "ana", "c1", null),
        visit("v3", "ana", "c2", null, false),
        visit("v4", "beto", "c2", null),
      ],
    });
    expect(metrics.get("ana")?.metrics).toMatchObject({
      units: 19,
      kilos: 7.75,
      boxes: 3,
      newCustomers: 1,
      buyingCustomers: 2,
      products: 3,
      visitedCustomers: 1,
    });
    expect(metrics.get("ana")?.brands).toEqual({ Sol: 180, Río: 40 });
    expect(metrics.get("ana")?.brandUnits).toEqual({ Sol: 19, Río: 0 });
    expect(metrics.get("ana")?.brandMeasures).toEqual({
      Sol: { units: 19, kilos: 3.5, billing: 180 },
      Río: { units: 0, kilos: 4.25, billing: 40 },
    });
    expect(metrics.get("ana")?.suppliers).toEqual({
      "proveedor-1": { units: 19, kilos: 7.75, billing: 220 },
    });
    expect(metrics.get("beto")?.metrics).toMatchObject({
      units: 6,
      boxes: 1,
      newCustomers: 0,
      visitedCustomers: 1,
    });
  });
});
