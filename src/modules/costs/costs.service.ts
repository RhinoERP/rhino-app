import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { createClient } from "@/lib/supabase/server";
import {
  createDatasetReader,
  loadCommercialCreditLines,
  loadReceivableFacts,
} from "@/modules/commercial-ai/reports/loaders";
import { getOrganizationLayoutData } from "@/modules/organizations/service/organizations.service";
import {
  type CostSettings,
  DEFAULT_COST_SETTINGS,
  netPurchaseCost,
  type ProductCostState,
  purchaseUnitCost,
  replacementCost,
  type SaleLine,
} from "./costs";
import {
  buildKardex,
  type CostMethod,
  type KardexMovement,
  movementKind,
} from "./kardex";
import {
  type FinanceDays,
  type ProfitSettings,
  weightedDays,
} from "./profitability";

/*
 * Costos (Kardex): lee movimientos de stock, recepciones de compra y listas
 * con la clave de servicio, SIEMPRE filtrando por organización. El permiso se
 * chequea en código (resolveCostsAccess).
 */

export class CostsError extends Error {}

export type CostsAccess = {
  orgSlug: string;
  organizationId: string;
  orgName: string;
  userId: string;
  canManage: boolean;
  /** Aprueba mermas pendientes (administrador). */
  canApprove: boolean;
};

const VIEW = ["organization.admin", "inventory.manage", "columns.view_cost"];
const MANAGE = ["organization.admin", "inventory.manage"];
const PAGE = 1000;
const MAX_ROWS = 80_000;
const CHUNK = 150;

export async function resolveCostsAccess(
  orgSlug: string
): Promise<CostsAccess> {
  const layout = await getOrganizationLayoutData(orgSlug);
  if (!layout) {
    throw new CostsError("No tenés acceso a esta empresa.");
  }
  const perms = layout.permissions;
  if (!perms.some((p) => VIEW.includes(p))) {
    throw new CostsError("No tenés permiso para ver costos.");
  }
  const org = layout.currentOrganization;
  return {
    orgSlug,
    organizationId: org.id,
    orgName: org.name,
    userId: String(layout.user?.sub ?? ""),
    canManage: perms.some((p) => MANAGE.includes(p)),
    canApprove: perms.includes("organization.admin"),
  };
}

export function serviceDb(): SupabaseClient {
  return createAdminClient() as unknown as SupabaseClient;
}

type Row = Record<string, unknown>;

async function fetchAll(
  build: (
    from: number,
    to: number
  ) => PromiseLike<{
    data: Row[] | null;
    error: { message: string } | null;
  }>
): Promise<{ rows: Row[]; truncated: boolean }> {
  const rows: Row[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) {
      throw new CostsError(error.message);
    }
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) {
      return { rows, truncated: false };
    }
  }
  return { rows, truncated: true };
}

function chunks<T>(list: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) {
    out.push(list.slice(i, i + size));
  }
  return out;
}

const num = (v: unknown) => Number(v) || 0;
const text = (v: unknown) => (v === null || v === undefined ? null : String(v));

// ─── Configuración ─────────────────────────────────────────────────────────

export async function getCostSettings(
  db: SupabaseClient,
  organizationId: string
): Promise<CostSettings> {
  const { data } = await db
    .from("cost_settings")
    .select("*")
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (!data) {
    return DEFAULT_COST_SETTINGS;
  }
  return {
    method: data.method === "PEPS" ? "PEPS" : "PPP",
    includeExtraCosts: Boolean(data.include_extra_costs),
    nonRecoverableTaxIds: (data.non_recoverable_tax_ids as string[]) ?? [],
    autoUpdateCost: data.auto_update_cost !== false,
    costJumpPct: num(data.cost_jump_pct) || DEFAULT_COST_SETTINGS.costJumpPct,
    profit: {
      iibbPct: num(data.iibb_pct),
      bankTaxPct: num(data.bank_tax_pct),
      monthlyRatePct: num(data.monthly_rate_pct),
      supplierDays: data.supplier_days == null ? null : num(data.supplier_days),
    },
  };
}

// ─── Productos ─────────────────────────────────────────────────────────────

export type ProductInfo = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  category: string;
  supplier: string;
  listCost: number | null;
  listCurrency: string | null;
  /** Desde cuándo rige la lista vigente. */
  listDate: string | null;
};

async function loadProducts(
  db: SupabaseClient,
  organizationId: string,
  ids?: string[]
): Promise<Map<string, ProductInfo>> {
  const result = new Map<string, ProductInfo>();
  const groups = ids ? chunks(ids) : [null];
  for (const group of groups) {
    const products = await fetchAll((from, to) => {
      let q = db
        .from("products")
        .select(
          "id, sku, name, unit_of_measure, categories!products_category_id_fkey(name), suppliers!products_supplier_id_fkey(name)"
        )
        .eq("organization_id", organizationId);
      if (group) {
        q = q.in("id", group);
      }
      return q.order("id").range(from, to);
    });
    const prices = await fetchAll((from, to) => {
      let q = db
        .from("products_with_price")
        .select("id, cost_price, currency, active_price_list_valid_from")
        .eq("organization_id", organizationId);
      if (group) {
        q = q.in("id", group);
      }
      return q.order("id").range(from, to);
    });
    const priceOf = new Map(prices.rows.map((p) => [String(p.id), p]));
    for (const p of products.rows) {
      const price = priceOf.get(String(p.id));
      const cost = price?.cost_price;
      result.set(String(p.id), {
        id: String(p.id),
        name: String(p.name ?? "Producto"),
        sku: text(p.sku),
        unit: String(p.unit_of_measure ?? "UN"),
        category: String((p.categories as Row | null)?.name ?? "Sin categoría"),
        supplier: String((p.suppliers as Row | null)?.name ?? "Sin proveedor"),
        listCost: cost === null || cost === undefined ? null : num(cost),
        listCurrency: text(price?.currency) ?? "ARS",
        listDate: text(price?.active_price_list_valid_from),
      });
    }
  }
  return result;
}

// ─── Movimientos y lotes ───────────────────────────────────────────────────

type RawMovement = KardexMovement & {
  lotId: string;
  previousStock: number;
  receiptId: string | null;
};

async function loadMovements(
  db: SupabaseClient,
  organizationId: string,
  productIds?: string[]
): Promise<{ movements: RawMovement[]; truncated: boolean }> {
  const out: RawMovement[] = [];
  let truncated = false;
  const groups = productIds ? chunks(productIds, 50) : [null];
  for (const group of groups) {
    const res = await fetchAll((from, to) => {
      let q = db
        .from("stock_movements")
        .select(
          "id, created_at, lot_id, warehouse_id, type, source, reason, previous_stock, new_stock, purchase_receipt_id, transfer_id, product_lots!stock_movements_lot_id_fkey!inner(product_id)"
        )
        .eq("organization_id", organizationId);
      if (group) {
        q = q.in("product_lots.product_id", group);
      }
      return q.order("created_at").order("id").range(from, to);
    });
    truncated ||= res.truncated;
    for (const m of res.rows) {
      const receiptId = text(m.purchase_receipt_id);
      const transferId = text(m.transfer_id);
      out.push({
        id: String(m.id),
        date: String(m.created_at),
        productId: String((m.product_lots as Row).product_id),
        warehouseId: String(m.warehouse_id),
        lotId: String(m.lot_id),
        delta: num(m.new_stock) - num(m.previous_stock),
        previousStock: num(m.previous_stock),
        kind: movementKind({
          type: String(m.type),
          source: text(m.source),
          reason: text(m.reason),
          transferId,
          hasReceipt: Boolean(receiptId),
        }),
        document: text(m.reason),
        unitCost: null,
        transferId,
        receiptId,
      });
    }
  }
  return { movements: out, truncated };
}

type LotRow = {
  id: string;
  productId: string;
  warehouseId: string;
  qty: number;
};

async function loadLots(
  db: SupabaseClient,
  organizationId: string,
  productIds?: string[]
): Promise<LotRow[]> {
  const out: LotRow[] = [];
  const groups = productIds ? chunks(productIds) : [null];
  for (const group of groups) {
    const res = await fetchAll((from, to) => {
      let q = db
        .from("product_lots")
        .select("id, product_id, warehouse_id, quantity_available")
        .eq("organization_id", organizationId);
      if (group) {
        q = q.in("product_id", group);
      }
      return q.order("id").range(from, to);
    });
    for (const l of res.rows) {
      out.push({
        id: String(l.id),
        productId: String(l.product_id),
        warehouseId: String(l.warehouse_id),
        qty: num(l.quantity_available),
      });
    }
  }
  return out;
}

/**
 * Stock que ya estaba antes del primer movimiento registrado de cada lote
 * (importaciones, altas viejas): el "saldo inicial" del Kardex.
 */
function openingByProduct(
  lots: LotRow[],
  movements: RawMovement[]
): Map<string, number> {
  const firstByLot = new Map<string, RawMovement>();
  for (const m of movements) {
    const seen = firstByLot.get(m.lotId);
    if (!seen || m.date < seen.date) {
      firstByLot.set(m.lotId, m);
    }
  }
  const opening = new Map<string, number>();
  for (const lot of lots) {
    const first = firstByLot.get(lot.id);
    const qty = first ? first.previousStock : lot.qty;
    if (qty > 0) {
      opening.set(lot.productId, (opening.get(lot.productId) ?? 0) + qty);
    }
  }
  return opening;
}

// ─── Costo de las compras recibidas ────────────────────────────────────────

type ReceiptCosts = {
  /** `${receiptId}:${productId}` → costo unitario en pesos. */
  costs: Map<string, number>;
  /** Recepción → "Compra #12 · Proveedor · Fact. A 0001-…". */
  labels: Map<string, string>;
  ordersWithoutRate: number;
};

type OrderData = {
  orders: Map<string, Row>;
  orderItems: Map<string, Row[]>;
  rates: Map<string, number>;
  extras: Map<string, number>;
  itemTax: Map<string, number>;
  orderTax: Map<string, number>;
};

function addTo(map: Map<string, number>, key: string, value: number) {
  map.set(key, (map.get(key) ?? 0) + value);
}

async function fetchReceiptItems(
  db: SupabaseClient,
  organizationId: string,
  receiptIds: string[]
): Promise<Row[]> {
  const items: Row[] = [];
  for (const group of chunks(receiptIds)) {
    const res = await fetchAll((from, to) =>
      db
        .from("purchase_receipt_items")
        .select(
          "receipt_id, product_id, quantity, unit_cost, purchase_order_item_id, purchase_order_id"
        )
        .eq("organization_id", organizationId)
        .in("receipt_id", group)
        .order("id")
        .range(from, to)
    );
    items.push(...res.rows);
  }
  return items;
}

async function fetchExtrasAndTaxes(
  db: SupabaseClient,
  scope: { organizationId: string; group: string[] },
  settings: CostSettings,
  data: OrderData
) {
  const { organizationId, group } = scope;
  if (settings.includeExtraCosts) {
    const { data: rows } = await db
      .from("purchase_extra_costs")
      .select("purchase_order_id, amount")
      .eq("organization_id", organizationId)
      .in("purchase_order_id", group);
    for (const e of rows ?? []) {
      addTo(data.extras, String(e.purchase_order_id), num(e.amount));
    }
  }
  const taxIds = settings.nonRecoverableTaxIds;
  if (!taxIds.length) {
    return;
  }
  const [it, ot] = await Promise.all([
    db
      .from("purchase_order_item_taxes")
      .select("purchase_order_item_id, tax_amount")
      .eq("organization_id", organizationId)
      .in("purchase_order_id", group)
      .in("tax_id", taxIds),
    db
      .from("purchase_order_taxes")
      .select("purchase_order_id, tax_amount")
      .eq("organization_id", organizationId)
      .in("purchase_order_id", group)
      .in("tax_id", taxIds),
  ]);
  for (const t of it.data ?? []) {
    addTo(data.itemTax, String(t.purchase_order_item_id), num(t.tax_amount));
  }
  for (const t of ot.data ?? []) {
    addTo(data.orderTax, String(t.purchase_order_id), num(t.tax_amount));
  }
}

async function fetchOrderData(
  db: SupabaseClient,
  organizationId: string,
  orderIds: string[],
  settings: CostSettings
): Promise<OrderData> {
  const data: OrderData = {
    orders: new Map(),
    orderItems: new Map(),
    rates: new Map(),
    extras: new Map(),
    itemTax: new Map(),
    orderTax: new Map(),
  };
  for (const group of chunks(orderIds)) {
    const [po, poi, inv] = await Promise.all([
      db
        .from("purchase_orders")
        .select(
          "id, currency, global_discount_percentage, purchase_number, remittance_number, suppliers(name)"
        )
        .eq("organization_id", organizationId)
        .in("id", group),
      fetchAll((from, to) =>
        db
          .from("purchase_order_items")
          .select(
            "id, purchase_order_id, quantity, subtotal, unit_cost, discount_percentage"
          )
          .eq("organization_id", organizationId)
          .in("purchase_order_id", group)
          .order("id")
          .range(from, to)
      ),
      db
        .from("supplier_invoices")
        .select("purchase_order_id, exchange_rate")
        .eq("organization_id", organizationId)
        .in("purchase_order_id", group),
    ]);
    for (const o of po.data ?? []) {
      data.orders.set(String(o.id), o);
    }
    for (const i of poi.rows) {
      const key = String(i.purchase_order_id);
      data.orderItems.set(key, [...(data.orderItems.get(key) ?? []), i]);
    }
    for (const r of inv.data ?? []) {
      if (num(r.exchange_rate) > 0) {
        data.rates.set(String(r.purchase_order_id), num(r.exchange_rate));
      }
    }
    await fetchExtrasAndTaxes(db, { organizationId, group }, settings, data);
  }
  return data;
}

type OrderRatio = { ratio: number; rate: number | null };

/** Cotización de cada compra y cuánto suman gastos e impuestos sobre su neto. */
function orderRatios(data: OrderData): Map<string, OrderRatio> {
  const ratios = new Map<string, OrderRatio>();
  for (const [orderId, order] of data.orders) {
    const currency = text(order.currency) ?? "ARS";
    const rate = currency === "ARS" ? 1 : (data.rates.get(orderId) ?? null);
    const globalDiscountPct = num(order.global_discount_percentage);
    // Neto de la compra: subtotal de cada línea (sirve igual por kilo o
    // por unidad) con el descuento global.
    const netTotal =
      (data.orderItems.get(orderId) ?? []).reduce(
        (sum, i) =>
          sum +
          (num(i.subtotal) ||
            num(i.quantity) *
              netPurchaseCost({
                unitCost: num(i.unit_cost),
                itemDiscountPct: num(i.discount_percentage),
                globalDiscountPct: 0,
              })),
        0
      ) *
      (1 - Math.min(Math.max(globalDiscountPct, 0), 100) / 100);
    const netArs = netTotal * (rate ?? 0);
    const extraArs =
      (data.extras.get(orderId) ?? 0) +
      (data.orderTax.get(orderId) ?? 0) * (rate ?? 0);
    ratios.set(orderId, { ratio: netArs > 0 ? extraArs / netArs : 0, rate });
  }
  return ratios;
}

function lineUnitCost(
  line: Row,
  data: OrderData,
  itemById: Map<string, Row>,
  ratios: Map<string, OrderRatio>
): number | null {
  const orderId = String(line.purchase_order_id);
  const order = data.orders.get(orderId);
  const info = ratios.get(orderId);
  if (!(order && info) || info.rate === null) {
    return null;
  }
  const poItem = itemById.get(String(line.purchase_order_item_id));
  const itemTax = data.itemTax.get(String(line.purchase_order_item_id)) ?? 0;
  // El impuesto de la línea, como proporción de su subtotal (por kilo o por
  // unidad da lo mismo).
  const lineSubtotal = num(poItem?.subtotal);
  const net = netPurchaseCost({
    unitCost: num(line.unit_cost),
    itemDiscountPct: num(poItem?.discount_percentage),
    globalDiscountPct: num(order.global_discount_percentage),
  });
  return purchaseUnitCost({
    net,
    currency: text(order.currency),
    exchangeRate: info.rate,
    extraRatio: info.ratio,
    taxPerUnit: lineSubtotal > 0 ? (net * itemTax) / lineSubtotal : 0,
  });
}

async function loadReceiptCosts(
  db: SupabaseClient,
  organizationId: string,
  receiptIds: string[],
  settings: CostSettings
): Promise<ReceiptCosts> {
  const costs = new Map<string, number>();
  const labels = new Map<string, string>();
  if (!receiptIds.length) {
    return { costs, labels, ordersWithoutRate: 0 };
  }
  const items = await fetchReceiptItems(db, organizationId, receiptIds);
  const orderIds = [...new Set(items.map((i) => String(i.purchase_order_id)))];
  const data = await fetchOrderData(db, organizationId, orderIds, settings);
  const ratios = orderRatios(data);
  const itemById = new Map<string, Row>();
  for (const list of data.orderItems.values()) {
    for (const i of list) {
      itemById.set(String(i.id), i);
    }
  }
  const sums = new Map<string, { qty: number; value: number }>();
  for (const line of items) {
    const unit = lineUnitCost(line, data, itemById, ratios);
    if (unit === null) {
      continue;
    }
    const key = `${line.receipt_id}:${line.product_id}`;
    const acc = sums.get(key) ?? { qty: 0, value: 0 };
    acc.qty += num(line.quantity);
    acc.value += num(line.quantity) * unit;
    sums.set(key, acc);
  }
  for (const [key, sum] of sums) {
    if (sum.qty > 0) {
      costs.set(key, sum.value / sum.qty);
    }
  }
  const ordersWithoutRate = [...ratios.values()].filter(
    (r) => r.rate === null
  ).length;
  for (const line of items) {
    const order = data.orders.get(String(line.purchase_order_id));
    if (order && !labels.has(String(line.receipt_id))) {
      labels.set(String(line.receipt_id), purchaseLabel(order));
    }
  }
  return { costs, labels, ordersWithoutRate };
}

function purchaseLabel(order: Row): string {
  const supplier = text((order.suppliers as Row | null)?.name);
  const number = order.purchase_number
    ? `Compra #${order.purchase_number}`
    : "Compra";
  const doc = text(order.remittance_number);
  return [number, supplier, doc ? `Fact./remito ${doc}` : null]
    .filter(Boolean)
    .join(" · ");
}

// ─── Historial de listas (para valuar el saldo inicial) ────────────────────

type ListPoint = { date: string; cost: number };

async function loadListHistory(
  db: SupabaseClient,
  organizationId: string,
  productIds: string[]
): Promise<Map<string, ListPoint[]>> {
  const history = new Map<string, ListPoint[]>();
  for (const group of chunks(productIds)) {
    const res = await fetchAll((from, to) =>
      db
        .from("price_list_items")
        .select(
          "product_id, cost_price, currency, price_lists!inner(organization_id, valid_from, currency)"
        )
        .eq("price_lists.organization_id", organizationId)
        .in("product_id", group)
        .order("id")
        .range(from, to)
    );
    for (const row of res.rows) {
      const list = row.price_lists as Row;
      const currency = text(row.currency) ?? text(list.currency) ?? "ARS";
      if (currency !== "ARS" || num(row.cost_price) <= 0) {
        continue;
      }
      const key = String(row.product_id);
      const points = history.get(key) ?? [];
      points.push({
        date: String(list.valid_from).slice(0, 10),
        cost: num(row.cost_price),
      });
      history.set(key, points);
    }
  }
  for (const points of history.values()) {
    points.sort((a, b) => a.date.localeCompare(b.date));
  }
  return history;
}

/** Último costo que el Kardex escribió en la lista de cada producto. */
async function loadKardexWrites(
  db: SupabaseClient,
  organizationId: string,
  productIds: string[]
): Promise<Map<string, { cost: number; date: string }>> {
  const last = new Map<string, { cost: number; date: string }>();
  for (const group of chunks(productIds)) {
    const { data } = await db
      .from("product_cost_updates")
      .select("product_id, new_cost, created_at")
      .eq("organization_id", organizationId)
      .in("product_id", group)
      .order("created_at", { ascending: false })
      .limit(5000);
    for (const row of data ?? []) {
      const key = String(row.product_id);
      if (!last.has(key)) {
        last.set(key, {
          cost: num(row.new_cost),
          date: String(row.created_at),
        });
      }
    }
  }
  return last;
}

/** Costo de lista vigente en una fecha (o la primera lista, si es anterior). */
function listCostAt(
  points: ListPoint[] | undefined,
  day: string
): number | null {
  if (!points?.length) {
    return null;
  }
  let cost = points[0].cost;
  for (const p of points) {
    if (p.date > day) {
      break;
    }
    cost = p.cost;
  }
  return cost;
}

// ─── Kardex por producto ───────────────────────────────────────────────────

export type CostBook = {
  settings: CostSettings;
  products: Map<string, ProductInfo>;
  states: ProductCostState[];
  /** Stock por depósito y producto al día de hoy. */
  lots: LotRow[];
  movements: RawMovement[];
  ordersWithoutRate: number;
  truncated: boolean;
};

function groupByProduct(movements: RawMovement[]): Map<string, RawMovement[]> {
  const byProduct = new Map<string, RawMovement[]>();
  for (const m of movements) {
    const list = byProduct.get(m.productId);
    if (list) {
      list.push(m);
    } else {
      byProduct.set(m.productId, [m]);
    }
  }
  return byProduct;
}

function productState(
  info: ProductInfo,
  list: RawMovement[],
  options: {
    method: CostMethod;
    openingQty: number;
    history?: ListPoint[];
    kardexWrite?: { cost: number; date: string };
  }
): ProductCostState {
  // Una lista en dólares no sirve para valuar en pesos.
  const listCost =
    info.listCurrency && info.listCurrency !== "ARS" ? null : info.listCost;
  const firstPurchase =
    [...list]
      .sort((a, b) => a.date.localeCompare(b.date))
      .find((m) => m.unitCost !== null)?.unitCost ?? null;
  const firstDay = [...list]
    .sort((a, b) => a.date.localeCompare(b.date))[0]
    ?.date.slice(0, 10);
  // El saldo inicial se valúa con la lista vigente en ese momento.
  const listAtOpening = firstDay ? listCostAt(options.history, firstDay) : null;
  const kardex = buildKardex(list, {
    method: options.method,
    openingQty: options.openingQty,
    openingCost: listAtOpening ?? firstPurchase ?? listCost,
    fallbackCost: listCost ?? firstPurchase,
  });
  const purchases = kardex.rows
    .filter((r) => r.kind === "compra" && !r.estimated)
    .map((r) => ({ date: r.date, cost: r.unitCost }));
  const write = options.kardexWrite;
  return {
    productId: info.id,
    product: info.name,
    qty: kardex.final.qty,
    unitCost: kardex.final.unitCost,
    listCost: info.listCost,
    listCurrency: info.listCurrency,
    replacement: replacementCost({
      listCost,
      listDate: info.listDate,
      // Si el costo de la lista lo puso el Kardex, no es precio del proveedor.
      listWrittenByKardex: Boolean(
        write &&
          listCost !== null &&
          Math.abs(write.cost - listCost) < 0.01 &&
          write.date.slice(0, 10) >= (info.listDate ?? "")
      ),
      lastPurchase: purchases.at(-1) ?? null,
    }),
    kardex,
    purchases,
  };
}

/** Arma el Kardex de todos los productos (o de algunos) con la config. */
export async function buildCostBook(
  db: SupabaseClient,
  organizationId: string,
  options: { productIds?: string[]; method?: CostMethod } = {}
): Promise<CostBook> {
  const settings = await getCostSettings(db, organizationId);
  const method = options.method ?? settings.method;
  const [{ movements, truncated }, lots] = await Promise.all([
    loadMovements(db, organizationId, options.productIds),
    loadLots(db, organizationId, options.productIds),
  ]);
  const receiptIds = [
    ...new Set(
      movements.map((m) => m.receiptId).filter((r): r is string => Boolean(r))
    ),
  ];
  const receipts = await loadReceiptCosts(
    db,
    organizationId,
    receiptIds,
    settings
  );
  for (const m of movements) {
    if (m.receiptId && m.delta > 0) {
      m.unitCost = receipts.costs.get(`${m.receiptId}:${m.productId}`) ?? null;
      m.document = receipts.labels.get(m.receiptId) ?? m.document;
    }
  }

  const opening = openingByProduct(lots, movements);
  const byProduct = groupByProduct(movements);
  const ids = new Set<string>([...byProduct.keys(), ...opening.keys()]);
  for (const lot of lots) {
    if (lot.qty !== 0) {
      ids.add(lot.productId);
    }
  }
  const [products, history, writes] = await Promise.all([
    loadProducts(db, organizationId, [...ids]),
    loadListHistory(db, organizationId, [...ids]),
    loadKardexWrites(db, organizationId, [...ids]),
  ]);
  const states: ProductCostState[] = [];
  for (const productId of ids) {
    const info = products.get(productId);
    if (info) {
      states.push(
        productState(info, byProduct.get(productId) ?? [], {
          method,
          openingQty: opening.get(productId) ?? 0,
          history: history.get(productId),
          kardexWrite: writes.get(productId),
        })
      );
    }
  }
  return {
    settings: { ...settings, method },
    products,
    states,
    lots,
    movements,
    ordersWithoutRate: receipts.ordersWithoutRate,
    truncated,
  };
}

// ─── Ventas para el costo de lo vendido ────────────────────────────────────

type Fact = Record<string, unknown>;

function distributionLine(r: Fact): SaleLine {
  return {
    date: String(r.fecha),
    productId: String(r.producto_id),
    product: String(r.producto ?? "Producto"),
    category: String(r.categoria ?? "Sin categoría"),
    customer: String(r.cliente ?? "Sin cliente"),
    seller: String(r.vendedor ?? "Sin asignar"),
    channel: "Distribución",
    brand: String(r.marca ?? "Sin marca"),
    supplier: String(r.proveedor ?? "Sin proveedor"),
    // Por kilo/litro el stock se lleva en kilos: la venta también.
    qty: num(r.kilos) > 0 ? num(r.kilos) : num(r.unidades),
    amount: num(r.importe),
  };
}

function counterLine(r: Fact): SaleLine {
  return {
    date: String(r.fecha),
    productId: String(r.producto_id),
    product: String(r.producto ?? "Producto"),
    category: String(r.categoria ?? "Sin categoría"),
    customer: "Consumidor final",
    seller: "Mostrador",
    channel: "Mostrador",
    brand: String(r.marca ?? "Sin marca"),
    supplier: String(r.proveedor ?? "Sin proveedor"),
    qty: num(r.cantidad),
    amount: num(r.total),
  };
}

const NO_ROWS = { rows: [], truncated: false, notes: [] };

export async function loadSaleLines(
  access: CostsAccess,
  range: { from: string; to: string }
): Promise<{ lines: SaleLine[]; truncated: boolean }> {
  const ctx = {
    db: serviceDb(),
    userDb: (await createClient()) as unknown as SupabaseClient,
    organizationId: access.organizationId,
    orgSlug: access.orgSlug,
    today: new Date().toISOString().slice(0, 10),
    restrictToUserId: null,
  };
  const read = createDatasetReader(ctx);
  const [sales, counter, credits] = await Promise.all([
    read("ventas_productos", range),
    read("mostrador_productos", range).catch(() => NO_ROWS),
    loadCommercialCreditLines(ctx, range).catch(() => NO_ROWS),
  ]);
  const lines: SaleLine[] = [
    ...sales.rows.filter((r) => r.producto_id).map(distributionLine),
    ...counter.rows.filter((r) => r.producto_id).map(counterLine),
    ...creditSaleLines(credits.rows),
  ];
  return {
    lines,
    truncated: sales.truncated || counter.truncated || credits.truncated,
  };
}

function creditSaleLines(rows: Record<string, unknown>[]): SaleLine[] {
  return rows.map((r) => ({
    date: String(r.fecha),
    productId: String(r.producto_id ?? ""),
    product: String(r.producto ?? "Nota de crédito sin producto"),
    category: String(r.categoria ?? "Sin categoría"),
    customer: String(r.cliente ?? "Sin cliente"),
    seller: String(r.vendedor ?? "Sin asignar"),
    channel: "Distribución",
    brand: String(r.marca ?? "Sin marca"),
    supplier: String(r.proveedor ?? "Sin proveedor"),
    qty: 0,
    amount: num(r.neto),
    creditNote: true,
  }));
}

/** Días reales de cobro por cliente y de pago a proveedores (último año). */
export async function loadFinanceDays(
  access: CostsAccess,
  profit: ProfitSettings
): Promise<FinanceDays> {
  const today = new Date().toISOString().slice(0, 10);
  const since = new Date(Date.now() - 365 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const ctx = {
    db: serviceDb(),
    userDb: serviceDb(),
    organizationId: access.organizationId,
    orgSlug: access.orgSlug,
    today,
    restrictToUserId: null,
  };
  const facts = await loadReceivableFacts(ctx).catch(() => ({
    receivables: [],
    payments: [],
    truncated: false,
  }));
  const byId = new Map(facts.receivables.map((r) => [r.id, r]));
  const perCustomer = new Map<
    string,
    { issued: string; paid: string; amount: number }[]
  >();
  const all: { issued: string; paid: string; amount: number }[] = [];
  for (const p of facts.payments) {
    const r = byId.get(p.receivableId);
    if (!r || p.date < since) {
      continue;
    }
    const row = { issued: r.issued, paid: p.date, amount: p.amount };
    all.push(row);
    const key = r.cliente ?? "Sin cliente";
    perCustomer.set(key, [...(perCustomer.get(key) ?? []), row]);
  }
  const customerDays = new Map<string, number>();
  for (const [k, rows] of perCustomer) {
    const d = weightedDays(rows);
    if (d !== null) {
      customerDays.set(k, d);
    }
  }
  return {
    customerDays,
    defaultCustomerDays: weightedDays(all) ?? 30,
    supplierDays:
      profit.supplierDays ?? (await realSupplierDays(access, since)),
  };
}

async function realSupplierDays(
  access: CostsAccess,
  since: string
): Promise<number> {
  const { data } = await serviceDb()
    .from("payable_payments")
    .select(
      "payment_date, amount_ars, amount, accounts_payable!inner(created_at)"
    )
    .eq("organization_id", access.organizationId)
    .is("cancelled_at", null)
    .gte("payment_date", since)
    .limit(5000);
  const rows = ((data ?? []) as Record<string, unknown>[]).map((p) => ({
    issued: String(
      (p.accounts_payable as Record<string, unknown>)?.created_at ?? ""
    ),
    paid: String(p.payment_date ?? ""),
    amount: num(p.amount_ars ?? p.amount),
  }));
  return weightedDays(rows) ?? 0;
}

// ─── Actualización del costo del producto ──────────────────────────────────

type PriceItem = { id: string; cost: number; currency: string };

function toPriceItem(row: Row): PriceItem {
  return {
    id: String(row.id),
    cost: num(row.cost_price),
    currency:
      text(row.currency) ?? text((row.price_lists as Row).currency) ?? "ARS",
  };
}

const byValidFrom = (a: Row, b: Row) =>
  String((b.price_lists as Row).valid_from).localeCompare(
    String((a.price_lists as Row).valid_from)
  );

/**
 * Los ítems de lista que hoy definen el costo del producto. La app usa dos
 * reglas: la vista de precios toma la lista más nueva vigente, y la ficha del
 * producto la lista activa más nueva de su proveedor. Se actualizan las dos.
 */
async function activePriceItems(
  db: SupabaseClient,
  organizationId: string,
  productId: string
): Promise<PriceItem[]> {
  const today = new Date().toISOString().slice(0, 10);
  const [{ data }, { data: product }] = await Promise.all([
    db
      .from("price_list_items")
      .select(
        "id, cost_price, currency, price_lists!inner(organization_id, valid_from, currency, is_active, supplier_id)"
      )
      .eq("product_id", productId)
      .eq("price_lists.organization_id", organizationId)
      .limit(200),
    db.from("products").select("supplier_id").eq("id", productId).maybeSingle(),
  ]);
  const rows = ((data ?? []) as Row[]).sort(byValidFrom);
  const list = (r: Row) => r.price_lists as Row;
  const viewItem = rows.find((r) => String(list(r).valid_from) <= today);
  const sheetItem = rows.find(
    (r) =>
      list(r).is_active === true &&
      (!product?.supplier_id || list(r).supplier_id === product.supplier_id)
  );
  const items = new Map<string, PriceItem>();
  for (const row of [viewItem, sheetItem]) {
    if (row) {
      items.set(String(row.id), toPriceItem(row));
    }
  }
  return [...items.values()];
}

export type CostUpdateResult = {
  updated: number;
  skipped: { product: string; reason: string }[];
};

/**
 * Pasa el costo del Kardex al costo del producto (ítem de lista vigente, en
 * pesos). Registra cada cambio en product_cost_updates.
 */
export async function applyKardexCosts(params: {
  organizationId: string;
  productIds?: string[];
  origin: "compra" | "manual";
  receiptId?: string | null;
  actorId?: string | null;
}): Promise<CostUpdateResult> {
  const db = serviceDb();
  const book = await buildCostBook(db, params.organizationId, {
    productIds: params.productIds,
  });
  const result: CostUpdateResult = { updated: 0, skipped: [] };
  for (const state of book.states) {
    // Solo productos con al menos una compra valuada.
    if (!state.purchases.length || state.unitCost <= 0) {
      continue;
    }
    const items = await activePriceItems(
      db,
      params.organizationId,
      state.productId
    );
    if (!items.length) {
      result.skipped.push({
        product: state.product,
        reason: "no tiene lista de precios",
      });
      continue;
    }
    const next = Math.round(state.unitCost * 100) / 100;
    const changed = await writeCost(db, items, next, {
      ...params,
      productId: state.productId,
      method: book.settings.method,
    });
    if (changed.skipped) {
      result.skipped.push({ product: state.product, reason: changed.skipped });
    }
    if (changed.updated) {
      result.updated += 1;
    }
  }
  return result;
}

/** Escribe el costo nuevo en los ítems en pesos y deja el historial. */
async function writeCost(
  db: SupabaseClient,
  items: PriceItem[],
  next: number,
  ctx: {
    organizationId: string;
    productId: string;
    method: CostMethod;
    origin: "compra" | "manual";
    receiptId?: string | null;
    actorId?: string | null;
  }
): Promise<{ updated: boolean; skipped: string | null }> {
  let updated = false;
  let skipped: string | null = null;
  for (const item of items) {
    if (item.currency !== "ARS") {
      skipped = `su lista está en ${item.currency}`;
      continue;
    }
    if (item.cost > 0 && Math.abs(next - item.cost) / item.cost < 0.001) {
      continue;
    }
    const { error } = await db
      .from("price_list_items")
      .update({ cost_price: next })
      .eq("id", item.id);
    if (error) {
      skipped = error.message;
      continue;
    }
    await db.from("product_cost_updates").insert({
      organization_id: ctx.organizationId,
      product_id: ctx.productId,
      price_list_item_id: item.id,
      previous_cost: item.cost,
      new_cost: next,
      method: ctx.method,
      origin: ctx.origin,
      purchase_receipt_id: ctx.receiptId ?? null,
      created_by: ctx.actorId ?? null,
    });
    updated = true;
  }
  return { updated, skipped };
}

/**
 * Después de recibir una compra: si la empresa lo tiene activo, actualiza el
 * costo de los productos recibidos. Nunca hace fallar la recepción.
 */
export async function updateCostsAfterReceipt(params: {
  organizationId: string;
  productIds: string[];
  receiptId: string;
  actorId: string | null;
}): Promise<void> {
  try {
    const settings = await getCostSettings(serviceDb(), params.organizationId);
    if (!(settings.autoUpdateCost && params.productIds.length)) {
      return;
    }
    await applyKardexCosts({
      organizationId: params.organizationId,
      productIds: [...new Set(params.productIds)],
      origin: "compra",
      receiptId: params.receiptId,
      actorId: params.actorId,
    });
  } catch (error) {
    console.warn("[costos] no se pudo actualizar el costo:", error);
  }
}
