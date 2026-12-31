import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { createClient } from "@/lib/supabase/server";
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
import { ESTIMATED_SALES_MEASURES_NOTE } from "./dashboard-measures";
import { excludeReportRows } from "./exclusions";
import { createDatasetReader, MAX_ROWS } from "./loaders";
import { readReportSettings } from "./report-settings";
import {
  availableDatasets,
  type ReportAccess,
  ReportError,
} from "./run-report";

function todayInArgentina(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
}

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
  salesByDispatch: boolean;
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
  notes: string[];
};

const DATASET = "ventas_productos";

function monthStart(today: string): string {
  return `${today.slice(0, 7)}-01`;
}

export async function loadKpiGoals(
  admin: SupabaseClient,
  organizationId: string,
  periodMonth: string
): Promise<{ goals: KpiGoal[]; revenue: Map<string, number> }> {
  const [
    { data: kpis, error: kpiError },
    { data: amounts, error: amountsError },
  ] = await Promise.all([
    admin
      .from("report_dashboard_kpi_goals" as never)
      .select("seller_id, kind, supplier, ref, target")
      .eq("organization_id", organizationId)
      .eq("period_month", periodMonth),
    admin
      .from("seller_progress_goals")
      .select("seller_id, target_amount, metric_targets")
      .eq("organization_id", organizationId)
      .eq("period_month", periodMonth),
  ]);
  if (kpiError) {
    throw new ReportError(
      "Para ver los objetivos del tablero hay que aplicar la migración de Tablero comercial."
    );
  }
  if (
    amountsError &&
    !["PGRST205", "42P01", "42703", "PGRST204"].includes(
      amountsError.code ?? ""
    )
  ) {
    throw new ReportError(amountsError.message);
  }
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
    metric_targets?: { sellingSites?: number } | null;
  }[]) {
    // Los objetivos de facturación bruta anteriores no son netos: no reutilizarlos.
    if (row.metric_targets?.sellingSites !== undefined) {
      revenue.set(row.seller_id ?? "equipo", Number(row.target_amount) || 0);
    }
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

async function activeSellers(
  db: SupabaseClient,
  organizationId: string
): Promise<{ id: string; name: string }[]> {
  const { data, error } = await db
    .from("organization_members")
    .select("user_id")
    .eq("organization_id", organizationId)
    .eq("is_active", true)
    .is("disabled_at", null);
  if (error) {
    throw new ReportError(error.message);
  }
  return Promise.all(
    (data ?? []).map(async ({ user_id }) => {
      const { data: account, error: userError } =
        await db.auth.admin.getUserById(user_id);
      if (userError) {
        throw new ReportError(userError.message);
      }
      return {
        id: user_id,
        name: String(
          account.user?.user_metadata?.full_name ||
            account.user?.email ||
            "Vendedor"
        ),
      };
    })
  );
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: dashboard combines tenant-scoped sales, goals, volumetric flags and seller views
export async function loadDashboard(
  access: ReportAccess,
  options: DashboardOptions = {}
): Promise<DashboardData> {
  if (!availableDatasets(access).some((d) => d.id === DATASET)) {
    throw new ReportError("No tenés permiso para ver las ventas.");
  }
  const today = todayInArgentina();
  const isManager = access.isManager && !access.isSeller;
  const admin = createAdminClient() as unknown as SupabaseClient;
  const exclusions =
    access.reportSettings ?? (await readReportSettings(access.organizationId));
  const salesByDispatch = exclusions.report_sales_by_dispatch;
  const read = createDatasetReader({
    salesByDispatch,
    db: admin,
    userDb: (options.withoutSession
      ? createAdminClient()
      : await createClient()) as unknown as SupabaseClient,
    organizationId: access.organizationId,
    orgSlug: access.orgSlug,
    today,
    restrictToUserId: isManager ? null : access.userId,
  });
  const [loaded, { goals, revenue }, flagsResult, members] = await Promise.all([
    read(DATASET, { from: dashboardFrom(today), to: today }),
    loadKpiGoals(admin, access.organizationId, monthStart(today)),
    admin
      .from("report_dashboard_customer_flags" as never)
      .select("customer_id")
      .eq("organization_id", access.organizationId)
      .eq("volumetric", true),
    isManager ? activeSellers(admin, access.organizationId) : [],
  ]);
  const excludedSellers = new Set(exclusions.report_excluded_seller_ids);
  const visibleGoals = goals.filter(
    (goal) => !(goal.sellerId && excludedSellers.has(goal.sellerId))
  );
  const visibleRevenue = new Map(
    [...revenue].filter(([seller]) => !excludedSellers.has(seller))
  );
  if (flagsResult.error) {
    throw new ReportError(flagsResult.error.message);
  }
  const volumetric = new Set(
    ((flagsResult.data ?? []) as unknown as { customer_id: string }[]).map(
      (row) => row.customer_id
    )
  );
  const allRows = excludeReportRows(loaded.rows, exclusions).map((row) => ({
    ...row,
    vendedor_id: row.vendedor_id,
    unidades:
      row.unidad_medida === "UN" || row.unidad_medida === "CAJA"
        ? row.unidades
        : 0,
    volumetrico: volumetric.has(String(row.cliente_id)) ? 1 : 0,
  }));

  const sellerId = isManager ? (options.sellerId ?? null) : access.userId;
  const sellerIds = sellerId ? [sellerId] : null;
  // El vendedor ya viene filtrado por su cartera; el gerente elige zona.
  const rows =
    isManager && sellerId
      ? allRows.filter((r) => String(r.vendedor_id ?? "") === sellerId)
      : allRows;
  const supplier = options.supplier?.trim() || null;
  const dashboard = buildDashboard({
    rows,
    today,
    goals: visibleGoals,
    revenueTarget: revenueTargetFor(visibleRevenue, sellerIds),
    sellerIds,
    supplier,
  });
  const sellers = isManager
    ? [
        ...new Map(
          [
            ...sellersFrom(allRows, visibleGoals, [...visibleRevenue.keys()]),
            ...members.filter((m) => !excludedSellers.has(m.id)),
          ].map((s) => [s.id, s])
        ).values(),
      ].sort((a, b) => a.name.localeCompare(b.name, "es"))
    : [{ id: access.userId, name: access.userName }];
  const scopedGoals = sellerId
    ? visibleGoals.filter((g) => g.sellerId === sellerId)
    : visibleGoals;
  const notes: string[] = [];
  if (
    rows.some(
      (row: FactRow) =>
        row.unidad_medida !== "LT" && row.__estimated_sales_measure === 1
    )
  ) {
    notes.push(ESTIMATED_SALES_MEASURES_NOTE);
  }
  if (loaded.truncated) {
    notes.push(
      `Hay más de ${MAX_ROWS.toLocaleString("es-AR")} líneas de venta en 4 meses: el tablero usa las primeras.`
    );
  }
  return {
    ...dashboard,
    salesByDispatch,
    isManager,
    sellerId,
    hasGoals:
      scopedGoals.length > 0 ||
      revenueTargetFor(visibleRevenue, sellerIds) !== null,
    zones:
      isManager && !sellerId
        ? zoneSummary(allRows, {
            today,
            goals: visibleGoals,
            revenueTargets: visibleRevenue,
            sellers: sellers.filter(
              (s) =>
                allRows.some((r) => r.vendedor_id === s.id) ||
                goalTarget(visibleGoals, [s.id], () => true) !== null ||
                visibleRevenue.has(s.id)
            ),
          })
        : null,
    sellers,
    options: optionsFrom(allRows),
    // Keep excluded-zone goals editable in Configuración; calculations above
    // use only visibleGoals. Saving a draft must not silently delete them.
    goals: isManager ? goals : scopedGoals,
    revenueGoals: Object.fromEntries(
      isManager
        ? visibleRevenue
        : [...visibleRevenue].filter(([id]) => id === access.userId)
    ),
    notes,
  };
}
