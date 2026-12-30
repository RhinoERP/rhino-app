/*
 * Tablero de cobranzas: DSO, morosidad mes a mes, proyectado vs cobrado,
 * etapas de gestión por antigüedad, compromisos de pago y objetivos.
 * Puro (sin base de datos) para poder testearlo.
 */

import type { PaymentFact, ReceivableFact } from "./loaders";

export type CollectionStage = {
  /** Desde cuántos días de vencido entra en esta etapa. */
  days: number;
  label: string;
  action: string;
};

export const DEFAULT_STAGES: CollectionStage[] = [
  { days: 1, label: "Recordatorio", action: "Mandar un recordatorio" },
  { days: 15, label: "Llamado", action: "Llamar al cliente" },
  { days: 30, label: "Visita", action: "El vendedor pasa a cobrar" },
  {
    days: 60,
    label: "Bloqueo",
    action: "Frenar las ventas y pasar a gestión especial",
  },
];

export type CollectionGoals = {
  /** Deuda vencida máxima ($). */
  overdueMax: number | null;
  /** % de la deuda que puede estar vencida. */
  overduePctMax: number | null;
  /** Días promedio de cobranza (DSO) máximos. */
  dsoMax: number | null;
};

export const DEFAULT_GOALS: CollectionGoals = {
  overdueMax: null,
  overduePctMax: null,
  dsoMax: null,
};

export type PaymentPromise = {
  id: string;
  customerId: string;
  cliente: string;
  vendedor: string;
  amount: number;
  /** Fecha prometida (YYYY-MM-DD). */
  date: string;
  /** Cuándo se registró (YYYY-MM-DD). */
  createdAt: string;
  note: string | null;
  createdBy: string;
  cancelled: boolean;
};

export type PromiseStatus = "pendiente" | "cumplido" | "incumplido";

export type PromiseRow = PaymentPromise & {
  status: PromiseStatus;
  paid: number;
};

const DAY_MS = 86_400_000;
const AGING = [
  "Por vencer",
  "1 a 30 días",
  "31 a 60 días",
  "61 a 90 días",
  "Más de 90 días",
];

const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const daysBetween = (from: string, to: string) =>
  Math.round((toMs(to) - toMs(from)) / DAY_MS);
export const addDays = (d: string, n: number) =>
  new Date(toMs(d) + n * DAY_MS).toISOString().slice(0, 10);

function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

function prevMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}

/** Los últimos `n` meses terminando en el de `today` (YYYY-MM). */
export function lastMonths(today: string, n: number): string[] {
  const out: string[] = [];
  let m = today.slice(0, 7);
  for (let i = 0; i < n; i++) {
    out.unshift(m);
    m = prevMonth(m);
  }
  return out;
}

type Index = {
  receivables: ReceivableFact[];
  byId: Map<string, ReceivableFact>;
  /** Cobros de cada comprobante, ordenados por fecha. */
  pays: Map<string, PaymentFact[]>;
  payments: PaymentFact[];
};

export function indexFacts(
  receivables: ReceivableFact[],
  payments: PaymentFact[]
): Index {
  const pays = new Map<string, PaymentFact[]>();
  for (const p of payments) {
    const list = pays.get(p.receivableId) ?? [];
    list.push(p);
    pays.set(p.receivableId, list);
  }
  for (const list of pays.values()) {
    list.sort((a, b) => a.date.localeCompare(b.date));
  }
  return {
    receivables,
    byId: new Map(receivables.map((r) => [r.id, r])),
    pays,
    payments,
  };
}

/** Lo que faltaba cobrar de un comprobante al cierre de `day`. */
export function pendingAt(idx: Index, r: ReceivableFact, day: string): number {
  if (r.issued > day) {
    return 0;
  }
  let pending = r.pending;
  for (const p of idx.pays.get(r.id) ?? []) {
    if (p.date > day) {
      pending += p.amount;
    }
  }
  const cap = r.total > 0 ? r.total : pending;
  return Math.max(0, Math.min(pending, cap));
}

export type Snapshot = {
  saldo: number;
  vencido: number;
  porVencer: number;
  pctVencido: number | null;
  facturado90: number;
  dso: number | null;
};

/** Saldo, vencido y DSO a una fecha (DSO = saldo ÷ ventas de 90 días × 90). */
export function snapshotAt(
  idx: Index,
  day: string,
  filter: (r: ReceivableFact) => boolean = () => true
): Snapshot {
  const since = addDays(day, -90);
  let saldo = 0;
  let vencido = 0;
  let facturado90 = 0;
  for (const r of idx.receivables) {
    if (!filter(r)) {
      continue;
    }
    if (r.issued > since && r.issued <= day) {
      facturado90 += r.total;
    }
    const p = pendingAt(idx, r, day);
    saldo += p;
    if (r.due && r.due < day) {
      vencido += p;
    }
  }
  return {
    saldo,
    vencido,
    porVencer: saldo - vencido,
    pctVencido: saldo > 0 ? vencido / saldo : null,
    facturado90,
    dso: facturado90 > 0 ? (saldo / facturado90) * 90 : null,
  };
}

/** Días reales de cobro: promedio ponderado entre emisión y cobro. */
export function realCollectionDays(
  idx: Index,
  from: string,
  to: string,
  filter: (r: ReceivableFact) => boolean = () => true
): number | null {
  let weight = 0;
  let total = 0;
  for (const p of idx.payments) {
    if (p.date < from || p.date > to || p.amount <= 0) {
      continue;
    }
    const r = idx.byId.get(p.receivableId);
    if (!(r && filter(r))) {
      continue;
    }
    total += Math.max(0, daysBetween(r.issued, p.date)) * p.amount;
    weight += p.amount;
  }
  return weight > 0 ? total / weight : null;
}

export type MonthRow = {
  month: string;
  saldo: number;
  vencido: number;
  pctVencido: number | null;
  dso: number | null;
  facturado: number;
  cobrado: number;
  /** Lo que había que cobrar en el mes: vencido al empezar + lo que vencía. */
  proyectado: number;
  /** Cobrado de eso que había que cobrar. */
  cobradoProyectado: number;
  efectividad: number | null;
};

function projectedFor(
  idx: Index,
  start: string,
  end: string
): { proyectado: number; cobrado: number } {
  const before = addDays(start, -1);
  let proyectado = 0;
  let cobrado = 0;
  for (const r of idx.receivables) {
    if (!r.due || r.due > end || r.issued > end) {
      continue;
    }
    const base = r.issued >= start ? r.total : pendingAt(idx, r, before);
    if (base <= 0) {
      continue;
    }
    proyectado += base;
    let paid = 0;
    for (const p of idx.pays.get(r.id) ?? []) {
      if (p.date >= start && p.date <= end) {
        paid += p.amount;
      }
    }
    cobrado += Math.min(base, paid);
  }
  return { proyectado, cobrado };
}

function monthTotals(
  idx: Index,
  start: string,
  end: string
): { facturado: number; cobrado: number } {
  let facturado = 0;
  for (const r of idx.receivables) {
    if (r.issued >= start && r.issued <= end) {
      facturado += r.total;
    }
  }
  let cobrado = 0;
  for (const p of idx.payments) {
    if (p.date >= start && p.date <= end) {
      cobrado += p.amount;
    }
  }
  return { facturado, cobrado };
}

export function monthlySeries(
  idx: Index,
  today: string,
  months = 12
): MonthRow[] {
  return lastMonths(today, months).map((month) => {
    const start = `${month}-01`;
    const end = monthEnd(month) < today ? monthEnd(month) : today;
    const snap = snapshotAt(idx, end);
    const { facturado, cobrado } = monthTotals(idx, start, end);
    const proj = projectedFor(idx, start, monthEnd(month));
    return {
      month,
      saldo: snap.saldo,
      vencido: snap.vencido,
      pctVencido: snap.pctVencido,
      dso: snap.dso,
      facturado,
      cobrado,
      proyectado: proj.proyectado,
      cobradoProyectado: proj.cobrado,
      efectividad: proj.proyectado > 0 ? proj.cobrado / proj.proyectado : null,
    };
  });
}

export function agingOf(due: string | null, today: string): string {
  if (!due || due >= today) {
    return AGING[0];
  }
  const d = daysBetween(due, today);
  if (d <= 30) {
    return AGING[1];
  }
  if (d <= 60) {
    return AGING[2];
  }
  return d <= 90 ? AGING[3] : AGING[4];
}

export function agingBuckets(
  idx: Index,
  today: string
): { bucket: string; saldo: number; clientes: number }[] {
  const map = new Map(
    AGING.map((b) => [b, { saldo: 0, clientes: new Set<string>() }])
  );
  for (const r of idx.receivables) {
    if (r.pending <= 0) {
      continue;
    }
    const g = map.get(agingOf(r.due, today));
    if (g) {
      g.saldo += r.pending;
      g.clientes.add(r.customerId);
    }
  }
  return AGING.map((bucket) => {
    const g = map.get(bucket);
    return { bucket, saldo: g?.saldo ?? 0, clientes: g?.clientes.size ?? 0 };
  });
}

export type GroupBy = "vendedor" | "zona" | "cliente";

export type GroupRow = {
  key: string;
  saldo: number;
  vencido: number;
  pctVencido: number | null;
  dso: number | null;
  cobrado90: number;
  diasCobro: number | null;
  clientes: number;
};

const groupKey: Record<GroupBy, (r: ReceivableFact) => string> = {
  vendedor: (r) => r.vendedor || "Sin asignar",
  zona: (r) => r.localidad || "Sin zona",
  cliente: (r) => r.cliente || "Sin nombre",
};

export function groupRows(idx: Index, today: string, by: GroupBy): GroupRow[] {
  const keyOf = groupKey[by];
  const keys = new Set(idx.receivables.map(keyOf));
  const from = addDays(today, -90);
  const rows: GroupRow[] = [];
  for (const key of keys) {
    const filter = (r: ReceivableFact) => keyOf(r) === key;
    const snap = snapshotAt(idx, today, filter);
    let cobrado90 = 0;
    for (const p of idx.payments) {
      const r = idx.byId.get(p.receivableId);
      if (r && p.date > from && p.date <= today && filter(r)) {
        cobrado90 += p.amount;
      }
    }
    if (snap.saldo <= 0 && cobrado90 <= 0) {
      continue;
    }
    const clientes = new Set(
      idx.receivables
        .filter((r) => filter(r) && r.pending > 0)
        .map((r) => r.customerId)
    ).size;
    rows.push({
      key,
      saldo: snap.saldo,
      vencido: snap.vencido,
      pctVencido: snap.pctVencido,
      dso: snap.dso,
      cobrado90,
      diasCobro: realCollectionDays(idx, from, today, filter),
      clientes,
    });
  }
  return rows.sort((a, b) => b.vencido - a.vencido || b.saldo - a.saldo);
}

// ─── Etapas de gestión ─────────────────────────────────────────────────────

export type StageCustomer = {
  customerId: string;
  cliente: string;
  vendedor: string;
  zona: string;
  diasVencido: number;
  vencido: number;
  saldo: number;
  ultimoCobro: string | null;
  stage: CollectionStage;
  promise: PromiseRow | null;
};

export function stageFor(
  days: number,
  stages: CollectionStage[]
): CollectionStage | null {
  let found: CollectionStage | null = null;
  for (const s of [...stages].sort((a, b) => a.days - b.days)) {
    if (days >= s.days) {
      found = s;
    }
  }
  return found;
}

type Acc = {
  r: ReceivableFact;
  oldest: string;
  vencido: number;
  saldo: number;
};

function accumulateDebt(idx: Index, today: string): Map<string, Acc> {
  const acc = new Map<string, Acc>();
  for (const r of idx.receivables) {
    if (r.pending <= 0) {
      continue;
    }
    const a = acc.get(r.customerId) ?? {
      r,
      oldest: today,
      vencido: 0,
      saldo: 0,
    };
    a.saldo += r.pending;
    if (r.due && r.due < today) {
      a.vencido += r.pending;
      if (r.due < a.oldest) {
        a.oldest = r.due;
      }
    }
    acc.set(r.customerId, a);
  }
  return acc;
}

function lastPayments(idx: Index): Map<string, string> {
  const lastPay = new Map<string, string>();
  for (const p of idx.payments) {
    if ((lastPay.get(p.customerId) ?? "") < p.date) {
      lastPay.set(p.customerId, p.date);
    }
  }
  return lastPay;
}

export function stageCustomers(
  idx: Index,
  today: string,
  stages: CollectionStage[],
  promises: PromiseRow[]
): StageCustomer[] {
  const acc = accumulateDebt(idx, today);
  const lastPay = lastPayments(idx);
  const openPromise = new Map(
    promises
      .filter((p) => p.status === "pendiente")
      .map((p) => [p.customerId, p])
  );
  const out: StageCustomer[] = [];
  for (const [customerId, a] of acc) {
    if (a.vencido <= 0) {
      continue;
    }
    const days = daysBetween(a.oldest, today);
    const stage = stageFor(days, stages);
    if (!stage) {
      continue;
    }
    out.push({
      customerId,
      cliente: a.r.cliente || "Sin nombre",
      vendedor: a.r.vendedor,
      zona: a.r.localidad || "Sin zona",
      diasVencido: days,
      vencido: a.vencido,
      saldo: a.saldo,
      ultimoCobro: lastPay.get(customerId) ?? null,
      stage,
      promise: openPromise.get(customerId) ?? null,
    });
  }
  return out.sort(
    (x, y) => y.diasVencido - x.diasVencido || y.vencido - x.vencido
  );
}

// ─── Compromisos de pago ───────────────────────────────────────────────────

/** Cumplido si desde que se registró hasta la fecha prometida pagó el monto. */
export function promiseRows(
  idx: Index,
  promises: PaymentPromise[],
  today: string
): PromiseRow[] {
  return promises
    .filter((p) => !p.cancelled)
    .map((p) => {
      let paid = 0;
      for (const pay of idx.payments) {
        if (
          pay.customerId === p.customerId &&
          pay.date >= p.createdAt &&
          pay.date <= p.date
        ) {
          paid += pay.amount;
        }
      }
      let status: PromiseStatus = "pendiente";
      if (paid >= p.amount - 0.5) {
        status = "cumplido";
      } else if (today > p.date) {
        status = "incumplido";
      }
      return { ...p, paid, status };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function promiseSummary(rows: PromiseRow[]) {
  const due = rows.filter((r) => r.status !== "pendiente");
  const kept = due.filter((r) => r.status === "cumplido");
  return {
    pendientes: rows.filter((r) => r.status === "pendiente").length,
    montoPendiente: rows
      .filter((r) => r.status === "pendiente")
      .reduce((s, r) => s + r.amount - r.paid, 0),
    cumplidos: kept.length,
    incumplidos: due.length - kept.length,
    cumplimiento: due.length ? kept.length / due.length : null,
  };
}

// ─── Objetivos ─────────────────────────────────────────────────────────────

export type GoalCheck = {
  key: "overdue" | "overduePct" | "dso";
  label: string;
  target: number;
  actual: number | null;
  ok: boolean | null;
};

export function goalChecks(
  goals: CollectionGoals,
  snap: Snapshot
): GoalCheck[] {
  const out: GoalCheck[] = [];
  const push = (
    key: GoalCheck["key"],
    label: string,
    target: number | null,
    actual: number | null
  ) => {
    if (target === null || target <= 0) {
      return;
    }
    out.push({
      key,
      label,
      target,
      actual,
      ok: actual === null ? null : actual <= target,
    });
  };
  push("overdue", "Deuda vencida", goals.overdueMax, snap.vencido);
  push(
    "overduePct",
    "% vencido",
    goals.overduePctMax,
    snap.pctVencido === null ? null : snap.pctVencido * 100
  );
  push("dso", "Días de cobranza (DSO)", goals.dsoMax, snap.dso);
  return out;
}

export function sanitizeStages(input: unknown): CollectionStage[] {
  if (!Array.isArray(input)) {
    return DEFAULT_STAGES;
  }
  const stages = input
    .map((s) => ({
      days: Math.max(1, Math.round(Number((s as CollectionStage).days) || 0)),
      label: String((s as CollectionStage).label ?? "")
        .slice(0, 40)
        .trim(),
      action: String((s as CollectionStage).action ?? "")
        .slice(0, 120)
        .trim(),
    }))
    .filter((s) => s.label)
    .sort((a, b) => a.days - b.days);
  return stages.length ? stages : DEFAULT_STAGES;
}
