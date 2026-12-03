import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { createClient } from "@/lib/supabase/server";
import { todayInArgentina } from "../service/commercial-ai.service";
import type { FactRow } from "./aggregate";
import {
  buildDashboard,
  type DashboardResult,
  dashboardFrom,
  goalTarget,
  KPI_GOAL_KINDS,
  type KpiGoal,
  type KpiGoalKind,
  type ZoneRow,
  zoneSummary,
} from "./dashboard";
import { createDatasetReader, MAX_ROWS } from "./loaders";
import {
  availableDatasets,
  type ReportAccess,
  ReportError,
} from "./run-report";

/*
 * Tablero comercial: lee las líneas de venta de los últimos 4 meses con los
 * permisos y la cartera del usuario y arma el avance, el comprador / no
 * comprador, los proveedores clave y (para el gerente) el resumen por zona.
 */

export type DashboardOptions = {
  /** Gerente: ver un vendedor (zona) en particular. */
  sellerId?: string | null;
  /** Comprador / no comprador de un proveedor. */
  supplier?: string | null;
  withoutSession?: boolean;
};

export type DashboardData = DashboardResult & {
  isManager: boolean;
  sellerId: string | null;
  /** Hay algún objetivo cargado este mes para lo que se ve. */
  hasGoals: boolean;
  zones: ZoneRow[] | null;
  sellers: { id: string; name: string }[];
  /** Para elegir en filtros y objetivos. */
  options: {
    suppliers: string[];
    categories: string[];
    brandsBySupplier: Record<string, string[]>;
  };
  goals: KpiGoal[];
  revenueGoals: Record<string, number>;
  /** Venta en mostrador del mes (solo gerencia y si usan la caja). */
  counter: CounterSummary | null;
  notes: string[];
};

export type CounterSummary = {
  total: number;
  tickets: number;
  avgTicket: number;
  /** Mismos días del mes pasado. */
  previousTotal: number;
  previousTickets: number;
  top: { name: string; total: number; quantity: number }[];
};

type Reader = ReturnType<typeof createDatasetReader>;

/** Mismo día del mes pasado (o el último si no existe). */
function sameDayLastMonth(today: string): { from: string; to: string } {
  const [year, month, day] = today.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 2, 1));
  const last = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  const end = new Date(Date.UTC(year, month - 2, Math.min(day, last)));
  return {
    from: start.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
  };
}

const sumBy = (rows: FactRow[], key: string) =>
  rows.reduce((total, row) => total + (Number(row[key]) || 0), 0);

function topProducts(rows: FactRow[]) {
  const byProduct = new Map<string, { total: number; quantity: number }>();
  for (const row of rows) {
    const name = String(row.producto ?? "Sin nombre");
    const entry = byProduct.get(name) ?? { total: 0, quantity: 0 };
    entry.total += Number(row.total) || 0;
    entry.quantity += Number(row.cantidad) || 0;
    byProduct.set(name, entry);
  }
  return [...byProduct]
    .map(([name, v]) => ({ name, ...v }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);
}

/** El mostrador no es de un vendedor: no se muestra al filtrar por zona. */
function counterUnlessFiltered(
  access: ReportAccess,
  read: Reader,
  today: string,
  sellerId: string | null | undefined
): Promise<CounterSummary | null> {
  return sellerId
    ? Promise.resolve(null)
    : loadCounter(access, read, today).catch(() => null);
}

/** Mostrador del mes contra los mismos días del mes pasado. */
async function loadCounter(
  access: ReportAccess,
  read: Reader,
  today: string
): Promise<CounterSummary | null> {
  const datasets = availableDatasets(access).map((d) => d.id);
  if (!(access.isManager && datasets.includes("mostrador"))) {
    return null;
  }
  const [current, previous, products] = await Promise.all([
    read("mostrador", { from: monthStart(today), to: today }),
    read("mostrador", sameDayLastMonth(today)),
    datasets.includes("mostrador_productos")
      ? read("mostrador_productos", { from: monthStart(today), to: today })
      : Promise.resolve({ rows: [] as FactRow[], truncated: false, notes: [] }),
  ]);
  if (!(current.rows.length || previous.rows.length)) {
    return null;
  }
  const total = sumBy(current.rows, "total");
  return {
    total,
    tickets: current.rows.length,
    avgTicket: current.rows.length ? total / current.rows.length : 0,
    previousTotal: sumBy(previous.rows, "total"),
    previousTickets: previous.rows.length,
    top: topProducts(products.rows),
  };
}

const DATASET = "ventas_productos";

function monthStart(today: string): string {
  return `${today.slice(0, 7)}-01`;
}

export async function loadKpiGoals(
  admin: SupabaseClient,
  organizationId: string,
  periodMonth: string
): Promise<{ goals: KpiGoal[]; revenue: Map<string, number> }> {
  const [{ data: kpis }, { data: amounts }] = await Promise.all([
    admin
      .from("commercial_ai_kpi_goals" as never)
      .select("seller_id, kind, supplier, ref, target")
      .eq("organization_id", organizationId)
      .eq("period_month", periodMonth),
    admin
      .from("commercial_ai_goals")
      .select("seller_id, target_amount")
      .eq("organization_id", organizationId)
      .eq("period_month", periodMonth),
  ]);
  const goals = (
    (kpis ?? []) as unknown as {
      seller_id: string | null;
      kind: string;
      supplier: string;
      ref: string;
      target: number;
    }[]
  )
    .filter((g) => KPI_GOAL_KINDS.includes(g.kind as KpiGoalKind))
    .map((g) => ({
      sellerId: g.seller_id,
      kind: g.kind as KpiGoalKind,
      supplier: g.supplier ?? "",
      ref: g.ref ?? "",
      target: Number(g.target) || 0,
    }));
  const revenue = new Map<string, number>();
  for (const row of (amounts ?? []) as {
    seller_id: string | null;
    target_amount: number;
  }[]) {
    revenue.set(row.seller_id ?? "equipo", Number(row.target_amount) || 0);
  }
  return { goals, revenue };
}

function revenueTargetFor(
  revenue: Map<string, number>,
  sellerIds: string[] | null
): number | null {
  if (sellerIds) {
    const sum = sellerIds.reduce((s, id) => s + (revenue.get(id) ?? 0), 0);
    return sum || null;
  }
  let sum = 0;
  for (const [key, value] of revenue) {
    if (key !== "equipo") {
      sum += value;
    }
  }
  return sum || revenue.get("equipo") || null;
}

const sorted = (values: Iterable<string>) =>
  [...values].sort((a, b) => a.localeCompare(b, "es"));

function optionsFrom(rows: FactRow[]) {
  const suppliers = new Set<string>();
  const categories = new Set<string>();
  const brands = new Map<string, Set<string>>();
  for (const row of rows) {
    const supplier = String(row.proveedor ?? "").trim();
    const category = String(row.categoria ?? "").trim();
    if (category) {
      categories.add(category);
    }
    if (!supplier) {
      continue;
    }
    suppliers.add(supplier);
    const set = brands.get(supplier) ?? new Set<string>();
    const brand = String(row.marca ?? "").trim();
    set.add(brand || String(row.producto ?? "").trim());
    brands.set(supplier, set);
  }
  return {
    suppliers: sorted(suppliers),
    categories: sorted(categories),
    brandsBySupplier: Object.fromEntries(
      [...brands].map(([s, set]) => [s, sorted(set).filter(Boolean)])
    ),
  };
}

function sellersFrom(rows: FactRow[], goals: KpiGoal[], extra: string[]) {
  const names = new Map<string, string>();
  for (const row of rows) {
    const id = row.vendedor_id ? String(row.vendedor_id) : "";
    if (id && !names.has(id)) {
      names.set(id, String(row.vendedor ?? "Vendedor"));
    }
  }
  for (const id of [...goals.map((g) => g.sellerId ?? ""), ...extra]) {
    if (id && id !== "equipo" && !names.has(id)) {
      names.set(id, "Vendedor");
    }
  }
  return [...names]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export async function loadDashboard(
  access: ReportAccess,
  options: DashboardOptions = {}
): Promise<DashboardData> {
  if (!availableDatasets(access).some((d) => d.id === DATASET)) {
    throw new ReportError("No tenés permiso para ver las ventas.");
  }
  const today = todayInArgentina();
  const admin = createAdminClient() as unknown as SupabaseClient;
  const read = createDatasetReader({
    db: admin,
    userDb: (options.withoutSession
      ? createAdminClient()
      : await createClient()) as unknown as SupabaseClient,
    organizationId: access.organizationId,
    orgSlug: access.orgSlug,
    today,
    restrictToUserId: access.isManager ? null : access.userId,
  });
  const [loaded, { goals, revenue }, counter] = await Promise.all([
    read(DATASET, { from: dashboardFrom(today), to: today }),
    loadKpiGoals(admin, access.organizationId, monthStart(today)),
    counterUnlessFiltered(access, read, today, options.sellerId),
  ]);

  const sellerId = access.isManager
    ? (options.sellerId ?? null)
    : access.userId;
  const sellerIds = sellerId ? [sellerId] : null;
  // El vendedor ya viene filtrado por su cartera; el gerente elige zona.
  const rows =
    access.isManager && sellerId
      ? loaded.rows.filter((r) => String(r.vendedor_id ?? "") === sellerId)
      : loaded.rows;
  const supplier = options.supplier?.trim() || null;
  const dashboard = buildDashboard({
    rows,
    today,
    goals,
    revenueTarget: revenueTargetFor(revenue, sellerIds),
    sellerIds,
    supplier,
  });
  const sellers = access.isManager
    ? sellersFrom(loaded.rows, goals, [...revenue.keys()])
    : [{ id: access.userId, name: access.userName }];
  const scopedGoals = sellerId
    ? goals.filter((g) => g.sellerId === sellerId)
    : goals;
  const notes: string[] = [];
  if (loaded.truncated) {
    notes.push(
      `Hay más de ${MAX_ROWS.toLocaleString("es-AR")} líneas de venta en 4 meses: el tablero usa las primeras.`
    );
  }
  return {
    ...dashboard,
    isManager: access.isManager,
    sellerId,
    hasGoals:
      scopedGoals.length > 0 || revenueTargetFor(revenue, sellerIds) !== null,
    zones:
      access.isManager && !sellerId
        ? zoneSummary(loaded.rows, {
            today,
            goals,
            revenueTargets: revenue,
            sellers: sellers.filter(
              (s) =>
                loaded.rows.some((r) => r.vendedor_id === s.id) ||
                goalTarget(goals, [s.id], () => true) !== null ||
                revenue.has(s.id)
            ),
          })
        : null,
    sellers,
    options: optionsFrom(loaded.rows),
    goals,
    revenueGoals: Object.fromEntries(revenue),
    counter,
    notes,
  };
}
