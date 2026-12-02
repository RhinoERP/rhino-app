/** Indicadores mensuales independientes del progreso comercial. */
export const KPI_FIELDS = ["units", "sellingSites", "billing"] as const;

export type KpiField = (typeof KPI_FIELDS)[number];
export type KpiValues = Record<KpiField, number>;

export type SaleFact = {
  id: string;
  sellerId: string;
  customerId: string | null;
  date: string;
  status: string;
  documentType: string;
  amount: number;
  invoiceType: string | null;
  invoiceNumber: string | null;
  arcaStatus: string | null;
  authorizedAt: string | null;
};

export type VisitFact = {
  id: string;
  sellerId: string;
  customerId: string;
  siteId: string | null;
  checkedIn: boolean;
};

export type VisitSaleLink = { visitId: string; saleId: string };

export function emptyKpis(): KpiValues {
  return { units: 0, sellingSites: 0, billing: 0 };
}

const SOLD_STATUSES = new Set([
  "CONFIRMED",
  "DISPATCH",
  "DELIVERED",
  "INCOMPLETE",
]);

export function isSoldOrder(sale: SaleFact): boolean {
  return sale.documentType === "STANDARD" && SOLD_STATUSES.has(sale.status);
}

export function isIssuedInvoice(sale: SaleFact): boolean {
  return (
    sale.invoiceType?.startsWith("FACTURA_") === true &&
    (sale.arcaStatus === "authorized" ||
      (Boolean(sale.invoiceNumber?.trim()) &&
        (isSoldOrder(sale) ||
          sale.documentType === "ADVANCE" ||
          sale.documentType === "BALANCE")))
  );
}

/** Fecha local de autorización ARCA; los comprobantes manuales usan la fecha de venta. */
export function invoiceMonth(sale: SaleFact): string {
  if (sale.arcaStatus === "authorized" && sale.authorizedAt) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Argentina/Buenos_Aires",
    })
      .format(new Date(sale.authorizedAt))
      .slice(0, 7);
  }
  return sale.date.slice(0, 7);
}

/** La facturación puede caer en otro mes que la venta. */
export function monthlySellerKpis(
  sales: SaleFact[],
  month: string
): Map<string, KpiValues> {
  const result = new Map<string, KpiValues>();
  for (const sale of sales) {
    const kpis = result.get(sale.sellerId) ?? emptyKpis();
    if (isIssuedInvoice(sale) && invoiceMonth(sale) === month.slice(0, 7)) {
      kpis.billing += sale.amount;
    }
    result.set(sale.sellerId, kpis);
  }
  return result;
}

/** Cada sucursal visitada con una venta confirmada cuenta una sola vez en el mes. */
export function sellingSitesBySeller(
  visits: VisitFact[],
  links: VisitSaleLink[],
  sales: SaleFact[]
): Map<string, number> {
  const soldById = new Map(
    sales.filter(isSoldOrder).map((sale) => [sale.id, sale])
  );
  const visitsById = new Map(visits.map((visit) => [visit.id, visit]));
  const sites = new Map<string, Set<string>>();
  for (const link of links) {
    const visit = visitsById.get(link.visitId);
    const sale = soldById.get(link.saleId);
    if (
      !(visit?.checkedIn && sale) ||
      sale.sellerId !== visit.sellerId ||
      sale.customerId !== visit.customerId
    ) {
      continue;
    }
    const sellerSites = sites.get(visit.sellerId) ?? new Set<string>();
    // Las visitas antiguas sin sucursal identificada corresponden al cliente.
    sellerSites.add(visit.siteId ?? visit.customerId);
    sites.set(visit.sellerId, sellerSites);
  }
  return new Map(
    [...sites].map(([sellerId, sellerSites]) => [sellerId, sellerSites.size])
  );
}

/** CAJA ya guarda unidades individuales; las medidas KG/LT/MT no son unidades. */
export function soldUnits(quantity: number, unitOfMeasure: string): number {
  return unitOfMeasure === "UN" || unitOfMeasure === "CAJA" ? quantity : 0;
}
