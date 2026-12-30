import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { createClient } from "@/lib/supabase/server";
import { todayInArgentina } from "../service/commercial-ai.service";
import {
  addDays,
  agingBuckets,
  type CollectionGoals,
  type CollectionStage,
  DEFAULT_GOALS,
  type GoalCheck,
  type GroupRow,
  goalChecks,
  groupRows,
  indexFacts,
  type MonthRow,
  monthlySeries,
  type PaymentPromise,
  type PromiseRow,
  promiseRows,
  promiseSummary,
  realCollectionDays,
  type Snapshot,
  type StageCustomer,
  sanitizeStages,
  snapshotAt,
  stageCustomers,
} from "./collections";
import { loadReceivableFacts } from "./loaders";
import {
  availableDatasets,
  type ReportAccess,
  ReportError,
} from "./run-report";

/* Tablero de cobranzas con los permisos y la cartera del usuario. */

const DATASET = "deuda_clientes";

export type CollectionSettings = {
  goals: CollectionGoals;
  stages: CollectionStage[];
};

export type CollectionsData = {
  today: string;
  isManager: boolean;
  now: Snapshot;
  monthStart: Snapshot;
  diasCobro: number | null;
  diasCobroAnterior: number | null;
  /** Este mes: vencido + lo que vence, y lo cobrado. */
  thisMonth: MonthRow;
  months: MonthRow[];
  aging: { bucket: string; saldo: number; clientes: number }[];
  bySeller: GroupRow[];
  byZone: GroupRow[];
  byCustomer: GroupRow[];
  stages: StageCustomer[];
  promises: PromiseRow[];
  promiseSummary: ReturnType<typeof promiseSummary>;
  goals: GoalCheck[];
  settings: CollectionSettings;
  notes: string[];
};

type Row = Record<string, unknown>;
const num = (v: unknown) => (v == null || v === "" ? null : Number(v));

export async function loadCollectionSettings(
  db: SupabaseClient,
  organizationId: string
): Promise<CollectionSettings> {
  const { data } = await db
    .from("collection_settings")
    .select("*")
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (!data) {
    return { goals: DEFAULT_GOALS, stages: sanitizeStages(null) };
  }
  return {
    goals: {
      overdueMax: num(data.overdue_max),
      overduePctMax: num(data.overdue_pct_max),
      dsoMax: num(data.dso_max),
    },
    stages: sanitizeStages(data.stages),
  };
}

async function loadPromises(
  db: SupabaseClient,
  organizationId: string,
  customers: Map<string, { cliente: string; vendedor: string }>
): Promise<PaymentPromise[]> {
  const { data } = await db
    .from("collection_promises")
    .select("*")
    .eq("organization_id", organizationId)
    .is("cancelled_at", null)
    .gte("promised_date", addDays(todayInArgentina(), -120))
    .order("promised_date")
    .limit(2000);
  const rows = (data ?? []) as Row[];
  const ids = [...new Set(rows.map((r) => String(r.created_by ?? "")))].filter(
    Boolean
  );
  const names = new Map<string, string>();
  for (const id of ids) {
    try {
      const { data: u } = await db.auth.admin.getUserById(id);
      names.set(
        id,
        (u.user?.user_metadata?.full_name as string | undefined) ??
          u.user?.email ??
          "Usuario"
      );
    } catch {
      names.set(id, "Usuario");
    }
  }
  return rows
    .filter((r) => customers.has(String(r.customer_id)))
    .map((r) => {
      const c = customers.get(String(r.customer_id));
      return {
        id: String(r.id),
        customerId: String(r.customer_id),
        cliente: c?.cliente ?? "Cliente",
        vendedor: c?.vendedor ?? "Sin asignar",
        amount: Number(r.amount) || 0,
        date: String(r.promised_date).slice(0, 10),
        createdAt: String(r.created_at).slice(0, 10),
        note: (r.note as string) || null,
        createdBy: names.get(String(r.created_by ?? "")) ?? "Usuario",
        cancelled: Boolean(r.cancelled_at),
      };
    });
}

export async function loadCollections(
  access: ReportAccess,
  options: { sellerId?: string | null } = {}
): Promise<CollectionsData> {
  if (!availableDatasets(access).some((d) => d.id === DATASET)) {
    throw new ReportError("No tenés permiso para ver la cuenta corriente.");
  }
  const today = todayInArgentina();
  const admin = createAdminClient() as unknown as SupabaseClient;
  const facts = await loadReceivableFacts({
    db: admin,
    userDb: (await createClient()) as unknown as SupabaseClient,
    organizationId: access.organizationId,
    orgSlug: access.orgSlug,
    today,
    restrictToUserId: access.isManager ? null : access.userId,
  });
  const sellerId = access.isManager ? (options.sellerId ?? null) : null;
  const receivables = sellerId
    ? facts.receivables.filter((r) => r.vendedorId === sellerId)
    : facts.receivables;
  const keep = new Set(receivables.map((r) => r.id));
  const payments = facts.payments.filter((p) => keep.has(p.receivableId));
  const idx = indexFacts(receivables, payments);

  const customers = new Map(
    receivables.map((r) => [
      r.customerId,
      { cliente: r.cliente ?? "Cliente", vendedor: r.vendedor },
    ])
  );
  const [settings, rawPromises] = await Promise.all([
    loadCollectionSettings(admin, access.organizationId),
    loadPromises(admin, access.organizationId, customers),
  ]);
  const promises = promiseRows(idx, rawPromises, today);
  const now = snapshotAt(idx, today);
  const months = monthlySeries(idx, today, 12);
  const notes: string[] = [];
  if (facts.truncated) {
    notes.push("Hay muchísimos comprobantes: el tablero usa los primeros.");
  }
  if (!receivables.length) {
    notes.push("Todavía no hay comprobantes a cobrar.");
  }
  return {
    today,
    isManager: access.isManager,
    now,
    monthStart: snapshotAt(idx, addDays(`${today.slice(0, 7)}-01`, -1)),
    diasCobro: realCollectionDays(idx, addDays(today, -90), today),
    diasCobroAnterior: realCollectionDays(
      idx,
      addDays(today, -180),
      addDays(today, -91)
    ),
    thisMonth: months.at(-1) as MonthRow,
    months,
    aging: agingBuckets(idx, today),
    bySeller: groupRows(idx, today, "vendedor"),
    byZone: groupRows(idx, today, "zona"),
    byCustomer: groupRows(idx, today, "cliente").slice(0, 200),
    stages: stageCustomers(idx, today, settings.stages, promises),
    promises,
    promiseSummary: promiseSummary(promises),
    goals: goalChecks(settings.goals, now),
    settings,
    notes,
  };
}
