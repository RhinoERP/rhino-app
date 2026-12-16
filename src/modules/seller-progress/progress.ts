/** Indicadores mensuales independientes del progreso comercial. */
export const KPI_FIELDS = [
  "billing",
  "units",
  "sellingSites",
  "kilos",
  "boxes",
  "newCustomers",
  "buyingCustomers",
  "products",
  "visitedCustomers",
] as const;

export type KpiField = (typeof KPI_FIELDS)[number];
export type KpiValues = Record<KpiField, number>;
export const PROGRESS_WIDGETS = [...KPI_FIELDS, "brandSales"] as const;
export type ProgressWidget = (typeof PROGRESS_WIDGETS)[number];
export const PRODUCT_GOAL_MEASURES = ["units", "kilos", "billing"] as const;
export type ProductGoalMeasure = (typeof PRODUCT_GOAL_MEASURES)[number];
export type ProductGoalValues = Record<ProductGoalMeasure, number>;

export const KPI_LABELS: Record<KpiField, string> = {
  billing: "Facturación neta sin IVA ($)",
  units: "Unidades vendidas",
  sellingSites: "Puntos de venta con venta",
  kilos: "KG/LT",
  boxes: "Cajas/bultos",
  newCustomers: "Clientes nuevos",
  buyingCustomers: "Ventas x cliente",
  products: "Cantidad de productos",
  visitedCustomers: "Clientes visitados",
};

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
  date?: string;
};

export type VisitSaleLink = { visitId: string; saleId: string };

export function emptyKpis(): KpiValues {
  return {
    billing: 0,
    units: 0,
    sellingSites: 0,
    kilos: 0,
    boxes: 0,
    newCustomers: 0,
    buyingCustomers: 0,
    products: 0,
    visitedCustomers: 0,
  };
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
export function invoiceDate(sale: SaleFact): string {
  if (sale.arcaStatus === "authorized" && sale.authorizedAt) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Argentina/Buenos_Aires",
    })
      .format(new Date(sale.authorizedAt))
      .slice(0, 10);
  }
  return sale.date.slice(0, 10);
}

/** La facturación puede caer en otro mes que la venta. */
export function monthlySellerKpis(
  sales: SaleFact[],
  month: string,
  range?: { from: string; to: string }
): Map<string, KpiValues> {
  const result = new Map<string, KpiValues>();
  for (const sale of sales) {
    const kpis = result.get(sale.sellerId) ?? emptyKpis();
    const date = invoiceDate(sale);
    if (
      isIssuedInvoice(sale) &&
      date.slice(0, 7) === month.slice(0, 7) &&
      (!range || (date >= range.from && date <= range.to))
    ) {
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

export type SoldLine = {
  saleId: string;
  productId: string;
  quantity: number;
  unitQuantity: number | null;
  subtotal: number;
  unit: string;
  unitsPerBox: number | null;
  brand: string | null;
  supplier?: string | null;
};

/** Los conteos distintos se hacen por vendedor; las líneas de ajustes se excluyen antes. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: computes independent counts and totals from scoped monthly facts
export function salesActivity({
  sales,
  lines,
  visits,
  firstSales,
  month,
  range,
}: {
  sales: SaleFact[];
  lines: SoldLine[];
  visits: VisitFact[];
  firstSales: Map<string, { month: string; sellerId: string; date?: string }>;
  month: string;
  range?: { from: string; to: string };
}): Map<
  string,
  {
    metrics: KpiValues;
    brands: Record<string, number>;
    brandUnits: Record<string, number>;
    brandMeasures: Record<string, ProductGoalValues>;
    suppliers: Record<string, ProductGoalValues>;
  }
> {
  const result = new Map<
    string,
    {
      metrics: KpiValues;
      brands: Record<string, number>;
      brandUnits: Record<string, number>;
      brandMeasures: Record<string, ProductGoalValues>;
      suppliers: Record<string, ProductGoalValues>;
    }
  >();
  const bySale = new Map(
    sales
      .filter(
        (sale) =>
          isSoldOrder(sale) &&
          sale.date.slice(0, 7) === month.slice(0, 7) &&
          (!range || (sale.date >= range.from && sale.date <= range.to))
      )
      .map((sale) => [sale.id, sale])
  );
  const buyers = new Map<string, Set<string>>();
  const newcomers = new Map<string, Set<string>>();
  const products = new Map<string, Set<string>>();
  const visited = new Map<string, Set<string>>();
  for (const sale of bySale.values()) {
    const record = result.get(sale.sellerId) ?? {
      metrics: emptyKpis(),
      brands: {},
      brandUnits: {},
      brandMeasures: {},
      suppliers: {},
    };
    if (sale.customerId) {
      const set = buyers.get(sale.sellerId) ?? new Set<string>();
      set.add(sale.customerId);
      buyers.set(sale.sellerId, set);
      const first = firstSales.get(sale.customerId);
      if (
        first?.month === month.slice(0, 7) &&
        first.sellerId === sale.sellerId &&
        (!range ||
          (first.date && first.date >= range.from && first.date <= range.to))
      ) {
        const newCustomers = newcomers.get(sale.sellerId) ?? new Set<string>();
        newCustomers.add(sale.customerId);
        newcomers.set(sale.sellerId, newCustomers);
      }
    }
    result.set(sale.sellerId, record);
  }
  for (const line of lines) {
    const sale = bySale.get(line.saleId);
    if (!sale) {
      continue;
    }
    const record = result.get(sale.sellerId) ?? {
      metrics: emptyKpis(),
      brands: {},
      brandUnits: {},
      brandMeasures: {},
      suppliers: {},
    };
    const quantity = Number.isFinite(line.quantity) ? line.quantity : 0;
    record.metrics.units += soldUnits(quantity, line.unit);
    if (line.unit === "KG" || line.unit === "LT") {
      record.metrics.kilos += line.unitQuantity ?? quantity;
    }
    if (
      line.unit === "CAJA" &&
      line.unitsPerBox !== null &&
      Number.isSafeInteger(line.unitsPerBox) &&
      line.unitsPerBox > 0
    ) {
      record.metrics.boxes += Math.floor(
        Math.max(0, quantity) / line.unitsPerBox
      );
    }
    const set = products.get(sale.sellerId) ?? new Set<string>();
    set.add(line.productId);
    products.set(sale.sellerId, set);
    if (line.brand) {
      record.brands[line.brand] =
        (record.brands[line.brand] ?? 0) + line.subtotal;
      record.brandUnits[line.brand] =
        (record.brandUnits[line.brand] ?? 0) + soldUnits(quantity, line.unit);
    }
    const kilos =
      line.unit === "KG" || line.unit === "LT"
        ? (line.unitQuantity ?? quantity)
        : 0;
    const accumulate = (
      bucket: Record<string, ProductGoalValues>,
      key: string
    ) => {
      const values = bucket[key] ?? { units: 0, kilos: 0, billing: 0 };
      values.units += soldUnits(quantity, line.unit);
      values.kilos += kilos;
      values.billing += line.subtotal;
      bucket[key] = values;
    };
    if (line.brand) {
      accumulate(record.brandMeasures, line.brand);
    }
    if (line.supplier) {
      accumulate(record.suppliers, line.supplier);
    }
    result.set(sale.sellerId, record);
  }
  for (const visit of visits) {
    if (!visit.checkedIn) {
      continue;
    }
    const set = visited.get(visit.sellerId) ?? new Set<string>();
    set.add(visit.customerId);
    visited.set(visit.sellerId, set);
  }
  for (const [sellerId, record] of result) {
    record.metrics.buyingCustomers = buyers.get(sellerId)?.size ?? 0;
    record.metrics.newCustomers = newcomers.get(sellerId)?.size ?? 0;
    record.metrics.products = products.get(sellerId)?.size ?? 0;
    record.metrics.visitedCustomers = visited.get(sellerId)?.size ?? 0;
  }
  for (const [sellerId, customers] of visited) {
    if (!result.has(sellerId)) {
      const metrics = emptyKpis();
      metrics.visitedCustomers = customers.size;
      result.set(sellerId, {
        metrics,
        brands: {},
        brandUnits: {},
        brandMeasures: {},
        suppliers: {},
      });
    }
  }
  return result;
}
