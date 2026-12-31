import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import {
  aggregate,
  applyFilters,
  type FactRow,
  filterOptions,
  type ReportRow,
} from "./aggregate";
import {
  type Dataset,
  datasetById,
  datasetsFor,
  type MeasureFormat,
  PERIOD_PRESETS,
  type ReportSpec,
  sanitizeSpec,
  withSalesDate,
} from "./catalog";
import { ESTIMATED_SALES_MEASURES_NOTE } from "./dashboard-measures";
import { excludeReportRows, type ReportExclusions } from "./exclusions";
import { createDatasetReader, type LoadResult, MAX_ROWS } from "./loaders";
import {
  type DateRange,
  formatRange,
  previousRange,
  resolveRange,
} from "./periods";
import { readReportSettings } from "./report-settings";
import { canUseReports, shouldScopeReportRows } from "./scope";
import {
  addSellerGoalMeasures,
  hasSellerGoals,
  validateSellerGoalSpec,
} from "./seller-goal-measures";

export type ReportColumn = {
  key: string;
  label: string;
  format: MeasureFormat;
  /** Se puede sumar entre grupos (tiene sentido el % del total). */
  additive: boolean;
};

export type ReportResult = {
  spec: ReportSpec;
  title: string;
  datasetLabel: string;
  periodLabel: string | null;
  range: DateRange | null;
  previousRange: DateRange | null;
  groupLabel: string | null;
  splitLabel: string | null;
  measures: ReportColumn[];
  rows: ReportRow[];
  totals: Record<string, number>;
  previousTotals: Record<string, number> | null;
  /** Valores del período anterior por fila (misma clave), para comparar. */
  previousByKey: Record<string, Record<string, number>> | null;
  series: string[];
  groupCount: number;
  factCount: number;
  filterOptions: Record<string, string[]>;
  notes: string[];
};

export type ReportAccess = {
  orgSlug: string;
  organizationId: string;
  userId: string;
  userName: string;
  isManager: boolean;
  permissions: string[];
  sellerReportsEnabled: boolean;
  reportSettings?: Awaited<ReturnType<typeof readReportSettings>>;
  /** El rol vendedor conserva su cartera aunque tenga permisos adicionales. */
  isSeller?: boolean;
};

export function reportCanEnter(
  permissions: string[],
  sellerReportsEnabled: boolean,
  isSeller: boolean
): boolean {
  if (!isSeller) {
    return canUseReports(permissions, sellerReportsEnabled);
  }
  return (
    sellerReportsEnabled &&
    canUseReports(
      permissions.filter(
        (permission) =>
          permission !== "organization.admin" && permission !== "reports.manage"
      ),
      true
    )
  );
}

export async function resolveReportAccess(
  orgSlug: string
): Promise<ReportAccess> {
  const supabase = await createClient();
  const [{ data: auth }, permissionResult, organization] = await Promise.all([
    supabase.auth.getUser(),
    supabase.rpc("get_user_org_permissions_by_slug", {
      target_org_slug: orgSlug,
    }),
    getOrganizationBySlug(orgSlug, supabase),
  ]);
  if (!(auth.user && organization?.id) || permissionResult.error) {
    throw new ReportError("No tenés acceso a los reportes.");
  }
  const { data: membership, error: membershipError } = await supabase
    .from("organization_members")
    .select("user_id, role_id")
    .eq("organization_id", organization.id)
    .eq("user_id", auth.user.id)
    .eq("is_active", true)
    .is("disabled_at", null)
    .maybeSingle();
  if (membershipError || !membership) {
    throw new ReportError("No tenés acceso a los reportes.");
  }
  if (!membership.role_id) {
    throw new ReportError("No se pudo comprobar tu rol en la organización.");
  }
  const { data: role, error: roleError } = await createAdminClient()
    .from("roles")
    .select("key")
    .eq("id", membership.role_id)
    .eq("organization_id", organization.id)
    .maybeSingle();
  if (roleError || !role?.key) {
    throw new ReportError("No se pudo comprobar tu rol en la organización.");
  }
  const isSeller = role.key === "vendedor";
  const permissions = (permissionResult.data ?? []) as string[];
  const reportSettings = await readReportSettings(organization.id);
  const sellerReportsEnabled = reportSettings.seller_reports_enabled;
  if (!reportCanEnter(permissions, sellerReportsEnabled, isSeller)) {
    throw new ReportError("No tenés permiso para ver reportes.");
  }
  return {
    orgSlug,
    organizationId: organization.id,
    userId: auth.user.id,
    userName:
      (auth.user.user_metadata?.full_name as string | undefined) ??
      auth.user.email ??
      "Usuario",
    isManager: !isSeller && permissions.includes("organization.admin"),
    permissions,
    sellerReportsEnabled,
    reportSettings,
    isSeller,
  };
}

/** Fuentes que este usuario puede usar. */
export function availableDatasets(access: ReportAccess): Dataset[] {
  const permissions = access.isSeller
    ? access.permissions.filter(
        (permission) =>
          permission !== "organization.admin" && permission !== "reports.manage"
      )
    : access.permissions;
  return reportCanEnter(
    access.permissions,
    access.sellerReportsEnabled,
    access.isSeller === true
  )
    ? datasetsFor(permissions, access.isManager && !access.isSeller)
        .filter((dataset) => !access.isSeller || dataset.sellerScoped)
        .map((dataset) => ({
          ...dataset,
          measures: access.isSeller
            ? dataset.measures
            : dataset.measures.filter(
                (measure) =>
                  !(
                    measure.key.startsWith("meta_") ||
                    measure.key.startsWith("cumplimiento_")
                  )
              ),
        }))
    : [];
}

export class ReportError extends Error {}

function todayInArgentina(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
}

function periodText(
  spec: ReportSpec,
  range: DateRange,
  dateLabel?: string
): string {
  const preset = PERIOD_PRESETS.find((p) => p.key === spec.period);
  const period =
    spec.period === "personalizado" || !preset
      ? formatRange(range)
      : `${preset.label} (${formatRange(range)})`;
  return dateLabel ? `${dateLabel}: ${period}` : period;
}

function defaultTitle(dataset: Dataset, spec: ReportSpec): string {
  const measure = dataset.measures.find((m) => m.key === spec.measures[0]);
  const group = dataset.dimensions.find((d) => d.key === spec.groupBy);
  const by = group ? ` por ${group.label.toLowerCase()}` : "";
  return `${measure?.label ?? dataset.label}${by}`;
}

function byKey(rows: ReportRow[]): Record<string, Record<string, number>> {
  return Object.fromEntries(rows.map((r) => [r.key, r.values]));
}

function compareWith(
  rows: FactRow[] | null,
  dataset: Dataset,
  spec: ReportSpec
): {
  previousTotals: Record<string, number> | null;
  previousByKey: Record<string, Record<string, number>> | null;
} {
  if (!rows) {
    return { previousTotals: null, previousByKey: null };
  }
  const agg = aggregate(rows, dataset, { ...spec, limit: null });
  // Comparar fila a fila solo tiene sentido si no se agrupa por fecha.
  const byDate = dataset.dimensions.some(
    (d) => d.key === spec.groupBy && d.type === "date"
  );
  return {
    previousTotals: agg.totals,
    previousByKey: byDate ? null : byKey(agg.rows),
  };
}

function reportNotes(current: LoadResult, scoped: boolean): string[] {
  const notes = [...current.notes];
  if (current.truncated) {
    notes.push(
      `Hay más de ${MAX_ROWS.toLocaleString("es-AR")} registros: el reporte usa los primeros. Achicá el período para ver todo.`
    );
  }
  if (scoped) {
    notes.push("Ves solo los datos de tu cartera.");
  }
  return notes;
}

function measureColumns(dataset: Dataset, spec: ReportSpec): ReportColumn[] {
  return spec.measures
    .map((key) => dataset.measures.find((m) => m.key === key))
    .filter((m): m is Dataset["measures"][number] => Boolean(m))
    .map((m) => ({
      key: m.key,
      label: m.label,
      format: m.format,
      additive:
        m.format !== "percent" &&
        (m.agg.kind === "sum" || m.agg.kind === "count"),
    }));
}

/**
 * Valida el pedido contra lo que este usuario puede ver: la fuente y las
 * métricas (un vendedor no ve datos generales de la empresa).
 */
function validateGoalReportSpec(spec: ReportSpec, isSeller: boolean) {
  if (hasSellerGoals(spec) && spec.groupBy === "fecha") {
    spec.grain = "mes";
  }
  if (hasSellerGoals(spec)) {
    spec.limit = null;
    if (
      spec.sort &&
      (spec.sort.by.startsWith("meta_") ||
        spec.sort.by.startsWith("cumplimiento_"))
    ) {
      spec.sort = { by: "label", dir: "asc" };
    }
  }
  try {
    validateSellerGoalSpec(spec, isSeller);
  } catch (error) {
    throw new ReportError(
      error instanceof Error ? error.message : "Medida inválida."
    );
  }
}

export function checkedSpec(access: ReportAccess, input: Partial<ReportSpec>) {
  const spec = sanitizeSpec(input);
  if (!spec) {
    throw new ReportError("Elegí qué datos querés ver.");
  }
  const dataset = availableDatasets(access).find((d) => d.id === spec.dataset);
  if (!dataset) {
    const label =
      datasetById(spec.dataset)?.label.toLowerCase() ?? "esos datos";
    throw new ReportError(`No tenés permiso para ver ${label}.`);
  }
  const allowed = new Set(dataset.measures.map((m) => m.key));
  const measures = spec.measures.filter((m) => allowed.has(m));
  const validated = {
    ...spec,
    measures: measures.length ? measures : dataset.defaultMeasures,
    sort:
      spec.sort && spec.sort.by !== "label" && !allowed.has(spec.sort.by)
        ? null
        : spec.sort,
  };
  validateGoalReportSpec(validated, access.isSeller === true);
  return {
    spec: validated,
    dataset,
  };
}

function aggregateWithGoalActuals(
  rows: FactRow[],
  dataset: Dataset,
  spec: ReportSpec
) {
  let actualForGoals: string[] = [];
  if (hasSellerGoals(spec)) {
    actualForGoals =
      spec.dataset === "ventas"
        ? ["facturacion"]
        : ["__goal_units_actual", "kilos", "importe"];
  }
  const aggSpec = {
    ...spec,
    measures: [...new Set([...spec.measures, ...actualForGoals])],
  };
  const aggregateDataset =
    hasSellerGoals(spec) && spec.dataset === "ventas_productos"
      ? {
          ...dataset,
          measures: [
            ...dataset.measures,
            {
              key: "__goal_units_actual",
              label: "Unidades de la meta",
              format: "number" as const,
              agg: { kind: "sum" as const, field: "__goal_units_actual" },
            },
          ],
        }
      : dataset;
  return aggregate(rows, aggregateDataset, aggSpec);
}

function omitGoalComparison(
  comparison: ReturnType<typeof compareWith>,
  spec: ReportSpec
) {
  if (!hasSellerGoals(spec)) {
    return;
  }
  for (const key of spec.measures.filter(
    (measure) =>
      measure.startsWith("meta_") || measure.startsWith("cumplimiento_")
  )) {
    if (comparison.previousTotals) {
      delete comparison.previousTotals[key];
    }
    for (const row of Object.values(comparison.previousByKey ?? {})) {
      delete row[key];
    }
  }
}

function loadReportPeriods(
  read: ReturnType<typeof createDatasetReader>,
  dataset: Dataset,
  spec: ReportSpec,
  periods: { today: string; range: DateRange | null; prev: DateRange | null }
) {
  const { today, range, prev } = periods;
  return Promise.all([
    read(dataset.id, range ?? { from: today, to: today }, spec.measures),
    prev ? read(dataset.id, prev, spec.measures) : Promise.resolve(null),
  ]).catch((error: unknown) => {
    console.error(`Reportes: no se pudo leer ${dataset.id}`, error);
    throw new ReportError(
      `No pude leer ${dataset.label.toLowerCase()}: ${error instanceof Error ? error.message : "error de la base"}`
    );
  });
}

function resultNotes(
  current: LoadResult,
  scoped: boolean,
  spec: ReportSpec,
  periods: { current: FactRow[]; previous: FactRow[] | null }
) {
  const notes = reportNotes(current, scoped);
  const estimated = (row: FactRow) => row.__estimated_sales_measure === 1;
  if (
    spec.measures.some((key) =>
      ["kilos", "cumplimiento_kilos"].includes(key)
    ) &&
    (periods.current.some(estimated) || periods.previous?.some(estimated))
  ) {
    notes.push(ESTIMATED_SALES_MEASURES_NOTE);
  }
  if (hasSellerGoals(spec)) {
    notes.push(
      "Se suma la meta mensual completa de cada mes incluido, incluso si el período contiene días parciales. El cumplimiento usa la fecha y el importe del reporte, que pueden diferir de Mi progreso."
    );
  }
  return notes;
}

/** Corre un reporte con los permisos y la cartera del usuario. */
export async function runReport(
  access: ReportAccess,
  input: Partial<ReportSpec>,
  options: { withoutSession?: boolean } = {}
): Promise<ReportResult> {
  const { spec, dataset: source } = checkedSpec(access, input);
  const settings =
    access.reportSettings ?? (await readReportSettings(access.organizationId));
  const dataset = withSalesDate(source, settings.report_sales_by_dispatch);
  const today = todayInArgentina();
  const scoped =
    (access.isSeller && dataset.sellerScoped) ||
    shouldScopeReportRows(
      dataset.id,
      dataset.sellerScoped,
      access.permissions,
      access.sellerReportsEnabled
    );
  const read = createDatasetReader({
    // Lectura con la clave de servicio: el permiso a la fuente ya se chequeó
    // arriba y cada consulta filtra por organización (y cartera si es vendedor).
    db: createAdminClient() as unknown as SupabaseClient,
    userDb: (options.withoutSession
      ? createAdminClient()
      : await createClient()) as unknown as SupabaseClient,
    organizationId: access.organizationId,
    orgSlug: access.orgSlug,
    salesByDispatch: settings.report_sales_by_dispatch,
    today,
    restrictToUserId: scoped ? access.userId : null,
  });

  const range = dataset.dated ? resolveRange(spec, today) : null;
  const prev = range && spec.compare ? previousRange(range, spec.period) : null;
  const [current, previous] = await loadReportPeriods(read, dataset, spec, {
    today,
    range,
    prev,
  });

  const exclusions: ReportExclusions = settings;
  const visibleRows = excludeReportRows(current.rows, exclusions);

  const filtered = applyFilters(visibleRows, spec.filters, dataset, spec.grain);
  let result = aggregateWithGoalActuals(filtered, dataset, spec);
  if (hasSellerGoals(spec) && range) {
    result = await addSellerGoalMeasures({
      result,
      spec,
      range,
      organizationId: access.organizationId,
      userId: access.userId,
    });
  }
  const previousRows = previous
    ? applyFilters(
        excludeReportRows(previous.rows, exclusions),
        spec.filters,
        dataset,
        spec.grain
      )
    : null;
  const comparison = compareWith(previousRows, dataset, spec);
  omitGoalComparison(comparison, spec);

  return {
    spec,
    title: spec.title || defaultTitle(dataset, spec),
    datasetLabel: dataset.label,
    periodLabel: range ? periodText(spec, range, dataset.dateLabel) : "Hoy",
    range,
    previousRange: prev,
    groupLabel:
      dataset.dimensions.find((d) => d.key === spec.groupBy)?.label ?? null,
    splitLabel:
      dataset.dimensions.find((d) => d.key === spec.splitBy)?.label ?? null,
    measures: measureColumns(dataset, spec),
    rows: result.rows,
    totals: result.totals,
    ...comparison,
    series: result.series,
    groupCount: result.groupCount,
    factCount: filtered.length,
    filterOptions: filterOptions(visibleRows, dataset),
    notes: resultNotes(current, scoped, spec, {
      current: filtered,
      previous: previousRows,
    }),
  };
}
