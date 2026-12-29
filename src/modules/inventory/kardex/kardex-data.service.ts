import "server-only";

import { createAdminClient } from "@/lib/supabase/admin-client";
import { createClient } from "@/lib/supabase/server";
import { getAvailableWarehouses } from "@/modules/inventory/service/warehouse-stock.service";
import { getOrgSettings } from "@/modules/organizations/service/org-settings.service";
import { getOrganizationLayoutData } from "@/modules/organizations/service/organizations.service";
import type { Database } from "@/types/supabase";
import { replayHistoricalOpenings } from "./kardex-history";
import { canReadKardex } from "./kardex-permissions";
import { manualAdjustmentDb } from "./manual-adjustment-db";

type Table = Database["public"]["Tables"];
export type Lot = Table["product_lots"]["Row"];
export type Opening = Table["kardex_openings"]["Row"];
export type Capture = Table["kardex_movement_costs"]["Row"] & {
  purchase_receipt_item_id?: string | null;
};
export type Movement = Table["stock_movements"]["Row"];

export function loadManualAdjustmentCosts(
  context: KardexContext,
  movementIds: string[]
) {
  return batches(movementIds, "costos informados de ajustes", (chunk) =>
    manualAdjustmentDb(context.db)
      .from("kardex_manual_adjustment_costs")
      .select("movement_id,revision_id,unit_cost_ars,reason")
      .eq("organization_id", context.orgId)
      .in("movement_id", chunk)
  );
}

export type KardexContext = Awaited<ReturnType<typeof requireKardexAccess>>;
const PAGE = 800;
const MAX = 80_000;
const CHUNK = 100;

export async function requireKardexAccess(orgSlug: string) {
  const layout = await getOrganizationLayoutData(orgSlug);
  if (!(layout && canReadKardex(layout.permissions))) {
    throw new Error("No tenés permiso para ver costos de inventario");
  }
  const settings = await getOrgSettings(orgSlug);
  const warehouses = await getAvailableWarehouses(orgSlug, undefined, {
    includeInactive: true,
  });
  return {
    orgSlug,
    orgId: layout.currentOrganization.id,
    permissions: layout.permissions,
    settings,
    warehouses,
    db: createAdminClient(),
  };
}

export function requireEnabled(context: KardexContext) {
  if (!context.settings.kardex_enabled) {
    throw new Error("Kardex no está habilitado para esta organización");
  }
}

export async function findVisibleProduct(
  context: KardexContext,
  productId: string
) {
  const userDb = await createClient();
  const { data, error } = await userDb
    .from("products")
    .select(
      "id,name,sku,unit_of_measure,units_per_box,categories!products_category_id_fkey(name),suppliers!products_supplier_id_fkey(name)"
    )
    .eq("organization_id", context.orgId)
    .eq("id", productId)
    .maybeSingle();
  if (error || !data) {
    throw new Error("Producto no encontrado o no visible");
  }
  return data;
}

export async function searchVisibleProducts(
  context: KardexContext,
  term: string
) {
  const userDb = await createClient();
  const q = term.trim().slice(0, 80).replaceAll("%", "").replaceAll(",", "");
  let request = userDb
    .from("products")
    .select("id,name,sku")
    .eq("organization_id", context.orgId)
    .eq("is_active", true)
    .order("name")
    .limit(25);
  if (q) {
    request = request.or(`name.ilike.%${q}%,sku.ilike.%${q}%`);
  }
  const { data, error } = await request;
  if (error) {
    throw new Error(`No se pudieron buscar productos: ${error.message}`);
  }
  return data ?? [];
}

export async function pages<T>(
  label: string,
  query: (
    from: number,
    to: number
  ) => PromiseLike<{
    data: T[] | null;
    error: { message: string } | null;
  }>
): Promise<T[]> {
  const result: T[] = [];
  for (let from = 0; from < MAX; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error || !data) {
      throw new Error(
        `No se pudo consultar ${label}: ${error?.message ?? "respuesta vacía"}`
      );
    }
    result.push(...data);
    if (data.length < PAGE) {
      return result;
    }
  }
  throw new Error(
    `${label} supera el límite de consulta; no se mostrará un saldo parcial`
  );
}

export async function batches<T>(
  ids: string[],
  label: string,
  query: (chunk: string[]) => PromiseLike<{
    data: T[] | null;
    error: { message: string } | null;
  }>
): Promise<T[]> {
  const result: T[] = [];
  for (let index = 0; index < ids.length; index += CHUNK) {
    const { data, error } = await query(ids.slice(index, index + CHUNK));
    if (error || !data) {
      throw new Error(
        `No se pudo consultar ${label}: ${error?.message ?? "respuesta vacía"}`
      );
    }
    result.push(...data);
    if (result.length > MAX) {
      throw new Error(
        `${label} supera el límite; no se mostrará un saldo parcial`
      );
    }
  }
  return result;
}

/** Paginate each chunk: one lot may have more than PostgREST's default page. */
export async function batchesPaged<T>(
  ids: string[],
  label: string,
  query: (
    chunk: string[],
    from: number,
    to: number
  ) => PromiseLike<{
    data: T[] | null;
    error: { message: string } | null;
  }>
): Promise<T[]> {
  const result: T[] = [];
  for (let index = 0; index < ids.length; index += CHUNK) {
    const chunk = ids.slice(index, index + CHUNK);
    const part = await pages(label, (from, to) => query(chunk, from, to));
    result.push(...part);
    if (result.length > MAX) {
      throw new Error(
        `${label} supera el límite; no se mostrará un saldo parcial`
      );
    }
  }
  return result;
}

export async function readLedger(context: KardexContext, productId: string) {
  const warehouses = context.warehouses.map((warehouse) => warehouse.id);
  if (!warehouses.length) {
    throw new Error("Sin depósitos accesibles para consultar Kardex");
  }
  const { data: activation, error } = await context.db
    .from("kardex_activations")
    .select("started_at")
    .eq("organization_id", context.orgId)
    .maybeSingle();
  if (error || !activation) {
    throw new Error("Falta la apertura del Kardex");
  }
  const [lots, openings] = await Promise.all([
    pages("lotes", (from, to) =>
      context.db
        .from("product_lots")
        .select("*")
        .eq("organization_id", context.orgId)
        .eq("product_id", productId)
        .in("warehouse_id", warehouses)
        .order("id")
        .range(from, to)
    ),
    pages("apertura", (from, to) =>
      context.db
        .from("kardex_openings")
        .select("*")
        .eq("organization_id", context.orgId)
        .eq("product_id", productId)
        .in("warehouse_id", warehouses)
        .order("lot_id")
        .range(from, to)
    ),
  ]);
  const lotIds = lots.map((lot) => lot.id);
  const captures = await batchesPaged(
    lotIds,
    "identidades Kardex",
    (ids, from, to) =>
      context.db
        .from("kardex_movement_costs")
        .select("*")
        .eq("organization_id", context.orgId)
        .in("lot_id", ids)
        .order("captured_at")
        .order("movement_id")
        .range(from, to)
  );
  const movements = await batches(
    captures.map((entry) => entry.movement_id),
    "movimientos",
    (ids) =>
      context.db
        .from("stock_movements")
        .select("*")
        .eq("organization_id", context.orgId)
        .in("warehouse_id", warehouses)
        .in("id", ids)
  );
  if (movements.length !== captures.length) {
    throw new Error("Historial incompleto: faltan movimientos de Kardex");
  }
  return {
    lots,
    captures,
    movements,
    ...replayHistoricalOpenings(
      openings,
      movements,
      captures,
      activation.started_at
    ),
  };
}

export async function readReturnOrigins(
  context: KardexContext,
  movements: Movement[]
) {
  const returnIds = [
    ...new Set(
      movements.flatMap((movement) =>
        movement.mercadolibre_return_item_id
          ? [movement.mercadolibre_return_item_id]
          : []
      )
    ),
  ];
  const items = await batches(returnIds, "orígenes de devoluciones", (ids) =>
    context.db
      .from("mercadolibre_return_items")
      .select("id,source_movement_id")
      .eq("organization_id", context.orgId)
      .in("id", ids)
  );
  const originByItem = new Map(
    items.map((item) => [item.id, item.source_movement_id])
  );
  const visibleMovements = new Set(movements.map((movement) => movement.id));
  const origins = new Map<string, string>();
  for (const movement of movements) {
    const origin = originByItem.get(movement.mercadolibre_return_item_id ?? "");
    if (origin && visibleMovements.has(origin)) {
      origins.set(movement.id, origin);
    }
  }
  return origins;
}
