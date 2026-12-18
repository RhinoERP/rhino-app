import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { createClient } from "@/lib/supabase/server";
import { updateOrgSettings } from "@/modules/organizations/service/org-settings.service";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { organizationSettingsSchema } from "@/modules/organizations/types/organization-settings";
import { readSaleDocumentRate } from "@/modules/sales/document-exchange-rate";
import { getSalesAccessContext } from "@/modules/sales/service/sales.service";
import {
  emptyKpis,
  isSoldOrder,
  KPI_FIELDS,
  KPI_LABELS,
  type KpiValues,
  monthlySellerKpis,
  PRODUCT_GOAL_MEASURES,
  PROGRESS_WIDGETS,
  type ProductGoalMeasure,
  type ProductGoalValues,
  type ProgressWidget,
  type SaleFact,
  type SoldLine,
  salesActivity,
  sellingSitesBySeller,
  type VisitFact,
  type VisitSaleLink,
} from "./progress";

const PAGE_SIZE = 1000;
const MAX_ROWS = 100_000;
const ID_BATCH = 200;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

type Row = Record<string, unknown>;
type ProgressMember = { id: string; name: string };
export type SellerProgressRow = {
  sellerId: string;
  sellerName: string;
  actual: KpiValues;
  targets: KpiValues;
  brands: Record<string, number>;
  brandUnits: Record<string, number>;
  brandTargets: Record<string, number>;
  brandMeasures: Record<string, ProductGoalValues>;
  brandGoals: Record<string, ProductGoalValues>;
  supplierMeasures: Record<string, ProductGoalValues>;
  supplierGoals: Record<string, ProductGoalValues>;
};
export type SellerProgressSnapshot = {
  month: string;
  currentMonth: string;
  isAdmin: boolean;
  goalsAvailable: boolean;
  hiddenKpis: ProgressWidget[];
  brands: string[];
  brandOptions: string[];
  suppliers: { id: string; name: string }[];
  supplierOptions: { id: string; name: string }[];
  suppliersHidden: boolean;
  brandMeasuresSelected: Record<string, ProductGoalMeasure>;
  supplierMeasuresSelected: Record<string, ProductGoalMeasure>;
  primary: {
    kind: "kpi" | "brand" | "supplier";
    ref: string;
    measure: (typeof KPI_FIELDS)[number];
  };
  rows: SellerProgressRow[];
  range?: { from: string; to: string };
};

function generalPrimary(
  primary: SellerProgressSnapshot["primary"]
): SellerProgressSnapshot["primary"] {
  return primary.kind === "kpi" && primary.ref === ""
    ? primary
    : { kind: "kpi", ref: "", measure: "billing" };
}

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
  return Object.fromEntries(
    KPI_FIELDS.map((key) => [key, asAmount(record[key])])
  ) as KpiValues;
}

function brandGoalMetrics(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const brands = (value as Record<string, unknown>).brandSales;
  if (!brands || typeof brands !== "object" || Array.isArray(brands)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(brands).map(([brand, amount]) => [brand, asAmount(amount)])
  );
}

function productGoalMetrics(
  value: unknown,
  key: string
): Record<string, ProductGoalValues> {
  const record =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)[key]
      : null;
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(record).map(([ref, targets]) => {
      const fields =
        targets && typeof targets === "object" && !Array.isArray(targets)
          ? (targets as Record<string, unknown>)
          : {};
      return [
        ref,
        {
          units: asAmount(fields.units),
          kilos: asAmount(fields.kilos),
          billing: asAmount(fields.billing),
        },
      ];
    })
  );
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

function nextDay(date: string): string {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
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

export async function getCurrentSellerPrimaryProgress(orgSlug: string) {
  const billing = await getCurrentSellerBillingProgress(orgSlug);
  const session = await createClient();
  const organization = await getOrganizationBySlug(orgSlug, session);
  if (!organization?.id) {
    throw new SellerProgressAccessError("Organización no encontrada.");
  }
  const { data: settingsRow, error } = await createAdminClient()
    .from("organization_settings")
    .select("settings")
    .eq("organization_id", organization.id)
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  const primary = generalPrimary(
    organizationSettingsSchema.parse(settingsRow?.settings ?? {})
      .seller_progress_primary
  );
  if (primary.measure === "billing") {
    return {
      ...billing,
      label: "Facturación neta sin IVA",
      measure: "billing" as const,
    };
  }
  const snapshot = await getSellerProgress(orgSlug, undefined, undefined, true);
  const row = snapshot.rows[0];
  return {
    month: snapshot.month,
    actual: row?.actual[primary.measure] ?? 0,
    target: row?.targets[primary.measure] ?? 0,
    goalsAvailable: snapshot.goalsAvailable,
    label: KPI_LABELS[primary.measure],
    measure: primary.measure,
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

/** Lee las líneas una sola vez y reutiliza productos para todos los KPI de venta. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: reads bounded lines and validates product metadata before aggregation
async function loadSoldLines({
  db,
  organizationId,
  sales,
  saleRows,
  month,
  range,
}: {
  db: SupabaseClient;
  organizationId: string;
  sales: SaleFact[];
  saleRows: Row[];
  month: string;
  range?: { from: string; to: string };
}): Promise<SoldLine[]> {
  const current = sales.filter(
    (sale) =>
      isSoldOrder(sale) &&
      sale.date.slice(0, 7) === month.slice(0, 7) &&
      (!range || (sale.date >= range.from && sale.date <= range.to))
  );
  const soldIds = new Set(current.map((sale) => sale.id));
  const saleById = new Map(saleRows.map((row) => [String(row.id), row]));
  const items: Row[] = [];
  for (let index = 0; index < current.length; index += ID_BATCH) {
    const ids = current.slice(index, index + ID_BATCH).map((sale) => sale.id);
    items.push(
      ...(await pages((from, to) =>
        db
          .from("sales_order_items")
          .select(
            "id, sales_order_id, product_id, quantity, unit_quantity, subtotal, is_adjustment"
          )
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
          .select("id, unit_of_measure, units_per_box, brand, supplier_id")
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
  const lines: SoldLine[] = [];
  for (const item of items) {
    const saleId = String(item.sales_order_id);
    if (!soldIds.has(saleId) || item.is_adjustment || !item.product_id) {
      continue;
    }
    const product = productById.get(String(item.product_id));
    if (!product) {
      throw new Error(
        "No se pudo identificar la unidad de un producto vendido."
      );
    }
    const saleRow = saleById.get(saleId);
    if (!saleRow) {
      continue;
    }
    lines.push({
      saleId,
      productId: String(item.product_id),
      quantity: asAmount(item.quantity),
      unitQuantity:
        item.unit_quantity == null ? null : asAmount(item.unit_quantity),
      subtotal: toArs(saleRow, asAmount(item.subtotal)),
      unit: String(product.unit_of_measure ?? ""),
      unitsPerBox:
        product.units_per_box == null ? null : asAmount(product.units_per_box),
      brand: String(product.brand ?? "").trim() || null,
      supplier: product.supplier_id ? String(product.supplier_id) : null,
    });
  }
  return lines;
}

/** Primera venta confirmada de cada cliente en toda la organización, aunque fuera de otro vendedor. */
async function firstCustomerSales(
  db: SupabaseClient,
  organizationId: string,
  sales: SaleFact[],
  until: string
): Promise<Map<string, { month: string; sellerId: string; date: string }>> {
  const customerIds = [
    ...new Set(
      sales
        .filter(isSoldOrder)
        .flatMap((sale) => (sale.customerId ? [sale.customerId] : []))
    ),
  ];
  const first = new Map<
    string,
    { month: string; sellerId: string; date: string; id: string }
  >();
  for (let index = 0; index < customerIds.length; index += ID_BATCH) {
    const batch = await pages((from, to) =>
      db
        .from("sales_orders")
        .select("id, customer_id, user_id, sale_date")
        .eq("organization_id", organizationId)
        .eq("document_type", "STANDARD")
        .in("status", ["CONFIRMED", "DISPATCH", "DELIVERED", "INCOMPLETE"])
        .in("customer_id", customerIds.slice(index, index + ID_BATCH))
        .lt("sale_date", until)
        .order("id")
        .range(from, to)
    );
    for (const row of batch) {
      const customerId = String(row.customer_id);
      const date = String(row.sale_date);
      const id = String(row.id);
      const earlier = first.get(customerId);
      if (!earlier || `${date}:${id}` < `${earlier.date}:${earlier.id}`) {
        first.set(customerId, {
          date,
          id,
          month: date.slice(0, 7),
          sellerId: String(row.user_id),
        });
      }
    }
  }
  return first;
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: combines organization-scoped reads and monthly facts without sharing seller data
export async function getSellerProgress(
  orgSlug: string,
  requestedMonth?: string,
  requestedRange?: { from: string; to: string },
  includeHiddenPrimary = false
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
  const range = isAdmin ? requestedRange : undefined;
  if (range) {
    const validDate = (date: string) =>
      DATE_ONLY.test(date) &&
      !Number.isNaN(Date.parse(`${date}T12:00:00Z`)) &&
      new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) === date;
    if (
      !(validDate(range.from) && validDate(range.to)) ||
      range.from.slice(0, 7) !== month.slice(0, 7) ||
      range.to.slice(0, 7) !== month.slice(0, 7) ||
      range.from > range.to
    ) {
      throw new Error("Rango de progreso inválido.");
    }
  }
  const [
    members,
    sales,
    visits,
    goalResult,
    settingsResult,
    productsResult,
    suppliersResult,
  ] = await Promise.all([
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
        .select(
          "id, seller_id, customer_id, site_id, visit_date, checked_in_at"
        )
        .eq("organization_id", organization.id)
        .gte("visit_date", range?.from ?? month)
        .lt("visit_date", range ? nextDay(range.to) : until);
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
    db
      .from("organization_settings")
      .select("settings")
      .eq("organization_id", organization.id)
      .maybeSingle(),
    isAdmin
      ? pages((from, to) =>
          db
            .from("products")
            .select("id, brand, supplier_id")
            .eq("organization_id", organization.id)
            .order("id")
            .range(from, to)
        )
      : Promise.resolve([]),
    pages((from, to) =>
      db
        .from("suppliers")
        .select("id, name")
        .eq("organization_id", organization.id)
        .order("id")
        .range(from, to)
    ),
  ]);
  if (settingsResult.error) {
    throw new Error(settingsResult.error.message);
  }
  const settings = organizationSettingsSchema.parse(
    settingsResult.data?.settings ?? {}
  );
  const visibleBrands =
    !isAdmin && settings.seller_progress_hidden_kpis.includes("brandSales")
      ? []
      : settings.seller_progress_brands;
  const brandOptions = [
    ...new Set(
      productsResult
        .map((row) => String(row.brand ?? "").trim())
        .filter(Boolean)
    ),
  ].sort((a, b) => a.localeCompare(b, "es"));
  const supplierOptions = suppliersResult.map((supplier) => ({
    id: String(supplier.id),
    name: String(supplier.name),
  }));
  const selectedSuppliers = suppliersResult
    .filter(
      (supplier) =>
        settings.seller_progress_suppliers.includes(String(supplier.id)) &&
        (isAdmin || !settings.seller_progress_suppliers_hidden)
    )
    .map((supplier) => ({
      id: String(supplier.id),
      name: String(supplier.name),
    }));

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
  const progress = monthlySellerKpis(facts, month, range);
  const visitFacts: VisitFact[] = visits.map((visit) => ({
    id: String(visit.id),
    sellerId: String(visit.seller_id),
    customerId: String(visit.customer_id),
    siteId: visit.site_id ? String(visit.site_id) : null,
    checkedIn: Boolean(visit.checked_in_at),
    date: String(visit.visit_date),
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
  const [lines, firstSales] = await Promise.all([
    loadSoldLines({
      db,
      organizationId: organization.id,
      sales: facts,
      saleRows: sales,
      month,
      range,
    }),
    firstCustomerSales(
      db,
      organization.id,
      facts.filter((sale) => sale.date >= month && sale.date < until),
      until
    ),
  ]);
  const activity = salesActivity({
    sales: facts,
    lines,
    visits: visitFacts,
    firstSales,
    month,
    range,
  });
  const sellingSites = sellingSitesBySeller(
    visitFacts,
    links,
    range
      ? facts.filter((sale) => sale.date >= range.from && sale.date <= range.to)
      : facts
  );
  const goalBySeller = new Map(
    goalResult.rows.map((goal) => [String(goal.seller_id), goal])
  );
  const rows = members.map(({ id, name }): SellerProgressRow => {
    const goal = goalBySeller.get(id);
    const storedBrandTargets = brandGoalMetrics(goal?.metric_targets);
    const brandGoals = productGoalMetrics(goal?.metric_targets, "brandGoals");
    const supplierGoals = productGoalMetrics(
      goal?.metric_targets,
      "supplierGoals"
    );
    const emptyProduct = (): ProductGoalValues => ({
      units: 0,
      kilos: 0,
      billing: 0,
    });
    const actual = {
      ...(progress.get(id) ?? emptyKpis()),
      ...activity.get(id)?.metrics,
      billing: progress.get(id)?.billing ?? 0,
      sellingSites: sellingSites.get(id) ?? 0,
    };
    const targets = goalMetrics(goal?.metric_targets);
    if (!isAdmin) {
      for (const key of settings.seller_progress_hidden_kpis) {
        if (
          key !== "brandSales" &&
          !(
            includeHiddenPrimary &&
            settings.seller_progress_primary.kind === "kpi" &&
            settings.seller_progress_primary.measure === key
          )
        ) {
          actual[key] = 0;
          targets[key] = 0;
        }
      }
    }
    return {
      sellerId: id,
      sellerName: name,
      actual,
      targets,
      brands: Object.fromEntries(
        visibleBrands.map((brand) => [
          brand,
          activity.get(id)?.brands[brand] ?? 0,
        ])
      ),
      brandUnits: Object.fromEntries(
        visibleBrands.map((brand) => [
          brand,
          activity.get(id)?.brandUnits[brand] ?? 0,
        ])
      ),
      brandTargets: Object.fromEntries(
        visibleBrands.map((brand) => [brand, storedBrandTargets[brand] ?? 0])
      ),
      brandMeasures: Object.fromEntries(
        visibleBrands.map((brand) => [
          brand,
          activity.get(id)?.brandMeasures[brand] ?? emptyProduct(),
        ])
      ),
      brandGoals: Object.fromEntries(
        visibleBrands.map((brand) => [
          brand,
          brandGoals[brand] ?? emptyProduct(),
        ])
      ),
      supplierMeasures: Object.fromEntries(
        selectedSuppliers.map((supplier) => [
          supplier.id,
          activity.get(id)?.suppliers[supplier.id] ?? emptyProduct(),
        ])
      ),
      supplierGoals: Object.fromEntries(
        selectedSuppliers.map((supplier) => [
          supplier.id,
          supplierGoals[supplier.id] ?? emptyProduct(),
        ])
      ),
    };
  });
  return {
    month,
    currentMonth,
    isAdmin,
    goalsAvailable: goalResult.available,
    hiddenKpis: settings.seller_progress_hidden_kpis,
    brands: visibleBrands,
    brandOptions,
    suppliers: selectedSuppliers,
    supplierOptions: isAdmin ? supplierOptions : [],
    suppliersHidden: settings.seller_progress_suppliers_hidden,
    brandMeasuresSelected: Object.fromEntries(
      visibleBrands.map((brand) => [
        brand,
        settings.seller_progress_brand_measures[brand] ?? "units",
      ])
    ),
    supplierMeasuresSelected: Object.fromEntries(
      selectedSuppliers.map((supplier) => [
        supplier.id,
        settings.seller_progress_supplier_measures[supplier.id] ?? "units",
      ])
    ),
    primary: generalPrimary(settings.seller_progress_primary),
    rows,
    range,
  };
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: validates target values and active memberships before the RLS-protected write
export async function saveSellerProgressGoal(input: {
  orgSlug: string;
  sellerId: string;
  month: string;
  targets: KpiValues;
  brandTargets?: Record<string, number>;
  brandGoals?: Record<string, ProductGoalValues>;
  supplierGoals?: Record<string, ProductGoalValues>;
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
    (
      [
        "units",
        "sellingSites",
        "boxes",
        "newCustomers",
        "buyingCustomers",
        "products",
        "visitedCustomers",
      ] as const
    ).some((key) => !Number.isSafeInteger(input.targets[key]))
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
  const { data: settingsRow, error: settingsError } = await session
    .from("organization_settings")
    .select("settings")
    .eq("organization_id", organization.id)
    .maybeSingle();
  if (settingsError) {
    throw new Error(settingsError.message);
  }
  const settings = organizationSettingsSchema.parse(
    settingsRow?.settings ?? {}
  );
  const brands = settings.seller_progress_brands;
  const brandTargets = input.brandTargets ?? {};
  if (
    Object.entries(brandTargets).some(
      ([brand, value]) =>
        !brands.includes(brand) ||
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < 0 ||
        value > 1_000_000_000_000
    )
  ) {
    throw new Error(
      "Las metas por marca deben corresponder a marcas configuradas y valores válidos."
    );
  }
  const validGoals = (
    goals: Record<string, ProductGoalValues>,
    allowed: string[]
  ) =>
    Object.entries(goals).every(
      ([ref, goalValues]) =>
        allowed.includes(ref) &&
        goalValues &&
        (["units", "kilos", "billing"] as const).every(
          (key) =>
            typeof goalValues[key] === "number" &&
            Number.isFinite(goalValues[key]) &&
            goalValues[key] >= 0 &&
            goalValues[key] <= 1_000_000_000_000 &&
            (key !== "units" || Number.isSafeInteger(goalValues[key]))
        )
    );
  if (
    !(
      validGoals(input.brandGoals ?? {}, brands) &&
      validGoals(input.supplierGoals ?? {}, settings.seller_progress_suppliers)
    )
  ) {
    throw new Error("Las metas de marcas y proveedores deben ser válidas.");
  }
  const { data: previousGoal, error: previousError } = await (
    session as unknown as SupabaseClient
  )
    .from("seller_progress_goals")
    .select("metric_targets")
    .eq("organization_id", organization.id)
    .eq("seller_id", input.sellerId)
    .eq("period_month", input.month)
    .maybeSingle();
  if (
    previousError &&
    !["PGRST205", "42P01", "PGRST204", "42703"].includes(
      previousError.code ?? ""
    )
  ) {
    throw new Error(previousError.message);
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
        metric_targets: Object.fromEntries([
          ...KPI_FIELDS.map((key) => [key, input.targets[key]]),
          [
            "brandSales",
            {
              ...brandGoalMetrics(previousGoal?.metric_targets),
              ...brandTargets,
            },
          ],
          [
            "brandGoals",
            {
              ...productGoalMetrics(previousGoal?.metric_targets, "brandGoals"),
              ...input.brandGoals,
            },
          ],
          [
            "supplierGoals",
            {
              ...productGoalMetrics(
                previousGoal?.metric_targets,
                "supplierGoals"
              ),
              ...input.supplierGoals,
            },
          ],
        ]),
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

type LayoutInput = {
  orgSlug: string;
  hiddenKpis: ProgressWidget[];
  brands: string[];
  suppliers?: string[];
  suppliersHidden?: boolean;
  brandMeasures?: Record<string, ProductGoalMeasure>;
  supplierMeasures?: Record<string, ProductGoalMeasure>;
  primary?: SellerProgressSnapshot["primary"];
};

function parseProgressLayout(input: LayoutInput) {
  const hidden = z
    .array(z.enum(PROGRESS_WIDGETS))
    .max(PROGRESS_WIDGETS.length)
    .parse(input.hiddenKpis);
  const brands = z
    .array(z.string().trim().min(1).max(100))
    .max(100)
    .parse(input.brands);
  const suppliers = z
    .array(z.uuid())
    .max(100)
    .parse(input.suppliers ?? []);
  const suppliersHidden = z.boolean().parse(input.suppliersHidden ?? false);
  const primary =
    organizationSettingsSchema.shape.seller_progress_primary.parse(
      input.primary ?? { kind: "kpi", ref: "", measure: "billing" }
    );
  const brandMeasures = z
    .record(z.string(), z.enum(PRODUCT_GOAL_MEASURES))
    .parse(input.brandMeasures ?? {});
  const supplierMeasures = z
    .record(z.string(), z.enum(PRODUCT_GOAL_MEASURES))
    .parse(input.supplierMeasures ?? {});
  if (
    new Set(hidden).size !== hidden.length ||
    new Set(brands).size !== brands.length ||
    new Set(suppliers).size !== suppliers.length
  ) {
    throw new Error("El diseño contiene indicadores o marcas repetidas.");
  }
  return {
    hidden,
    brands,
    suppliers,
    suppliersHidden,
    primary,
    brandMeasures,
    supplierMeasures,
  };
}

async function validateLayoutEntities(
  organizationId: string,
  brands: string[],
  suppliers: string[]
) {
  const validBrands = new Set(
    (
      await pages((from, to) =>
        createAdminClient()
          .from("products")
          .select("id, brand")
          .eq("organization_id", organizationId)
          .order("id")
          .range(from, to)
      )
    ).map((row) => String(row.brand ?? "").trim())
  );
  if (brands.some((brand) => !validBrands.has(brand))) {
    throw new Error("La marca elegida no pertenece a esta organización.");
  }
  const validSuppliers = new Set(
    (
      await pages((from, to) =>
        createAdminClient()
          .from("suppliers")
          .select("id")
          .eq("organization_id", organizationId)
          .order("id")
          .range(from, to)
      )
    ).map((row) => String(row.id))
  );
  if (suppliers.some((supplier) => !validSuppliers.has(supplier))) {
    throw new Error("El proveedor elegido no pertenece a esta organización.");
  }
}

/** El diseño es común a la organización y no altera metas ni cálculos. */
export async function saveSellerProgressLayout(
  input: LayoutInput
): Promise<void> {
  const access = await getSalesAccessContext(input.orgSlug);
  if (!(access.isOrganizationAdmin && access.userId)) {
    throw new SellerProgressAccessError(
      "Solo el administrador puede editar el progreso."
    );
  }
  const {
    hidden,
    brands,
    suppliers,
    suppliersHidden,
    primary,
    brandMeasures,
    supplierMeasures,
  } = parseProgressLayout(input);
  const session = await createClient();
  const organization = await getOrganizationBySlug(input.orgSlug, session);
  if (!organization?.id) {
    throw new Error("Organización no encontrada.");
  }
  const { data: member, error: memberError } = await session
    .from("organization_members")
    .select("user_id")
    .eq("organization_id", organization.id)
    .eq("user_id", access.userId)
    .eq("is_active", true)
    .is("disabled_at", null)
    .maybeSingle();
  if (memberError || !member) {
    throw new SellerProgressAccessError("Sin membresía activa.");
  }
  await validateLayoutEntities(organization.id, brands, suppliers);
  if (
    Object.keys(brandMeasures).some((brand) => !brands.includes(brand)) ||
    Object.keys(supplierMeasures).some(
      (supplier) => !suppliers.includes(supplier)
    )
  ) {
    throw new Error(
      "Las medidas deben corresponder a marcas y proveedores seleccionados."
    );
  }
  if (primary.kind !== "kpi" || primary.ref !== "") {
    throw new Error(
      "La meta principal de la PWA debe ser un indicador general."
    );
  }
  await updateOrgSettings(input.orgSlug, {
    seller_progress_hidden_kpis: hidden,
    seller_progress_brands: brands,
    seller_progress_suppliers: suppliers,
    seller_progress_suppliers_hidden: suppliersHidden,
    seller_progress_brand_measures: brandMeasures,
    seller_progress_supplier_measures: supplierMeasures,
    seller_progress_primary: primary,
  });
}
