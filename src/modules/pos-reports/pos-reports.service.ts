import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationLayoutData } from "@/modules/organizations/service/organizations.service";
import { isOrganizationModuleEnabled } from "@/modules/organizations/utils/module-flags";
import {
  type AlertInput,
  alerts,
  type CashView,
  cashView,
  groupTickets,
  kpis,
  lastYearRange,
  type PosAlert,
  type PosClosing,
  type PosKpis,
  type PosPeriodData,
  type PosProduct,
  type PosRange,
  type PosTicket,
  type ProductsView,
  paymentsView,
  previousRange,
  productsView,
  type ShareRow,
  type TimeView,
  timeView,
} from "./pos-reports";

/*
 * Reportes del local: lee las ventas de caja (venta directa) con la clave de
 * servicio, siempre filtrando por organización. Solo si la empresa tiene el
 * módulo Venta directa. Un cajero (solo pos.read) ve únicamente sus ventas.
 */

export class PosReportError extends Error {}

export type PosReportAccess = {
  orgSlug: string;
  organizationId: string;
  orgName: string;
  userId: string;
  /** null = toda la caja; si no, solo las ventas de este usuario. */
  onlyUserId: string | null;
  /** IA Comercial disponible (conclusiones de RHINO). */
  aiEnabled: boolean;
};

const FULL = ["organization.admin", "pos.manage", "pos.read.all"];
const ANY = [...FULL, "pos.read"];
const VOIDED = new Set(["CANCELLED", "VOIDED", "ANULADA", "ANULADO"]);
const PAGE = 1000;
const MAX_ROWS = 60_000;

const PAYMENT_LABELS: Record<string, string> = {
  efectivo: "Efectivo",
  tarjeta_de_credito: "Tarjeta de crédito",
  tarjeta_de_debito: "Tarjeta de débito",
  transferencia: "Transferencia",
  qr: "QR",
  cheque: "Cheque",
  deposito: "Depósito",
  "e-cheq": "E-Cheq",
  cuenta_corriente: "Cuenta corriente",
};

export async function resolvePosReportAccess(
  orgSlug: string
): Promise<PosReportAccess> {
  const layout = await getOrganizationLayoutData(orgSlug);
  if (!layout) {
    throw new PosReportError("No tenés acceso a esta empresa.");
  }
  const org = layout.currentOrganization;
  if (!isOrganizationModuleEnabled(org, "pos")) {
    throw new PosReportError(
      "La empresa no tiene activo el módulo de Venta directa."
    );
  }
  const perms = layout.permissions;
  if (!perms.some((p) => ANY.includes(p))) {
    throw new PosReportError(
      "No tenés permiso para ver las ventas de la caja."
    );
  }
  const userId = String(layout.user?.sub ?? "");
  return {
    orgSlug,
    organizationId: org.id,
    orgName: org.name,
    userId,
    onlyUserId: perms.some((p) => FULL.includes(p)) ? null : userId,
    aiEnabled:
      perms.includes("organization.admin") ||
      perms.includes("commercial_ai.read") ||
      perms.includes("commercial_ai.manage"),
  };
}

type Db = SupabaseClient;

async function fetchPaged<T>(
  run: (
    from: number,
    to: number
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await run(from, from + PAGE - 1);
    if (error) {
      throw new Error(error.message);
    }
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE) {
      break;
    }
  }
  return rows;
}

const endOf = (day: string) => `${day}T23:59:59.999-03:00`;
const startOf = (day: string) => `${day}T00:00:00-03:00`;

type Names = {
  members: Map<string, string>;
  registers: Map<string, string>;
};

async function loadNames(db: Db, access: PosReportAccess): Promise<Names> {
  const userDb = (await createClient()) as unknown as Db;
  const [{ data: members }, { data: terminals }] = await Promise.all([
    userDb.rpc("get_organization_members_with_users", {
      org_slug_param: access.orgSlug,
    }),
    db
      .from("pos_terminals")
      .select("id, name, cash_register_number")
      .eq("organization_id", access.organizationId),
  ]);
  const memberNames = new Map<string, string>();
  for (const m of (members ?? []) as {
    user_id: string;
    full_name: string | null;
    email: string | null;
  }[]) {
    memberNames.set(m.user_id, m.full_name || m.email || "Sin nombre");
  }
  const registers = new Map<string, string>();
  for (const t of (terminals ?? []) as {
    id: string;
    name: string;
    cash_register_number: number | null;
  }[]) {
    registers.set(
      t.id,
      t.cash_register_number
        ? `Caja ${t.cash_register_number} · ${t.name}`
        : t.name
    );
  }
  return { members: memberNames, registers };
}

async function sessionTerminals(
  db: Db,
  orgId: string,
  ids: string[]
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 500) {
    const { data } = await db
      .from("pos_sessions")
      .select("id, terminal_id")
      .eq("organization_id", orgId)
      .in("id", ids.slice(i, i + 500));
    for (const s of (data ?? []) as { id: string; terminal_id: string }[]) {
      out.set(s.id, s.terminal_id);
    }
  }
  return out;
}

type SaleRow = {
  id: string;
  sale_date: string;
  total_amount: number;
  subtotal_amount: number | null;
  tax_amount: number | null;
  discount_amount: number | null;
  status: string | null;
  session_id: string | null;
  user_id: string | null;
};

async function loadPeriod(
  db: Db,
  access: PosReportAccess,
  range: PosRange,
  names: Names
): Promise<PosPeriodData> {
  const orgId = access.organizationId;
  const sales = await fetchPaged<SaleRow>((from, to) => {
    let q = db
      .from("pos_sales")
      .select(
        "id, sale_date, total_amount, subtotal_amount, tax_amount, discount_amount, status, session_id, user_id"
      )
      .eq("organization_id", orgId)
      .gte("sale_date", startOf(range.from))
      .lte("sale_date", endOf(range.to))
      .order("id");
    if (access.onlyUserId) {
      q = q.eq("user_id", access.onlyUserId);
    }
    return q.range(from, to);
  });
  const ids = sales.map((s) => s.id);
  const terminals = await sessionTerminals(db, orgId, [
    ...new Set(sales.map((s) => s.session_id).filter(Boolean) as string[]),
  ]);
  const tickets: PosTicket[] = sales.map((s) => {
    const total = Number(s.total_amount) || 0;
    return {
      id: s.id,
      date: s.sale_date,
      total,
      net: total - (Number(s.tax_amount) || 0),
      discount: Number(s.discount_amount) || 0,
      voided: VOIDED.has(String(s.status ?? "").toUpperCase()),
      cashier: s.user_id
        ? (names.members.get(s.user_id) ?? "Sin nombre")
        : "Sin nombre",
      register:
        names.registers.get(terminals.get(s.session_id ?? "") ?? "") ?? "Caja",
    };
  });
  const [lines, payments, returns] = await Promise.all([
    loadLines(db, ids),
    loadPayments(db, ids),
    loadReturns(db, access, range, ids),
  ]);
  return { tickets, lines, payments, returns };
}

async function inChunks<T>(
  ids: string[],
  run: (
    chunk: string[]
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>
): Promise<T[]> {
  const rows: T[] = [];
  for (let i = 0; i < ids.length; i += 300) {
    const { data, error } = await run(ids.slice(i, i + 300));
    if (error) {
      throw new Error(error.message);
    }
    rows.push(...((data ?? []) as T[]));
  }
  return rows;
}

async function loadLines(db: Db, saleIds: string[]) {
  const rows = await inChunks<{
    pos_sale_id: string;
    product_id: string | null;
    quantity: number;
    subtotal: number;
  }>(saleIds, (chunk) =>
    db
      .from("pos_sale_items")
      .select("pos_sale_id, product_id, quantity, subtotal")
      .in("pos_sale_id", chunk)
  );
  return rows.map((r) => ({
    saleId: r.pos_sale_id,
    productId: r.product_id,
    quantity: Number(r.quantity) || 0,
    net: Number(r.subtotal) || 0,
  }));
}

async function loadPayments(db: Db, saleIds: string[]) {
  const rows = await inChunks<{
    pos_sale_id: string;
    payment_method: string;
    amount: number;
  }>(saleIds, (chunk) =>
    db
      .from("pos_payments")
      .select("pos_sale_id, payment_method, amount")
      .in("pos_sale_id", chunk)
  );
  return rows.map((r) => ({
    saleId: r.pos_sale_id,
    method: PAYMENT_LABELS[r.payment_method] ?? r.payment_method,
    amount: Number(r.amount) || 0,
  }));
}

async function loadReturns(
  db: Db,
  access: PosReportAccess,
  range: PosRange,
  saleIds: string[]
) {
  const { data } = await db
    .from("pos_sales_returns")
    .select("return_date, total_amount, pos_sale_id")
    .eq("organization_id", access.organizationId)
    .gte("return_date", startOf(range.from))
    .lte("return_date", endOf(range.to))
    .limit(5000);
  const own = access.onlyUserId ? new Set(saleIds) : null;
  return (
    (data ?? []) as {
      return_date: string;
      total_amount: number;
      pos_sale_id: string;
    }[]
  )
    .filter((r) => !own || own.has(r.pos_sale_id))
    .map((r) => ({ date: r.return_date, amount: Number(r.total_amount) || 0 }));
}

async function loadClosings(
  db: Db,
  access: PosReportAccess,
  range: PosRange,
  names: Names
): Promise<PosClosing[]> {
  let q = db
    .from("pos_sessions")
    .select(
      "id, terminal_id, user_id, opened_at, closed_at, expected_cash_end, real_cash_end, difference_amount"
    )
    .eq("organization_id", access.organizationId)
    .gte("opened_at", startOf(range.from))
    .lte("opened_at", endOf(range.to))
    .order("opened_at", { ascending: false })
    .limit(2000);
  if (access.onlyUserId) {
    q = q.eq("user_id", access.onlyUserId);
  }
  const { data, error } = await q;
  if (error) {
    throw new Error(error.message);
  }
  const num = (v: unknown) =>
    v === null || v === undefined ? null : Number(v);
  return ((data ?? []) as Record<string, unknown>[]).map((s) => ({
    id: String(s.id),
    register: names.registers.get(String(s.terminal_id)) ?? "Caja",
    cashier: names.members.get(String(s.user_id)) ?? "Sin nombre",
    openedAt: String(s.opened_at),
    closedAt: (s.closed_at as string | null) ?? null,
    expected: num(s.expected_cash_end),
    real: num(s.real_cash_end),
    difference: num(s.difference_amount),
  }));
}

async function loadProducts(
  db: Db,
  orgId: string,
  ids: string[]
): Promise<Map<string, PosProduct>> {
  const [rows, { data: categories }, { data: suppliers }] = await Promise.all([
    inChunks<{
      id: string;
      name: string;
      category_id: string | null;
      supplier_id: string | null;
      cost_price: number | null;
      active_price_list_valid_from: string | null;
    }>(ids, (chunk) =>
      db
        .from("products_with_price")
        .select(
          "id, name, category_id, supplier_id, cost_price, active_price_list_valid_from"
        )
        .eq("organization_id", orgId)
        .in("id", chunk)
    ),
    db.from("categories").select("id, name").eq("organization_id", orgId),
    db.from("suppliers").select("id, name").eq("organization_id", orgId),
  ]);
  const cat = new Map(
    ((categories ?? []) as { id: string; name: string }[]).map((c) => [
      c.id,
      c.name,
    ])
  );
  const sup = new Map(
    ((suppliers ?? []) as { id: string; name: string }[]).map((c) => [
      c.id,
      c.name,
    ])
  );
  return new Map(
    rows.map((p) => [
      p.id,
      {
        id: p.id,
        name: p.name,
        category: (p.category_id && cat.get(p.category_id)) || "Sin familia",
        supplier: (p.supplier_id && sup.get(p.supplier_id)) || "Sin proveedor",
        cost: p.cost_price === null ? null : Number(p.cost_price),
        priceSince: p.active_price_list_valid_from,
      },
    ])
  );
}

export type PosReport = {
  range: PosRange;
  previous: PosRange;
  lastYear: PosRange;
  orgName: string;
  onlyOwn: boolean;
  aiEnabled: boolean;
  kpis: PosKpis;
  previousKpis: PosKpis;
  lastYearKpis: PosKpis;
  time: TimeView;
  previousByDay: { day: string; total: number; tickets: number }[];
  products: ProductsView;
  payments: ShareRow[];
  cashiers: ShareRow[];
  registers: ShareRow[];
  cash: CashView;
  alerts: PosAlert[];
  truncated: boolean;
};

const todayAr = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());

function productIds(...periods: PosPeriodData[]): string[] {
  const ids = new Set<string>();
  for (const p of periods) {
    for (const l of p.lines) {
      if (l.productId) {
        ids.add(l.productId);
      }
    }
  }
  return [...ids];
}

export async function buildPosReport(
  access: PosReportAccess,
  range: PosRange
): Promise<PosReport> {
  const db = createAdminClient() as unknown as Db;
  const names = await loadNames(db, access);
  const previous = previousRange(range);
  const lastYear = lastYearRange(range);
  const [current, prev, year, closings] = await Promise.all([
    loadPeriod(db, access, range, names),
    loadPeriod(db, access, previous, names),
    loadPeriod(db, access, lastYear, names),
    loadClosings(db, access, range, names),
  ]);
  const products = await loadProducts(
    db,
    access.organizationId,
    productIds(current, prev)
  );
  const currentKpis = kpis(current, products);
  const previousKpis = kpis(prev, products);
  const view = productsView(current, products);
  const cash = cashView(closings);
  const alertInput: AlertInput = {
    current: currentKpis,
    previous: prev.tickets.length ? previousKpis : null,
    productsView: view,
    products,
    cash,
    previousProducts: prev.tickets.length ? productsView(prev, products) : null,
    today: todayAr(),
  };
  return {
    range,
    previous,
    lastYear,
    orgName: access.orgName,
    onlyOwn: Boolean(access.onlyUserId),
    aiEnabled: access.aiEnabled,
    kpis: currentKpis,
    previousKpis,
    lastYearKpis: kpis(year, products),
    time: timeView(current.tickets),
    previousByDay: timeView(prev.tickets).byDay,
    products: view,
    payments: paymentsView(current),
    cashiers: groupTickets(current.tickets, "cashier"),
    registers: groupTickets(current.tickets, "register"),
    cash,
    alerts: alerts(alertInput),
    truncated: current.tickets.length >= MAX_ROWS,
  };
}
