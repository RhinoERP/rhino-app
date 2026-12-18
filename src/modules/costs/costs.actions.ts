"use server";

import { z } from "zod";
import {
  type CostAlert,
  type CostSettings,
  costAlerts,
  costSales,
  type GroupTotal,
  groupValuation,
  type MarginRow,
  marginBy,
  marginTotals,
  type ValuationRow,
} from "./costs";
import {
  applyKardexCosts,
  buildCostBook,
  CostsError,
  type CostUpdateResult,
  getCostSettings,
  loadSaleLines,
  resolveCostsAccess,
  serviceDb,
} from "./costs.service";
import {
  balanceAt,
  type CostMethod,
  costLookup,
  type KardexRow,
} from "./kardex";

type Fail = { success: false; error: string };

function fail(error: unknown, fallback: string): Fail {
  if (error instanceof CostsError) {
    return { success: false, error: error.message };
  }
  console.error("[costos]", error);
  return { success: false, error: fallback };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SPACES = /\s+/;
const day = z.string().regex(DAY);
const method = z.enum(["PPP", "PEPS"]).optional();

async function warehouseNames(organizationId: string) {
  const { data } = await serviceDb()
    .from("warehouses")
    .select("id, name")
    .eq("organization_id", organizationId);
  return new Map((data ?? []).map((w) => [String(w.id), String(w.name)]));
}

// ─── Kardex de un producto ─────────────────────────────────────────────────

export type ProductOption = { id: string; name: string; sku: string | null };

export async function searchCostProductsAction(
  orgSlug: string,
  query: string
): Promise<{ success: true; products: ProductOption[] } | Fail> {
  try {
    const access = await resolveCostsAccess(orgSlug);
    const q = query.trim().replaceAll(",", " ").replaceAll("%", "");
    let req = serviceDb()
      .from("products")
      .select("id, name, sku")
      .eq("organization_id", access.organizationId)
      .eq("is_active", true)
      .order("name")
      .limit(30);
    const words = q.split(SPACES).filter(Boolean).slice(0, 5);
    if (words.length === 1) {
      req = req.or(`name.ilike.%${words[0]}%,sku.ilike.%${words[0]}%`);
    }
    // Varias palabras: todas tienen que estar en el nombre.
    for (const word of words.length > 1 ? words : []) {
      req = req.ilike("name", `%${word}%`);
    }
    const { data, error } = await req;
    if (error) {
      throw new CostsError(error.message);
    }
    return {
      success: true,
      products: (data ?? []).map((p) => ({
        id: String(p.id),
        name: String(p.name),
        sku: p.sku ? String(p.sku) : null,
      })),
    };
  } catch (error) {
    return fail(error, "No se pudieron buscar los productos.");
  }
}

export type KardexView = {
  product: {
    id: string;
    name: string;
    sku: string | null;
    unit: string;
    category: string;
    supplier: string;
    listCost: number | null;
    listCurrency: string | null;
  };
  method: CostMethod;
  rows: (KardexRow & { warehouse: string | null })[];
  /** Saldo al empezar el período. */
  start: { qty: number; value: number };
  totals: { qtyIn: number; qtyOut: number; valueIn: number; valueOut: number };
  end: { qty: number; value: number; unitCost: number };
  estimatedRows: number;
};

export async function getKardexAction(
  orgSlug: string,
  input: { productId: string; from: string; to: string; method?: CostMethod }
): Promise<{ success: true; kardex: KardexView } | Fail> {
  try {
    const parsed = z
      .object({ productId: z.string().uuid(), from: day, to: day, method })
      .parse(input);
    const access = await resolveCostsAccess(orgSlug);
    const [book, names] = await Promise.all([
      buildCostBook(serviceDb(), access.organizationId, {
        productIds: [parsed.productId],
        method: parsed.method,
      }),
      warehouseNames(access.organizationId),
    ]);
    const info = book.products.get(parsed.productId);
    if (!info) {
      throw new CostsError("No encontramos el producto.");
    }
    const state = book.states.find((s) => s.productId === parsed.productId);
    const all = state?.kardex.rows ?? [];
    const inRange = all.filter((r) => {
      const d = r.date.slice(0, 10);
      return d >= parsed.from && d <= parsed.to;
    });
    const before = all.filter((r) => r.date.slice(0, 10) < parsed.from).at(-1);
    const startQty = before?.balanceQty ?? 0;
    const startValue = before?.balanceValue ?? 0;
    const last = inRange.at(-1) ?? before;
    const totals = inRange.reduce(
      (t, r) => ({
        qtyIn: t.qtyIn + r.qtyIn,
        qtyOut: t.qtyOut + r.qtyOut,
        valueIn: t.valueIn + r.valueIn,
        valueOut: t.valueOut + r.valueOut,
      }),
      { qtyIn: 0, qtyOut: 0, valueIn: 0, valueOut: 0 }
    );
    return {
      success: true,
      kardex: {
        product: {
          id: info.id,
          name: info.name,
          sku: info.sku,
          unit: info.unit,
          category: info.category,
          supplier: info.supplier,
          listCost: info.listCost,
          listCurrency: info.listCurrency,
        },
        method: book.settings.method,
        rows: inRange.map((r) => ({
          ...r,
          warehouse: r.warehouseId ? (names.get(r.warehouseId) ?? null) : null,
        })),
        start: { qty: startQty, value: startValue },
        totals,
        end: {
          qty: last?.balanceQty ?? 0,
          value: last?.balanceValue ?? 0,
          unitCost: last?.avgCost ?? 0,
        },
        estimatedRows: inRange.filter((r) => r.estimated).length,
      },
    };
  } catch (error) {
    return fail(error, "No se pudo armar el Kardex.");
  }
}

// ─── Valorización, costo de lo vendido y alertas ───────────────────────────

export type CostsOverview = {
  method: CostMethod;
  asOf: string;
  valuation: {
    rows: ValuationRow[];
    byCategory: GroupTotal[];
    bySupplier: GroupTotal[];
    byWarehouse: GroupTotal[];
    total: { qty: number; value: number; products: number };
  };
  margin: {
    total: Omit<MarginRow, "key">;
    byProduct: MarginRow[];
    byCategory: MarginRow[];
    byCustomer: MarginRow[];
    bySeller: MarginRow[];
    byChannel: MarginRow[];
  };
  alerts: CostAlert[];
  notes: string[];
};

const TOP = 300;

type Book = Awaited<ReturnType<typeof buildCostBook>>;

/** Stock por depósito y producto a una fecha: hoy menos lo que se movió después. */
function quantitiesAt(
  book: Book,
  asOf: string
): Map<string, Map<string, number>> {
  const after = new Map<string, number>();
  for (const m of book.movements) {
    if (m.date.slice(0, 10) > asOf) {
      after.set(m.lotId, (after.get(m.lotId) ?? 0) + m.delta);
    }
  }
  const byWarehouse = new Map<string, Map<string, number>>();
  for (const lot of book.lots) {
    const qty = lot.qty - (after.get(lot.id) ?? 0);
    const byProduct =
      byWarehouse.get(lot.warehouseId) ?? new Map<string, number>();
    byProduct.set(lot.productId, (byProduct.get(lot.productId) ?? 0) + qty);
    byWarehouse.set(lot.warehouseId, byProduct);
  }
  return byWarehouse;
}

function warehouseGroups(
  book: Book,
  qty: Map<string, Map<string, number>>,
  unitCostOf: Map<string, number>,
  names: Map<string, string>
): GroupTotal[] {
  const totals: { key: string; qty: number; value: number }[] = [];
  for (const [warehouseId, byProduct] of qty) {
    let q = 0;
    let value = 0;
    for (const [productId, amount] of byProduct) {
      if (book.products.has(productId)) {
        q += amount;
        value += amount * (unitCostOf.get(productId) ?? 0);
      }
    }
    if (q !== 0) {
      totals.push({ key: names.get(warehouseId) ?? "Depósito", qty: q, value });
    }
  }
  const sum = totals.reduce((s, t) => s + Math.max(t.value, 0), 0);
  return totals
    .map((t) => ({ ...t, share: sum > 0 ? t.value / sum : 0 }))
    .sort((a, b) => b.value - a.value);
}

function valuationAt(
  book: Book,
  options: {
    asOf: string;
    warehouseId: string | null;
    names: Map<string, string>;
  }
): CostsOverview["valuation"] {
  const qty = quantitiesAt(book, options.asOf);
  const unitCostOf = new Map<string, number>();
  const rows: ValuationRow[] = [];
  for (const state of book.states) {
    const info = book.products.get(state.productId);
    const at = balanceAt(state.kardex, options.asOf);
    const unitCost = at.unitCost ?? state.unitCost;
    unitCostOf.set(state.productId, unitCost);
    const q = options.warehouseId
      ? (qty.get(options.warehouseId)?.get(state.productId) ?? 0)
      : at.qty;
    if (!info || Math.abs(q) < 1e-9) {
      continue;
    }
    rows.push({
      productId: state.productId,
      product: info.name,
      sku: info.sku,
      category: info.category,
      supplier: info.supplier,
      unit: info.unit,
      qty: q,
      value: options.warehouseId ? q * unitCost : at.value,
      unitCost,
      listCost: info.listCost,
    });
  }
  rows.sort((a, b) => b.value - a.value);
  return {
    rows: rows.slice(0, 2000),
    byCategory: groupValuation(rows, "category"),
    bySupplier: groupValuation(rows, "supplier"),
    byWarehouse: warehouseGroups(book, qty, unitCostOf, options.names),
    total: {
      qty: rows.reduce((s, r) => s + r.qty, 0),
      value: rows.reduce((s, r) => s + r.value, 0),
      products: rows.length,
    },
  };
}

function overviewNotes(book: Book, truncated: boolean): string[] {
  const notes: string[] = [];
  if (book.truncated || truncated) {
    notes.push(
      "Hay más datos de los que se pueden leer de una vez: los totales pueden quedar cortos."
    );
  }
  const opening = book.states.filter((s) =>
    s.kardex.rows.some((r) => r.kind === "stock_inicial")
  ).length;
  if (opening) {
    notes.push(
      `${opening} productos arrancan con un saldo inicial (stock que entró sin movimiento registrado), valuado con la lista del proveedor vigente en esa fecha (o la primera compra).`
    );
  }
  return notes;
}

export async function getCostsOverviewAction(
  orgSlug: string,
  input: {
    from: string;
    to: string;
    asOf: string;
    warehouseId?: string | null;
    method?: CostMethod;
  }
): Promise<{ success: true; overview: CostsOverview } | Fail> {
  try {
    const parsed = z
      .object({
        from: day,
        to: day,
        asOf: day,
        warehouseId: z.string().uuid().nullable().optional(),
        method,
      })
      .parse(input);
    const access = await resolveCostsAccess(orgSlug);
    const db = serviceDb();
    const [book, names, sales] = await Promise.all([
      buildCostBook(db, access.organizationId, { method: parsed.method }),
      warehouseNames(access.organizationId),
      loadSaleLines(access, { from: parsed.from, to: parsed.to }),
    ]);

    const valuation = valuationAt(book, {
      asOf: parsed.asOf,
      warehouseId: parsed.warehouseId ?? null,
      names,
    });
    const lookups = new Map(
      book.states.map((s) => [s.productId, costLookup(s.kardex)])
    );
    const costed = costSales(sales.lines, lookups);
    const notes = overviewNotes(book, sales.truncated);

    return {
      success: true,
      overview: {
        method: book.settings.method,
        asOf: parsed.asOf,
        valuation,
        margin: {
          total: marginTotals(costed),
          byProduct: marginBy(costed, "product").slice(0, TOP),
          byCategory: marginBy(costed, "category").slice(0, TOP),
          byCustomer: marginBy(costed, "customer").slice(0, TOP),
          bySeller: marginBy(costed, "seller").slice(0, TOP),
          byChannel: marginBy(costed, "channel"),
        },
        alerts: costAlerts({
          states: book.states,
          lines: costed,
          settings: book.settings,
          purchasesWithoutRate: book.ordersWithoutRate,
        }),
        notes,
      },
    };
  } catch (error) {
    return fail(error, "No se pudieron calcular los costos.");
  }
}

// ─── Configuración ─────────────────────────────────────────────────────────

export type CostConfig = {
  settings: CostSettings;
  canManage: boolean;
  taxes: { id: string; name: string; rate: number }[];
  purchases: { id: string; label: string }[];
  extras: {
    id: string;
    purchaseId: string;
    purchase: string;
    concept: string;
    amount: number;
    date: string;
  }[];
  updates: {
    product: string;
    previous: number | null;
    next: number;
    origin: string;
    date: string;
  }[];
  warehouses: { id: string; name: string }[];
};

export async function getCostConfigAction(
  orgSlug: string
): Promise<{ success: true; config: CostConfig } | Fail> {
  try {
    const access = await resolveCostsAccess(orgSlug);
    const db = serviceDb();
    const org = access.organizationId;
    const [settings, taxes, purchases, extras, updates, warehouses] =
      await Promise.all([
        getCostSettings(db, org),
        db
          .from("taxes")
          .select("id, name, rate, organization_id, is_active")
          .or(`organization_id.eq.${org},organization_id.is.null`)
          .order("name"),
        db
          .from("purchase_orders")
          .select(
            "id, purchase_number, purchase_date, total_amount, currency, suppliers(name)"
          )
          .eq("organization_id", org)
          .order("purchase_date", { ascending: false })
          .limit(60),
        db
          .from("purchase_extra_costs")
          .select("id, purchase_order_id, concept, amount, created_at")
          .eq("organization_id", org)
          .order("created_at", { ascending: false })
          .limit(100),
        db
          .from("product_cost_updates")
          .select("previous_cost, new_cost, origin, created_at, products(name)")
          .eq("organization_id", org)
          .order("created_at", { ascending: false })
          .limit(30),
        db
          .from("warehouses")
          .select("id, name")
          .eq("organization_id", org)
          .order("name"),
      ]);
    const purchaseLabel = new Map<string, string>();
    for (const p of purchases.data ?? []) {
      const supplier =
        (p.suppliers as { name?: string } | null)?.name ?? "Proveedor";
      const number = p.purchase_number ? `#${p.purchase_number}` : "";
      purchaseLabel.set(
        String(p.id),
        `${number} ${supplier} · ${String(p.purchase_date).slice(0, 10)} · ${p.currency} ${Number(p.total_amount).toLocaleString("es-AR")}`.trim()
      );
    }
    return {
      success: true,
      config: {
        settings,
        canManage: access.canManage,
        taxes: (taxes.data ?? [])
          .filter((t) => t.is_active !== false)
          .map((t) => ({
            id: String(t.id),
            name: String(t.name),
            rate: Number(t.rate) || 0,
          })),
        purchases: [...purchaseLabel.entries()].map(([id, label]) => ({
          id,
          label,
        })),
        extras: (extras.data ?? []).map((e) => ({
          id: String(e.id),
          purchaseId: String(e.purchase_order_id),
          purchase: purchaseLabel.get(String(e.purchase_order_id)) ?? "Compra",
          concept: String(e.concept),
          amount: Number(e.amount) || 0,
          date: String(e.created_at).slice(0, 10),
        })),
        updates: (updates.data ?? []).map((u) => ({
          product: String(
            (u.products as { name?: string } | null)?.name ?? "Producto"
          ),
          previous: u.previous_cost === null ? null : Number(u.previous_cost),
          next: Number(u.new_cost) || 0,
          origin: String(u.origin),
          date: String(u.created_at),
        })),
        warehouses: (warehouses.data ?? []).map((w) => ({
          id: String(w.id),
          name: String(w.name),
        })),
      },
    };
  } catch (error) {
    return fail(error, "No se pudo leer la configuración de costos.");
  }
}

async function requireManage(orgSlug: string) {
  const access = await resolveCostsAccess(orgSlug);
  if (!access.canManage) {
    throw new CostsError(
      "Solo un administrador o quien gestiona inventario puede cambiar esto."
    );
  }
  return access;
}

export async function saveCostSettingsAction(
  orgSlug: string,
  input: CostSettings
): Promise<{ success: true } | Fail> {
  try {
    const s = z
      .object({
        method: z.enum(["PPP", "PEPS"]),
        includeExtraCosts: z.boolean(),
        nonRecoverableTaxIds: z.array(z.string().uuid()).max(50),
        autoUpdateCost: z.boolean(),
        costJumpPct: z.number().min(1).max(500),
      })
      .parse(input);
    const access = await requireManage(orgSlug);
    const { error } = await serviceDb()
      .from("cost_settings")
      .upsert({
        organization_id: access.organizationId,
        method: s.method,
        include_extra_costs: s.includeExtraCosts,
        non_recoverable_tax_ids: s.nonRecoverableTaxIds,
        auto_update_cost: s.autoUpdateCost,
        cost_jump_pct: s.costJumpPct,
        updated_at: new Date().toISOString(),
        updated_by: access.userId || null,
      });
    if (error) {
      throw new CostsError(`No se pudo guardar: ${error.message}`);
    }
    return { success: true };
  } catch (error) {
    return fail(error, "No se pudo guardar la configuración.");
  }
}

export async function addPurchaseExtraCostAction(
  orgSlug: string,
  input: { purchaseId: string; concept: string; amount: number }
): Promise<{ success: true } | Fail> {
  try {
    const v = z
      .object({
        purchaseId: z.string().uuid(),
        concept: z.string().trim().min(1).max(120),
        amount: z.number().positive().max(1e12),
      })
      .parse(input);
    const access = await requireManage(orgSlug);
    const db = serviceDb();
    const { data: order } = await db
      .from("purchase_orders")
      .select("id")
      .eq("id", v.purchaseId)
      .eq("organization_id", access.organizationId)
      .maybeSingle();
    if (!order) {
      throw new CostsError("No encontramos esa compra.");
    }
    const { error } = await db.from("purchase_extra_costs").insert({
      organization_id: access.organizationId,
      purchase_order_id: v.purchaseId,
      concept: v.concept,
      amount: v.amount,
      created_by: access.userId || null,
    });
    if (error) {
      throw new CostsError(`No se pudo guardar el gasto: ${error.message}`);
    }
    return { success: true };
  } catch (error) {
    return fail(error, "No se pudo guardar el gasto.");
  }
}

export async function deletePurchaseExtraCostAction(
  orgSlug: string,
  id: string
): Promise<{ success: true } | Fail> {
  try {
    const access = await requireManage(orgSlug);
    const { error } = await serviceDb()
      .from("purchase_extra_costs")
      .delete()
      .eq("id", z.string().uuid().parse(id))
      .eq("organization_id", access.organizationId);
    if (error) {
      throw new CostsError(error.message);
    }
    return { success: true };
  } catch (error) {
    return fail(error, "No se pudo borrar el gasto.");
  }
}

/** "Actualizar costos ahora": pasa el costo del Kardex a todos los productos. */
export async function applyCostsNowAction(
  orgSlug: string
): Promise<{ success: true; result: CostUpdateResult } | Fail> {
  try {
    const access = await requireManage(orgSlug);
    const result = await applyKardexCosts({
      organizationId: access.organizationId,
      origin: "manual",
      actorId: access.userId || null,
    });
    return {
      success: true,
      result: { ...result, skipped: result.skipped.slice(0, 50) },
    };
  } catch (error) {
    return fail(error, "No se pudieron actualizar los costos.");
  }
}
