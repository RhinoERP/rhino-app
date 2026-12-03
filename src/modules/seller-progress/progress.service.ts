import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { readSaleDocumentRate } from "@/modules/sales/document-exchange-rate";
import { getSalesAccessContext } from "@/modules/sales/service/sales.service";
import {
  emptyKpis,
  isSoldOrder,
  KPI_FIELDS,
  type KpiValues,
  monthlySellerKpis,
  type SaleFact,
  sellingSitesBySeller,
  soldUnits,
  type VisitFact,
  type VisitSaleLink,
} from "./progress";

const PAGE_SIZE = 1000;
const MAX_ROWS = 100_000;
const ID_BATCH = 200;

type Row = Record<string, unknown>;
type ProgressMember = { id: string; name: string };
export type SellerProgressRow = {
  sellerId: string;
  sellerName: string;
  actual: KpiValues;
  targets: KpiValues;
};
export type SellerProgressSnapshot = {
  month: string;
  currentMonth: string;
  isAdmin: boolean;
  goalsAvailable: boolean;
  rows: SellerProgressRow[];
};

/** El paginado nunca debe presentar como completo un avance truncado. */
async function pages(
  query: (
    from: number,
    to: number
  ) => PromiseLike<{
    data: Row[] | null;
    error: { message: string; code?: string } | null;
  }>
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
    const { data, error } = await query(from, from + PAGE_SIZE - 1);
    if (error) {
      throw new ProgressQueryError(error.message, error.code);
    }
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) {
      return rows;
    }
  }
  throw new Error("Hay demasiados registros para calcular el avance completo.");
}

class ProgressQueryError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

function isMissingGoalsTable(error: unknown): boolean {
  return (
    error instanceof ProgressQueryError &&
    (error.code === "PGRST205" || error.code === "42P01")
  );
}

function todayInArgentina(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
}

function asAmount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function goalMetrics(value: unknown): KpiValues {
  const record =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  // Las metas anteriores medían unidades sueltas y facturación bruta:
  // no convertirlas implícitamente a la nueva definición.
  if (!Object.hasOwn(record, "sellingSites")) {
    return emptyKpis();
  }
  return {
    units: asAmount(record.units),
    sellingSites: asAmount(record.sellingSites),
    billing: asAmount(record.billing),
  };
}

function toArs(row: Row, amount: number): number {
  if (row.currency === "USD") {
    const rate = readSaleDocumentRate({
      arca_status: typeof row.arca_status === "string" ? row.arca_status : null,
      invoice_type:
        typeof row.invoice_type === "string" ? row.invoice_type : null,
      invoice_number:
        typeof row.invoice_number === "string" ? row.invoice_number : null,
      arca_request_json: row.arca_request_json,
      exchange_rate: asAmount(row.exchange_rate),
      commercial_exchange_rate: asAmount(row.commercial_exchange_rate),
    });
    return rate !== null && rate > 0 ? amount * rate : amount;
  }
  return amount;
}

/** El total ya incluye descuentos; restar IVA evita facturación bruta. */
function netBilling(row: Row): number {
  const total = asAmount(row.total_amount);
  if (row.total_tax_amount != null) {
    return toArs(row, total - asAmount(row.total_tax_amount));
  }
  if (row.sub_total != null) {
    return toArs(
      row,
      asAmount(row.sub_total) - asAmount(row.global_discount_amount)
    );
  }
  return toArs(row, total);
}

function nextMonthOf(month: string): string {
  const next = new Date(`${month}T12:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return next.toISOString().slice(0, 10);
}

function allowedMonth(month: string): boolean {
  const current = `${todayInArgentina().slice(0, 7)}-01`;
  return month === current || month === nextMonthOf(current);
}

async function activeMembers(
  db: SupabaseClient,
  organizationId: string
): Promise<ProgressMember[]> {
  const members = await pages((from, to) =>
    db
      .from("organization_members")
      .select("user_id")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .is("disabled_at", null)
      .order("user_id")
      .range(from, to)
  );
  // No depender del RPC de nombres, que puede estar restringido para usuarios no admin.
  return Promise.all(
    members.map(async (member) => {
      const id = String(member.user_id);
      const { data, error } = await db.auth.admin.getUserById(id);
      if (error) {
        throw new Error(error.message);
      }
      return {
        id,
        name: String(
          data.user?.user_metadata?.full_name || data.user?.email || "Usuario"
        ),
      };
    })
  );
}

export class SellerProgressAccessError extends Error {}

/**
 * Vista liviana para el inicio móvil. Usa el mismo criterio de facturación y
 * metas que Mi progreso, pero consulta solo las facturas del usuario y evita
 * cargar visitas, artículos y el resto del equipo.
 */
export async function getCurrentSellerBillingProgress(
  orgSlug: string
): Promise<{
  month: string;
  actual: number;
  target: number;
  goalsAvailable: boolean;
}> {
  const access = await getSalesAccessContext(orgSlug);
  if (
    !(
      access.userId &&
      (access.canRead || access.canManage || access.isOrganizationAdmin)
    )
  ) {
    throw new SellerProgressAccessError(
      "Sin permiso para ver el progreso comercial."
    );
  }

  const session = await createClient();
  const organization = await getOrganizationBySlug(orgSlug, session);
  if (!organization?.id) {
    throw new Error("Organización no encontrada.");
  }
  const { data: membership, error: membershipError } = await session
    .from("organization_members")
    .select("user_id")
    .eq("organization_id", organization.id)
    .eq("user_id", access.userId)
    .eq("is_active", true)
    .is("disabled_at", null)
    .maybeSingle();
  if (membershipError || !membership) {
    throw new SellerProgressAccessError("Sin membresía activa.");
  }

  const month = `${todayInArgentina().slice(0, 7)}-01`;
  const until = nextMonthOf(month);
  const db = createAdminClient() as unknown as SupabaseClient;
  const [sales, goals] = await Promise.all([
    pages((from, to) =>
      db
        .from("sales_orders")
        .select(
          "id, customer_id, user_id, sale_date, status, document_type, total_amount, total_tax_amount, sub_total, global_discount_amount, currency, exchange_rate, commercial_exchange_rate, arca_request_json, invoice_type, invoice_number, arca_status, arca_authorized_at"
        )
        .eq("organization_id", organization.id)
        .eq("sales_channel", "WHOLESALE")
        .eq("user_id", access.userId)
        .lt("sale_date", until)
        // Una factura de una venta anterior puede autorizarse este mes.
        .or(`sale_date.gte.${month},arca_authorized_at.gte.${month}`)
        .order("id")
        .range(from, to)
    ),
    readGoals({
      db,
      organizationId: organization.id,
      month,
      userId: access.userId,
      isAdmin: false,
    }),
  ]);
  const invoices: SaleFact[] = sales.map((row) => ({
    id: String(row.id),
    sellerId: String(row.user_id),
    customerId: row.customer_id ? String(row.customer_id) : null,
    date: String(row.sale_date),
    status: String(row.status),
    documentType: String(row.document_type),
    amount: netBilling(row),
    invoiceType: row.invoice_type ? String(row.invoice_type) : null,
    invoiceNumber: row.invoice_number ? String(row.invoice_number) : null,
    arcaStatus: row.arca_status ? String(row.arca_status) : null,
    authorizedAt: row.arca_authorized_at
      ? String(row.arca_authorized_at)
      : null,
  }));
  return {
    month,
    actual: monthlySellerKpis(invoices, month).get(access.userId)?.billing ?? 0,
    target: goalMetrics(goals.rows[0]?.metric_targets).billing,
    goalsAvailable: goals.available,
  };
}

async function readGoals({
  db,
  organizationId,
  month,
  userId,
  isAdmin,
}: {
  db: SupabaseClient;
  organizationId: string;
  month: string;
  userId: string;
  isAdmin: boolean;
}): Promise<{ rows: Row[]; available: boolean }> {
  try {
    const rows = await pages((from, to) => {
      let query = db
        .from("seller_progress_goals")
        .select("id, seller_id, metric_targets")
        .eq("organization_id", organizationId)
        .eq("period_month", month);
      if (!isAdmin) {
        query = query.eq("seller_id", userId);
      }
      return query.order("id").range(from, to);
    });
    return { rows, available: true };
  } catch (error) {
    if (
      isMissingGoalsTable(error) ||
      (error instanceof ProgressQueryError &&
        (error.code === "42703" || error.code === "PGRST204"))
    ) {
      return { rows: [], available: false };
    }
    throw error;
  }
}

/** Suma unidades individuales, no cajas ni cantidades expresadas en peso/volumen. */
async function loadSoldUnits(
  db: SupabaseClient,
  organizationId: string,
  sales: SaleFact[],
  month: string
): Promise<Map<string, number>> {
  const current = sales.filter(
    (sale) => isSoldOrder(sale) && sale.date.slice(0, 7) === month.slice(0, 7)
  );
  const sellerBySale = new Map(current.map((sale) => [sale.id, sale.sellerId]));
  const items: Row[] = [];
  for (let index = 0; index < current.length; index += ID_BATCH) {
    const ids = current.slice(index, index + ID_BATCH).map((sale) => sale.id);
    items.push(
      ...(await pages((from, to) =>
        db
          .from("sales_order_items")
          .select("id, sales_order_id, product_id, quantity, is_adjustment")
          .eq("organization_id", organizationId)
          .in("sales_order_id", ids)
          .order("id")
          .range(from, to)
      ))
    );
    if (items.length > MAX_ROWS) {
      throw new Error(
        "Hay demasiados artículos para calcular el avance completo."
      );
    }
  }
  const productIds = [
    ...new Set(
      items.flatMap((item) =>
        item.product_id ? [String(item.product_id)] : []
      )
    ),
  ];
  const products: Row[] = [];
  for (let index = 0; index < productIds.length; index += ID_BATCH) {
    products.push(
      ...(await pages((from, to) =>
        db
          .from("products")
          .select("id, unit_of_measure")
          .eq("organization_id", organizationId)
          .in("id", productIds.slice(index, index + ID_BATCH))
          .order("id")
          .range(from, to)
      ))
    );
  }
  const productById = new Map(
    products.map((product) => [String(product.id), product])
  );
  const bySeller = new Map<string, number>();
  for (const item of items) {
    const sellerId = sellerBySale.get(String(item.sales_order_id));
    if (!sellerId || item.is_adjustment || !item.product_id) {
      continue;
    }
    const product = productById.get(String(item.product_id));
    if (!product) {
      throw new Error(
        "No se pudo identificar la unidad de un producto vendido."
      );
    }
    bySeller.set(
      sellerId,
      (bySeller.get(sellerId) ?? 0) +
        soldUnits(asAmount(item.quantity), String(product.unit_of_measure))
    );
  }
  return bySeller;
}

export async function getSellerProgress(
  orgSlug: string,
  requestedMonth?: string
): Promise<SellerProgressSnapshot> {
  const access = await getSalesAccessContext(orgSlug);
  if (
    !(
      access.userId &&
      (access.canRead || access.canManage || access.isOrganizationAdmin)
    )
  ) {
    throw new SellerProgressAccessError(
      "Sin permiso para ver el progreso comercial."
    );
  }
  const db = createAdminClient() as unknown as SupabaseClient;
  const session = await createClient();
  const organization = await getOrganizationBySlug(orgSlug, session);
  if (!organization?.id) {
    throw new Error("Organización no encontrada.");
  }
  const { data: membership, error: membershipError } = await session
    .from("organization_members")
    .select("user_id")
    .eq("organization_id", organization.id)
    .eq("user_id", access.userId)
    .eq("is_active", true)
    .is("disabled_at", null)
    .maybeSingle();
  if (membershipError || !membership) {
    throw new SellerProgressAccessError("Sin membresía activa.");
  }

  const currentMonth = `${todayInArgentina().slice(0, 7)}-01`;
  const month =
    requestedMonth && allowedMonth(requestedMonth)
      ? requestedMonth
      : currentMonth;
  const until = nextMonthOf(month);
  const isAdmin = access.isOrganizationAdmin;
  const [members, sales, visits, goalResult] = await Promise.all([
    isAdmin
      ? activeMembers(db, organization.id)
      : [
          {
            id: access.userId,
            name:
              access.currentUser?.name ||
              access.currentUser?.email ||
              "Mi avance",
          },
        ],
    pages((from, to) => {
      let query = db
        .from("sales_orders")
        .select(
          "id, customer_id, user_id, sale_date, status, document_type, total_amount, total_tax_amount, sub_total, global_discount_amount, currency, exchange_rate, commercial_exchange_rate, arca_request_json, invoice_type, invoice_number, arca_status, arca_authorized_at"
        )
        .eq("organization_id", organization.id)
        .eq("sales_channel", "WHOLESALE")
        .lt("sale_date", until);
      if (!isAdmin) {
        query = query.eq("user_id", access.userId);
      }
      return query.order("id").range(from, to);
    }),
    pages((from, to) => {
      let query = db
        .from("commercial_visits")
        .select("id, seller_id, customer_id, site_id, checked_in_at")
        .eq("organization_id", organization.id)
        .gte("visit_date", month)
        .lt("visit_date", until);
      if (!isAdmin) {
        query = query.eq("seller_id", access.userId);
      }
      return query.order("id").range(from, to);
    }),
    readGoals({
      db,
      organizationId: organization.id,
      month,
      userId: access.userId,
      isAdmin,
    }),
  ]);

  const facts: SaleFact[] = sales
    .filter((row) => row.user_id)
    .map((row) => ({
      id: String(row.id),
      sellerId: String(row.user_id),
      customerId: row.customer_id ? String(row.customer_id) : null,
      date: String(row.sale_date),
      status: String(row.status),
      documentType: String(row.document_type),
      amount: netBilling(row),
      invoiceType: row.invoice_type ? String(row.invoice_type) : null,
      invoiceNumber: row.invoice_number ? String(row.invoice_number) : null,
      arcaStatus: row.arca_status ? String(row.arca_status) : null,
      authorizedAt: row.arca_authorized_at
        ? String(row.arca_authorized_at)
        : null,
    }));
  const progress = monthlySellerKpis(facts, month);
  const visitFacts: VisitFact[] = visits.map((visit) => ({
    id: String(visit.id),
    sellerId: String(visit.seller_id),
    customerId: String(visit.customer_id),
    siteId: visit.site_id ? String(visit.site_id) : null,
    checkedIn: Boolean(visit.checked_in_at),
  }));
  const visitIds = visitFacts
    .filter((visit) => visit.checkedIn)
    .map((visit) => visit.id);
  const links: VisitSaleLink[] = [];
  for (let index = 0; index < visitIds.length; index += ID_BATCH) {
    const batch = await pages((from, to) =>
      db
        .from("commercial_visit_documents")
        .select("id, visit_id, sales_order_id")
        .eq("organization_id", organization.id)
        .in("visit_id", visitIds.slice(index, index + ID_BATCH))
        .not("sales_order_id", "is", null)
        .order("id")
        .range(from, to)
    );
    links.push(
      ...batch.map((link) => ({
        visitId: String(link.visit_id),
        saleId: String(link.sales_order_id),
      }))
    );
    if (links.length > MAX_ROWS) {
      throw new Error(
        "Hay demasiados documentos de visitas para calcular el avance completo."
      );
    }
  }
  const units = await loadSoldUnits(db, organization.id, facts, month);
  const sellingSites = sellingSitesBySeller(visitFacts, links, facts);
  const goalBySeller = new Map(
    goalResult.rows.map((goal) => [String(goal.seller_id), goal])
  );
  const rows = members.map(({ id, name }): SellerProgressRow => {
    const goal = goalBySeller.get(id);
    const actual = {
      ...(progress.get(id) ?? emptyKpis()),
      units: units.get(id) ?? 0,
      sellingSites: sellingSites.get(id) ?? 0,
    };
    return {
      sellerId: id,
      sellerName: name,
      actual,
      targets: goalMetrics(goal?.metric_targets),
    };
  });
  return {
    month,
    currentMonth,
    isAdmin,
    goalsAvailable: goalResult.available,
    rows,
  };
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: validates target values and active memberships before the RLS-protected write
export async function saveSellerProgressGoal(input: {
  orgSlug: string;
  sellerId: string;
  month: string;
  targets: KpiValues;
}): Promise<void> {
  const access = await getSalesAccessContext(input.orgSlug);
  if (!(access.isOrganizationAdmin && access.userId)) {
    throw new Error("Solo el administrador puede definir metas.");
  }
  if (!allowedMonth(input.month)) {
    throw new Error("Período inválido.");
  }
  const values = KPI_FIELDS.map((key) => input.targets?.[key]);
  if (
    values.some(
      (value) =>
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < 0 ||
        value > 1_000_000_000_000
    )
  ) {
    throw new Error("Los importes de las metas deben ser válidos.");
  }
  if (
    (["units", "sellingSites"] as const).some(
      (key) => !Number.isSafeInteger(input.targets[key])
    )
  ) {
    throw new Error(
      "Las metas de unidades y conteos deben ser números enteros."
    );
  }
  const session = await createClient();
  const organization = await getOrganizationBySlug(input.orgSlug, session);
  if (!organization?.id) {
    throw new Error("Organización no encontrada.");
  }
  const { data: actor, error: actorError } = await session
    .from("organization_members")
    .select("user_id")
    .eq("organization_id", organization.id)
    .eq("user_id", access.userId)
    .eq("is_active", true)
    .is("disabled_at", null)
    .maybeSingle();
  if (actorError || !actor) {
    throw new Error("Sin membresía activa.");
  }
  const { data: member, error: memberError } = await session
    .from("organization_members")
    .select("user_id")
    .eq("organization_id", organization.id)
    .eq("user_id", input.sellerId)
    .eq("is_active", true)
    .is("disabled_at", null)
    .maybeSingle();
  if (memberError || !member) {
    throw new Error("Vendedor inválido.");
  }
  // La escritura usa la sesión del administrador para que RLS verifique el
  // permiso al momento del upsert, incluso si cambió desde la primera lectura.
  const { error } = await (session as unknown as SupabaseClient)
    .from("seller_progress_goals")
    .upsert(
      {
        organization_id: organization.id,
        seller_id: input.sellerId,
        period_month: input.month,
        target_amount: input.targets.billing,
        metric_targets: Object.fromEntries(
          KPI_FIELDS.map((key) => [key, input.targets[key]])
        ),
        updated_by: access.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "organization_id,seller_id,period_month" }
    );
  if (error) {
    if (error.code === "PGRST205" || error.code === "42P01") {
      throw new Error(
        "Falta aplicar la migración 20261127160000_seller_progress_goals.sql para guardar objetivos."
      );
    }
    if (error.code === "PGRST204" || error.code === "42703") {
      throw new Error(
        "Falta aplicar la migración 20261127170000_seller_progress_kpi_targets.sql para guardar objetivos."
      );
    }
    throw new Error(error.message);
  }
}
