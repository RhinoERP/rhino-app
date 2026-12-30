import type { FactRow } from "./aggregate";

/*
 * Tablero comercial (cálculos puros, sin base de datos). Toma las líneas de
 * venta de los últimos 4 meses (fuente "ventas por producto") y arma:
 *  - el avance del mes contra los objetivos (unidades, puntos de venta,
 *    facturación neta), con la tendencia y el ritmo diario para llegar;
 *  - la evolución de los últimos meses y el peso de cada categoría;
 *  - los proveedores clave con sus marcas;
 *  - el comprador / no comprador.
 * Los clientes volumétricos suman a la facturación, no a unidades ni puntos
 * de venta.
 */

export const KPI_GOAL_KINDS = [
  "unidades",
  "puntos_venta",
  "kilos",
  "cajas",
  "categoria",
  "proveedor_clientes",
  "marca_clientes",
  "marca_unidades",
] as const;
export type KpiGoalKind = (typeof KPI_GOAL_KINDS)[number];

export type KpiGoal = {
  sellerId: string | null;
  kind: KpiGoalKind;
  supplier: string;
  ref: string;
  target: number;
};

export const MONTHS_BACK = 4;
const TOP_PRODUCTS = 5;
const TOP_CUSTOMERS = 10;
const LAST_BUYS = 3;

/* ============ Calendario ============ */

export type WorkCalendar = {
  /** Días hábiles del mes (lunes a viernes). */
  total: number;
  /** Hábiles transcurridos, contando hoy. */
  worked: number;
  remaining: number;
};

function isWeekday(year: number, month: number, day: number): boolean {
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday !== 0 && weekday !== 6;
}

/** Días hábiles del mes de `today` (AAAA-MM-DD). No descuenta feriados. */
export function workCalendar(today: string): WorkCalendar {
  const [year, month, day] = today.split("-").map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  let total = 0;
  let worked = 0;
  for (let d = 1; d <= last; d++) {
    if (isWeekday(year, month, d)) {
      total += 1;
      if (d <= day) {
        worked += 1;
      }
    }
  }
  return { total, worked, remaining: total - worked };
}

/** Los últimos meses terminando en el de `today`: ["2026-09", …, "2026-12"]. */
export function monthKeys(today: string, count = MONTHS_BACK): string[] {
  const [year, month] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(year, month - 1 - (count - 1 - i), 1));
    return date.toISOString().slice(0, 7);
  });
}

/** Primer día del mes más viejo del tablero. */
export function dashboardFrom(today: string): string {
  return `${monthKeys(today)[0]}-01`;
}

const MONTH_NAMES = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

export function monthShort(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return `${MONTH_NAMES[month - 1]} ${String(year).slice(2)}`;
}

/* ============ Avance contra objetivo ============ */

export type Progress = {
  actual: number;
  target: number | null;
  /** % del objetivo ya hecho. */
  pct: number | null;
  /** Cómo cierra el mes si sigue a este ritmo (solo lo que se acumula). */
  trend: number | null;
  trendPct: number | null;
  /** Cuánto hay que hacer por día hábil que queda para llegar. */
  dailyPace: number | null;
};

export function progress(
  actual: number,
  target: number | null | undefined,
  calendar: WorkCalendar,
  cumulative = true
): Progress {
  const goal = target && target > 0 ? target : null;
  let trend: number | null = null;
  if (cumulative) {
    trend =
      calendar.worked > 0 ? (actual / calendar.worked) * calendar.total : 0;
  }
  return {
    actual,
    target: goal,
    pct: goal ? (actual / goal) * 100 : null,
    trend,
    trendPct: goal && trend !== null ? (trend / goal) * 100 : null,
    dailyPace:
      goal && calendar.remaining > 0
        ? Math.max(0, goal - actual) / calendar.remaining
        : null,
  };
}

/* ============ Lectura de filas ============ */

const text = (row: FactRow, key: string) => String(row[key] ?? "").trim();
const num = (row: FactRow, key: string) => Number(row[key]) || 0;
const same = (a: string, b: string) =>
  a.localeCompare(b, "es", { sensitivity: "base" }) === 0;

const monthOf = (row: FactRow) => text(row, "fecha").slice(0, 7);
const isVolumetric = (row: FactRow) => num(row, "volumetrico") === 1;

export function matchesSupplier(row: FactRow, supplier: string): boolean {
  return same(text(row, "proveedor"), supplier);
}

/** La marca del objetivo puede ser la marca del producto o el producto. */
export function matchesBrand(row: FactRow, ref: string): boolean {
  return same(text(row, "marca"), ref) || same(text(row, "producto"), ref);
}

/** Suma de los objetivos de los vendedores en pantalla (o el del equipo). */
export function goalTarget(
  goals: KpiGoal[],
  sellerIds: string[] | null,
  match: (goal: KpiGoal) => boolean
): number | null {
  const matching = goals.filter(match);
  const bySeller = matching.filter(
    (g) => g.sellerId && (!sellerIds || sellerIds.includes(g.sellerId))
  );
  if (bySeller.length) {
    return bySeller.reduce((sum, g) => sum + g.target, 0);
  }
  if (sellerIds) {
    return null;
  }
  const team = matching.find((g) => !g.sellerId);
  return team ? team.target : null;
}

type MonthTotals = {
  units: number;
  kilos: number;
  revenue: number;
  outlets: Set<string>;
};

function totalsByMonth(rows: FactRow[], months: string[]) {
  const totals = new Map<string, MonthTotals>(
    months.map((m) => [
      m,
      { units: 0, kilos: 0, revenue: 0, outlets: new Set() },
    ])
  );
  for (const row of rows) {
    const bucket = totals.get(monthOf(row));
    if (!bucket) {
      continue;
    }
    bucket.revenue += num(row, "importe");
    if (!isVolumetric(row)) {
      bucket.units += num(row, "unidades");
      bucket.kilos += num(row, "kilos_kg");
      bucket.outlets.add(text(row, "cliente_id"));
    }
  }
  return totals;
}

/* ============ Categorías ============ */

export type CategoryView = {
  name: string;
  units: number;
  unitsShare: number;
  revenue: number;
  revenueShare: number;
  goal: Progress | null;
  top: { name: string; units: number }[];
};

function categoryViews(
  rows: FactRow[],
  goals: KpiGoal[],
  sellerIds: string[] | null,
  calendar: WorkCalendar
): CategoryView[] {
  const byCategory = new Map<
    string,
    { units: number; revenue: number; products: Map<string, number> }
  >();
  let units = 0;
  let revenue = 0;
  for (const row of rows) {
    const name = text(row, "categoria") || "Sin categoría";
    const entry = byCategory.get(name) ?? {
      units: 0,
      revenue: 0,
      products: new Map(),
    };
    const rowUnits = isVolumetric(row) ? 0 : num(row, "unidades");
    entry.units += rowUnits;
    entry.revenue += num(row, "importe");
    const product = text(row, "producto") || "Sin nombre";
    entry.products.set(product, (entry.products.get(product) ?? 0) + rowUnits);
    byCategory.set(name, entry);
    units += rowUnits;
    revenue += num(row, "importe");
  }
  return [...byCategory.entries()]
    .map(([name, entry]) => {
      const target = goalTarget(
        goals,
        sellerIds,
        (g) => g.kind === "categoria" && same(g.ref, name)
      );
      return {
        name,
        units: entry.units,
        unitsShare: units ? (entry.units / units) * 100 : 0,
        revenue: entry.revenue,
        revenueShare: revenue ? (entry.revenue / revenue) * 100 : 0,
        goal: target ? progress(entry.units, target, calendar) : null,
        top: [...entry.products.entries()]
          .filter(([, u]) => u > 0)
          .sort((a, b) => b[1] - a[1])
          .slice(0, TOP_PRODUCTS)
          .map(([product, u]) => ({ name: product, units: u })),
      };
    })
    .sort((a, b) => b.revenue - a.revenue);
}

/* ============ Proveedores clave ============ */

export type BrandView = {
  ref: string;
  customers: Progress;
  units: Progress;
};

export type SupplierView = {
  name: string;
  customers: Progress;
  units: number;
  brands: BrandView[];
};

/** Proveedores con algún objetivo cargado este mes. */
export function keySuppliers(goals: KpiGoal[]): string[] {
  const names: string[] = [];
  for (const goal of goals) {
    if (goal.supplier && !names.some((n) => same(n, goal.supplier))) {
      names.push(goal.supplier);
    }
  }
  return names;
}

function brandRefs(goals: KpiGoal[], supplier: string): string[] {
  const refs: string[] = [];
  for (const goal of goals) {
    if (
      (goal.kind === "marca_clientes" || goal.kind === "marca_unidades") &&
      same(goal.supplier, supplier) &&
      !refs.some((r) => same(r, goal.ref))
    ) {
      refs.push(goal.ref);
    }
  }
  return refs;
}

function countBuyers(rows: FactRow[]): { customers: number; units: number } {
  const customers = new Set<string>();
  let units = 0;
  for (const row of rows) {
    if (isVolumetric(row)) {
      continue;
    }
    customers.add(text(row, "cliente_id"));
    units += num(row, "unidades");
  }
  return { customers: customers.size, units };
}

function supplierViews(
  monthRows: FactRow[],
  goals: KpiGoal[],
  sellerIds: string[] | null,
  calendar: WorkCalendar
): SupplierView[] {
  return keySuppliers(goals).map((supplier) => {
    const rows = monthRows.filter((r) => matchesSupplier(r, supplier));
    const all = countBuyers(rows);
    const forSupplier = (kind: KpiGoalKind, ref = "") =>
      goalTarget(
        goals,
        sellerIds,
        (g) => g.kind === kind && same(g.supplier, supplier) && same(g.ref, ref)
      );
    return {
      name: supplier,
      customers: progress(
        all.customers,
        forSupplier("proveedor_clientes"),
        calendar,
        false
      ),
      units: all.units,
      brands: brandRefs(goals, supplier).map((ref) => {
        const brand = countBuyers(rows.filter((r) => matchesBrand(r, ref)));
        return {
          ref,
          customers: progress(
            brand.customers,
            forSupplier("marca_clientes", ref),
            calendar,
            false
          ),
          units: progress(
            brand.units,
            forSupplier("marca_unidades", ref),
            calendar
          ),
        };
      }),
    };
  });
}

/* ============ Comprador / no comprador ============ */

export const BUYER_STATUSES = [
  "dejo_de_comprar",
  "no_compro_mes",
  "en_baja",
  "nuevo",
  "en_alza",
] as const;
export type BuyerStatus = (typeof BUYER_STATUSES)[number];

export const BUYER_STATUS_LABELS: Record<BuyerStatus, string> = {
  dejo_de_comprar: "Dejó de comprar",
  no_compro_mes: "No compró este mes",
  en_baja: "En baja",
  nuevo: "Nuevo o reactivado",
  en_alza: "Activo (igual o más)",
};

/**
 * Estado del cliente según las unidades de cada mes (del más viejo al actual):
 * dejó de comprar = nada en los últimos 2 meses (pero sí antes); no compró
 * este mes = compró el mes pasado y este no; en baja = este mes menos que el
 * pasado; nuevo o reactivado = compra este mes y el pasado no; activo = igual
 * o más que el mes pasado.
 */
export function buyerStatus(monthly: number[]): BuyerStatus | null {
  const current = monthly.at(-1) ?? 0;
  const previous = monthly.at(-2) ?? 0;
  if (current > 0) {
    if (previous <= 0) {
      return "nuevo";
    }
    return current < previous ? "en_baja" : "en_alza";
  }
  if (previous > 0) {
    return "no_compro_mes";
  }
  return monthly.slice(0, -2).some((u) => u > 0) ? "dejo_de_comprar" : null;
}

export type BuyerRow = {
  id: string;
  name: string;
  seller: string;
  status: BuyerStatus;
  monthly: number[];
  /** Unidades de este mes menos las del mes pasado. */
  delta: number;
  volumetric: boolean;
  /** Lo último que compró (del proveedor filtrado, si hay). */
  lastBuys: { product: string; month: string; units: number }[];
  /** Actividad y ventas del período de cuatro meses del tablero. */
  sales?: number;
  revenue?: number;
  unitsSold?: number;
  kilosSold?: number;
  lastSale?: string | null;
  salesDetail?: { id: string; date: string; units: number; amount: number }[];
};

export type BuyerAnalysis = {
  months: string[];
  counts: Record<BuyerStatus, number>;
  volumetric: number;
  customers: BuyerRow[];
  topUp: BuyerRow[];
  topDown: BuyerRow[];
};

type CustomerAcc = {
  name: string;
  seller: string;
  volumetric: boolean;
  monthly: number[];
  products: Map<string, Map<string, number>>;
  sales: Set<string>;
  revenue: number;
  unitsSold: number;
  kilosSold: number;
  lastSale: string | null;
  salesDetail: Map<
    string,
    { id: string; date: string; units: number; amount: number }
  >;
};

function recordCustomerSale(acc: CustomerAcc, row: FactRow) {
  const saleId = text(row, "venta_id");
  const date = text(row, "fecha").slice(0, 10);
  const units = num(row, "unidades");
  const amount = num(row, "importe");
  if (saleId) {
    acc.sales.add(saleId);
    const sale = acc.salesDetail.get(saleId) ?? {
      id: saleId,
      date,
      units: 0,
      amount: 0,
    };
    sale.units += units;
    sale.amount += amount;
    acc.salesDetail.set(saleId, sale);
  }
  acc.revenue += amount;
  acc.unitsSold += units;
  if (date && (!acc.lastSale || date > acc.lastSale)) {
    acc.lastSale = date;
  }
}

function accumulateCustomers(rows: FactRow[], months: string[]) {
  const customers = new Map<string, CustomerAcc>();
  for (const row of rows) {
    const index = months.indexOf(monthOf(row));
    const id = text(row, "cliente_id");
    if (index < 0 || !id) {
      continue;
    }
    const acc = customers.get(id) ?? {
      name: text(row, "cliente") || "Sin nombre",
      seller: text(row, "vendedor") || "Sin asignar",
      volumetric: isVolumetric(row),
      monthly: months.map(() => 0),
      products: new Map(),
      sales: new Set<string>(),
      revenue: 0,
      unitsSold: 0,
      kilosSold: 0,
      lastSale: null,
      salesDetail: new Map(),
    };
    const units = num(row, "unidades") || (num(row, "importe") > 0 ? 1 : 0);
    recordCustomerSale(acc, row);
    acc.kilosSold += num(row, "kilos_kg");
    acc.monthly[index] += units;
    const month = months[index];
    const byProduct = acc.products.get(month) ?? new Map<string, number>();
    const product = text(row, "producto") || "Sin nombre";
    byProduct.set(product, (byProduct.get(product) ?? 0) + units);
    acc.products.set(month, byProduct);
    customers.set(id, acc);
  }
  return customers;
}

function lastBuysOf(acc: CustomerAcc, months: string[]) {
  const month = [...months].reverse().find((m) => acc.products.has(m));
  if (!month) {
    return [];
  }
  return [...(acc.products.get(month)?.entries() ?? [])]
    .sort((a, b) => b[1] - a[1])
    .slice(0, LAST_BUYS)
    .map(([product, units]) => ({ product, month, units }));
}

const STATUS_ORDER = new Map(BUYER_STATUSES.map((s, i) => [s, i]));

export function buyerAnalysis(rows: FactRow[], today: string): BuyerAnalysis {
  const months = monthKeys(today);
  const counts = Object.fromEntries(
    BUYER_STATUSES.map((s) => [s, 0])
  ) as Record<BuyerStatus, number>;
  const customers: BuyerRow[] = [];
  let volumetric = 0;
  for (const [id, acc] of accumulateCustomers(rows, months)) {
    const status = buyerStatus(acc.monthly);
    if (!status) {
      continue;
    }
    if (acc.volumetric) {
      volumetric += 1;
    } else {
      counts[status] += 1;
    }
    customers.push({
      id,
      name: acc.name,
      seller: acc.seller,
      status,
      monthly: acc.monthly,
      delta: (acc.monthly.at(-1) ?? 0) - (acc.monthly.at(-2) ?? 0),
      volumetric: acc.volumetric,
      lastBuys: lastBuysOf(acc, months),
      sales: acc.sales.size,
      revenue: acc.revenue,
      unitsSold: acc.unitsSold,
      kilosSold: acc.kilosSold,
      lastSale: acc.lastSale,
      salesDetail: [...acc.salesDetail.values()].sort((a, b) =>
        b.date.localeCompare(a.date)
      ),
    });
  }
  customers.sort(
    (a, b) =>
      Number(a.volumetric) - Number(b.volumetric) ||
      (STATUS_ORDER.get(a.status) ?? 0) - (STATUS_ORDER.get(b.status) ?? 0) ||
      a.delta - b.delta
  );
  const regular = customers.filter((c) => !c.volumetric);
  return {
    months,
    counts,
    volumetric,
    customers,
    topUp: regular
      .filter((c) => c.delta > 0)
      .sort((a, b) => b.delta - a.delta)
      .slice(0, TOP_CUSTOMERS),
    topDown: regular
      .filter((c) => c.delta < 0)
      .sort((a, b) => a.delta - b.delta)
      .slice(0, TOP_CUSTOMERS),
  };
}

/* ============ Tablero ============ */

export type MonthPoint = {
  month: string;
  label: string;
  units: number;
  revenue: number;
  outlets: number;
  kilos?: number;
};

export type BreakdownKind = "categoria" | "producto" | "proveedor";
export type BreakdownMonth = {
  units: number;
  revenue: number;
  outlets: number;
  kilos?: number;
};
export type BreakdownRow = {
  key: string;
  name: string;
  months: BreakdownMonth[];
};
export type MonthlyBreakdown = Record<BreakdownKind, BreakdownRow[]>;

type BreakdownBucket = BreakdownMonth & { customers: Set<string> };
const BREAKDOWN_FALLBACK: Record<BreakdownKind, string> = {
  categoria: "Sin categoría",
  producto: "Sin producto",
  proveedor: "Sin proveedor",
};

function breakdownFor(
  rows: FactRow[],
  months: string[],
  kind: BreakdownKind
): BreakdownRow[] {
  const groups = new Map<
    string,
    { name: string; buckets: BreakdownBucket[] }
  >();
  const monthIndex = new Map(months.map((month, index) => [month, index]));
  for (const row of rows) {
    const index = monthIndex.get(monthOf(row));
    if (index === undefined) {
      continue;
    }
    const name = text(row, kind) || BREAKDOWN_FALLBACK[kind];
    const key = kind === "producto" ? text(row, "producto_id") || name : name;
    const entry = groups.get(key) ?? {
      name,
      buckets: months.map(() => ({
        units: 0,
        revenue: 0,
        outlets: 0,
        kilos: 0,
        customers: new Set<string>(),
      })),
    };
    const bucket = entry.buckets[index];
    bucket.revenue += num(row, "importe");
    if (!isVolumetric(row)) {
      bucket.units += num(row, "unidades");
      bucket.kilos = (bucket.kilos ?? 0) + num(row, "kilos_kg");
      bucket.customers.add(text(row, "cliente_id"));
    }
    groups.set(key, entry);
  }
  return [...groups]
    .map(([key, entry]) => ({
      key,
      name: entry.name,
      months: entry.buckets.map((bucket) => ({
        units: bucket.units,
        revenue: bucket.revenue,
        outlets: bucket.customers.size,
        kilos: bucket.kilos,
      })),
    }))
    .sort(
      (a, b) =>
        b.months.reduce((sum, month) => sum + month.revenue, 0) -
          a.months.reduce((sum, month) => sum + month.revenue, 0) ||
        a.name.localeCompare(b.name, "es")
    );
}

/** Cuatro meses por cada fuente, con el mismo alcance y criterios que Evolución. */
export function monthlyBreakdown(
  rows: FactRow[],
  months: string[]
): MonthlyBreakdown {
  return {
    categoria: breakdownFor(rows, months, "categoria"),
    producto: breakdownFor(rows, months, "producto"),
    proveedor: breakdownFor(rows, months, "proveedor"),
  };
}

export type DashboardResult = {
  month: string;
  today: string;
  calendar: WorkCalendar;
  units: Progress;
  kilos: Progress;
  boxes: Progress;
  outlets: Progress;
  revenue: Progress;
  avgPrice: number;
  evolution: MonthPoint[];
  breakdown: MonthlyBreakdown;
  categories: CategoryView[];
  suppliers: SupplierView[];
  buyers: BuyerAnalysis;
};

export type DashboardInput = {
  rows: FactRow[];
  today: string;
  goals: KpiGoal[];
  /** Objetivo en pesos (el de Objetivos), ya sumado para lo que se ve. */
  revenueTarget: number | null;
  /** Vendedores en pantalla (null = toda la empresa). */
  sellerIds: string[] | null;
  /** Proveedor para el comprador / no comprador (null = todos). */
  supplier: string | null;
};

export function buildDashboard(input: DashboardInput): DashboardResult {
  const { today, sellerIds } = input;
  const supplier = input.supplier?.trim() || null;
  const rows = supplier
    ? input.rows.filter((row) => matchesSupplier(row, supplier))
    : input.rows;
  const goals = supplier
    ? input.goals.filter(
        (goal) => goal.supplier && same(goal.supplier, supplier)
      )
    : input.goals;
  const calendar = workCalendar(today);
  const months = monthKeys(today);
  const month = months.at(-1) ?? today.slice(0, 7);
  const monthRows = rows.filter((r) => monthOf(r) === month);
  const totals = totalsByMonth(rows, months);
  const current = totals.get(month) ?? {
    units: 0,
    revenue: 0,
    outlets: new Set(),
    kilos: 0,
  };
  const target = (kind: KpiGoalKind) =>
    goalTarget(goals, sellerIds, (g) => g.kind === kind);
  const regularRows = monthRows.filter((row) => !isVolumetric(row));
  return {
    month,
    today,
    calendar,
    units: progress(current.units, target("unidades"), calendar),
    kilos: progress(
      regularRows.reduce((sum, row) => sum + num(row, "kilos_kg"), 0),
      target("kilos"),
      calendar
    ),
    boxes: progress(
      regularRows.reduce((sum, row) => sum + num(row, "cajas"), 0),
      target("cajas"),
      calendar
    ),
    outlets: progress(
      current.outlets.size,
      target("puntos_venta"),
      calendar,
      false
    ),
    revenue: progress(
      current.revenue,
      supplier ? null : input.revenueTarget,
      calendar
    ),
    avgPrice: current.units ? current.revenue / current.units : 0,
    evolution: months.map((m) => {
      const t = totals.get(m);
      return {
        month: m,
        label: monthShort(m),
        units: t?.units ?? 0,
        revenue: t?.revenue ?? 0,
        outlets: t?.outlets.size ?? 0,
        kilos: t?.kilos ?? 0,
      };
    }),
    breakdown: monthlyBreakdown(rows, months),
    categories: categoryViews(monthRows, goals, sellerIds, calendar),
    suppliers: supplierViews(monthRows, goals, sellerIds, calendar),
    buyers: buyerAnalysis(rows, today),
  };
}

/* ============ Resumen por zona (vendedor) ============ */

export type ZoneRow = {
  sellerId: string;
  name: string;
  units: Progress;
  outlets: Progress;
  revenue: Progress;
  suppliers: { name: string; customers: number; units: number }[];
};

export function zoneSummary(
  rows: FactRow[],
  input: {
    today: string;
    goals: KpiGoal[];
    revenueTargets: Map<string, number>;
    sellers: { id: string; name: string }[];
    supplier?: string | null;
  }
): ZoneRow[] {
  const { today, revenueTargets, sellers } = input;
  const supplier = input.supplier?.trim() || null;
  const goals = supplier
    ? input.goals.filter(
        (goal) => goal.supplier && same(goal.supplier, supplier)
      )
    : input.goals;
  const calendar = workCalendar(today);
  const month = today.slice(0, 7);
  const monthRows = rows.filter(
    (row) =>
      monthOf(row) === month && (!supplier || matchesSupplier(row, supplier))
  );
  const suppliers = keySuppliers(goals);
  return sellers.map((seller) => {
    const own = monthRows.filter((r) => text(r, "vendedor_id") === seller.id);
    const totals = countBuyers(own);
    const target = (kind: KpiGoalKind) =>
      goalTarget(goals, [seller.id], (g) => g.kind === kind);
    return {
      sellerId: seller.id,
      name: seller.name,
      units: progress(totals.units, target("unidades"), calendar),
      outlets: progress(
        totals.customers,
        target("puntos_venta"),
        calendar,
        false
      ),
      revenue: progress(
        own.reduce((sum, r) => sum + num(r, "importe"), 0),
        supplier ? null : (revenueTargets.get(seller.id) ?? null),
        calendar
      ),
      suppliers: suppliers.map((name) => ({
        name,
        ...countBuyers(own.filter((r) => matchesSupplier(r, name))),
      })),
    };
  });
}
