import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin-client";
import type { Aggregated } from "./aggregate";
import type { ReportSpec } from "./catalog";
import { type DateRange, dateBucket } from "./periods";

const GOAL_METRICS = ["facturacion", "unidades", "kilos"] as const;
type GoalMetric = (typeof GOAL_METRICS)[number];
const GOAL_FIELDS: Record<GoalMetric, string> = {
  facturacion: "billing",
  unidades: "units",
  kilos: "kilos",
};
const ACTUAL_FIELDS: Record<GoalMetric, string> = {
  facturacion: "importe",
  unidades: "__goal_units_actual",
  kilos: "kilos",
};
const isGoal = (key: string) =>
  key.startsWith("meta_") || key.startsWith("cumplimiento_");

export function hasSellerGoals(spec: ReportSpec) {
  return spec.measures.some(isGoal);
}

export function validateSellerGoalSpec(spec: ReportSpec, isSeller: boolean) {
  if (!hasSellerGoals(spec)) {
    return;
  }
  if (!(isSeller && ["ventas", "ventas_productos"].includes(spec.dataset))) {
    throw new Error(
      "Las metas del vendedor sólo están disponibles en sus reportes de ventas."
    );
  }
  if (
    spec.splitBy ||
    (spec.groupBy !== null &&
      spec.groupBy !== "vendedor" &&
      !(spec.groupBy === "fecha" && spec.grain === "mes") &&
      !(
        spec.dataset === "ventas_productos" &&
        ["marca", "proveedor"].includes(spec.groupBy)
      ))
  ) {
    throw new Error(
      "Para medir metas, agrupá por mes, vendedor, marca o proveedor, sin desglose adicional."
    );
  }
}

function monthsInRange(range: DateRange) {
  const months: string[] = [];
  const start = new Date(`${range.from.slice(0, 7)}-01T12:00:00Z`);
  const end = range.to.slice(0, 7);
  while (start.toISOString().slice(0, 7) <= end) {
    months.push(start.toISOString().slice(0, 7));
    start.setUTCMonth(start.getUTCMonth() + 1);
    if (months.length > 120) {
      throw new Error("El período de metas no puede superar 10 años.");
    }
  }
  return months;
}

type GoalRow = {
  period_month: string;
  metric_targets: Record<string, unknown> | null;
};

async function loadGoals(
  db: SupabaseClient,
  organizationId: string,
  userId: string,
  months: string[]
) {
  const rows: GoalRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("seller_progress_goals")
      .select("period_month, metric_targets")
      .eq("organization_id", organizationId)
      .eq("seller_id", userId)
      .gte("period_month", `${months[0]}-01`)
      .lte("period_month", `${months.at(-1)}-01`)
      .order("period_month")
      .range(from, from + 999);
    if (error) {
      if (
        ["42P01", "PGRST205", "42703", "PGRST204"].includes(error.code ?? "")
      ) {
        return new Map<string, Record<string, unknown>>();
      }
      throw new Error(`No se pudieron consultar las metas: ${error.message}`);
    }
    rows.push(...((data ?? []) as GoalRow[]));
    if ((data?.length ?? 0) < 1000) {
      break;
    }
  }
  return new Map(
    rows.map((goal) => [
      goal.period_month.slice(0, 7),
      goal.metric_targets ?? {},
    ])
  );
}

function goalValue(
  goal: Record<string, unknown>,
  metric: GoalMetric,
  kind: "general" | "marca" | "proveedor",
  ref: string
) {
  let values: Record<string, unknown> = goal;
  if (kind !== "general") {
    const collection = goal[kind === "marca" ? "brandGoals" : "supplierGoals"];
    const lookup =
      collection && typeof collection === "object"
        ? (collection as Record<string, unknown>)
        : {};
    const chosen = lookup[ref];
    values =
      chosen && typeof chosen === "object"
        ? (chosen as Record<string, unknown>)
        : {};
  } else if (!Object.hasOwn(goal, "sellingSites")) {
    return 0;
  }
  const amount = values[GOAL_FIELDS[metric]];
  return typeof amount === "number" && Number.isFinite(amount) ? amount : 0;
}

function targetFor(
  goals: Map<string, Record<string, unknown>>,
  months: string[],
  metric: GoalMetric,
  reference: { kind: "general" | "marca" | "proveedor"; ref: string }
) {
  return months.reduce((sum, month) => {
    const goal = goals.get(month);
    if (!goal) {
      return sum;
    }
    return sum + goalValue(goal, metric, reference.kind, reference.ref);
  }, 0);
}

function addMetrics(
  values: Record<string, number>,
  spec: ReportSpec,
  goal: (metric: GoalMetric) => number
) {
  for (const metric of GOAL_METRICS) {
    if (spec.dataset === "ventas" && metric !== "facturacion") {
      continue;
    }
    const target = goal(metric);
    if (spec.measures.includes(`meta_${metric}`)) {
      values[`meta_${metric}`] = target;
    }
    if (spec.measures.includes(`cumplimiento_${metric}`)) {
      const actualKey =
        spec.dataset === "ventas" ? "facturacion" : ACTUAL_FIELDS[metric];
      values[`cumplimiento_${metric}`] =
        target > 0 ? ((values[actualKey] ?? 0) / target) * 100 : 0;
    }
  }
}

async function supplierIdsByName(db: SupabaseClient, organizationId: string) {
  const supplierIds = new Map<string, string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("suppliers")
      .select("id, name")
      .eq("organization_id", organizationId)
      .order("id")
      .range(from, from + 999);
    if (error) {
      throw new Error(error.message);
    }
    for (const supplier of data ?? []) {
      const name = String(supplier.name);
      if (supplierIds.has(name)) {
        throw new Error(
          "Hay proveedores con el mismo nombre: agrupá las metas por mes o total."
        );
      }
      supplierIds.set(name, String(supplier.id));
    }
    if ((data?.length ?? 0) < 1000) {
      break;
    }
  }
  return supplierIds;
}

function addMissingMonths(result: Aggregated, months: string[]) {
  for (const month of months) {
    if (!result.rows.some((row) => row.key === month)) {
      result.rows.push({
        key: month,
        label: dateBucket(`${month}-01`, "mes").label,
        values: {},
      });
    }
  }
  result.rows.sort((a, b) => a.key.localeCompare(b.key));
}

/** Metas completas de cada mes incluido; nunca se repiten por cada comprobante. */
export async function addSellerGoalMeasures({
  result,
  spec,
  range,
  organizationId,
  userId,
}: {
  result: Aggregated;
  spec: ReportSpec;
  range: DateRange;
  organizationId: string;
  userId: string;
}): Promise<Aggregated> {
  const months = monthsInRange(range);
  const db = createAdminClient() as unknown as SupabaseClient;
  const goals = await loadGoals(db, organizationId, userId, months);
  const supplierIds =
    spec.groupBy === "proveedor"
      ? await supplierIdsByName(db, organizationId)
      : new Map<string, string>();
  if (spec.groupBy === "fecha") {
    addMissingMonths(result, months);
  }
  for (const row of result.rows) {
    const kind =
      spec.groupBy === "marca" || spec.groupBy === "proveedor"
        ? spec.groupBy
        : "general";
    const ref =
      kind === "proveedor" ? (supplierIds.get(row.label) ?? "") : row.label;
    const rowMonths = spec.groupBy === "fecha" ? [row.key] : months;
    addMetrics(row.values, spec, (metric) =>
      targetFor(goals, rowMonths, metric, { kind, ref })
    );
  }
  addMetrics(result.totals, spec, (metric) =>
    targetFor(goals, months, metric, { kind: "general", ref: "" })
  );
  result.groupCount = result.rows.length;
  return result;
}
