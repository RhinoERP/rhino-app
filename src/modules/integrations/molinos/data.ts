import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import {
  assertExportWindow,
  exportStart,
} from "@/modules/integrations/export-window";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import type { Database } from "@/types/supabase";
import {
  type MolinosConfig,
  type SigEtlProvider,
  storedSigEtlConfig,
} from "./config";
import {
  fixedFile,
  type MolinosKind,
  molinosFilename,
  weekRange,
} from "./format";
import { salesRows } from "./sales";

export type CustomerRow = Database["public"]["Tables"]["customers"]["Row"] & {
  postal_code?: string | null;
  rubro?: string | null;
};
export type Db = Awaited<ReturnType<typeof createClient>>;
type Row = Record<string, string | number | null | undefined>;
export type ExportContext = {
  provider: SigEtlProvider;
  db: Db;
  orgId: string;
  config: MolinosConfig;
  customers: Map<string, CustomerRow>;
  products: Map<
    string,
    {
      id: string;
      supplier_id: string | null;
      sku: string;
      barcode: string | null;
    }
  >;
  sellers: MolinosConfig["sellers"];
};
export type MolinosFile = {
  name: string;
  content: string;
  rows: number;
  kind: MolinosKind;
  week: string;
};

export async function all<T>(
  query: (
    from: number,
    to: number
  ) => Promise<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await query(offset, offset + 499);
    if (error) {
      throw new Error(`Error al consultar datos: ${error.message}`);
    }
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < 500) {
      return rows;
    }
  }
}

export function productFor(ctx: ExportContext, id: string) {
  const product = ctx.products.get(id);
  if (!product) {
    throw new Error(`Producto inexistente ${id}`);
  }
  const mapped = ctx.config.products[id];
  if (mapped && product.supplier_id !== ctx.config.supplierId) {
    throw new Error(
      `Producto ${product.sku} (${id}) no pertenece al proveedor ${ctx.provider}`
    );
  }
  if (!mapped && product.supplier_id === ctx.config.supplierId) {
    throw new Error(
      `Falta mapear producto ${ctx.provider} ${product.sku} (${id})`
    );
  }
  return mapped;
}

export function sellerFor(ctx: ExportContext, id: string | null | undefined) {
  const seller = id ? ctx.sellers[id] : null;
  if (!seller) {
    throw new Error(
      `Falta mapear vendedor ${ctx.provider} ${id ?? "(sin vendedor)"}`
    );
  }
  return seller;
}

export function customerFor(ctx: ExportContext, id: string | null) {
  if (!id) {
    return ctx.config.consumer.code;
  }
  const customer = ctx.customers.get(id);
  if (!customer?.client_number) {
    throw new Error(`Cliente ${id} sin código ${ctx.provider}`);
  }
  return customer.client_number;
}

export async function loadContext(
  orgSlug: string,
  provider: SigEtlProvider = "MOLINOS"
): Promise<ExportContext> {
  const config = await storedSigEtlConfig(orgSlug, provider);
  const org = await getOrganizationBySlug(orgSlug);
  if (!org) {
    throw new Error("Organización no encontrada");
  }
  const db = await createClient();
  const [customers, products] = await Promise.all([
    all(async (from, to) =>
      db
        .from("customers")
        .select("*")
        .eq("organization_id", org.id)
        .order("id")
        .range(from, to)
    ),
    all(async (from, to) =>
      db
        .from("products")
        .select("id,supplier_id,sku,barcode")
        .eq("organization_id", org.id)
        .order("id")
        .range(from, to)
    ),
  ]);
  return {
    provider,
    db,
    orgId: org.id,
    config,
    customers: new Map(
      (customers as CustomerRow[]).map((row) => [row.id, row])
    ),
    products: new Map(products.map((row) => [row.id, row])),
    sellers: config.sellers,
  };
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: maestro combina ficha comercial, sucursal, geolocalización y datos opcionales.
async function popRows(ctx: ExportContext): Promise<Row[]> {
  const sites = await all(async (from, to) =>
    ctx.db
      .from("customer_sites")
      .select("id,customer_id,latitude,longitude,city,postal_code")
      .eq("organization_id", ctx.orgId)
      .eq("active", true)
      .order("id")
      .range(from, to)
  );
  const siteByCustomer = new Map(sites.map((site) => [site.customer_id, site]));
  const rows: Row[] = [];
  const codes = new Set<string>([ctx.config.consumer.code]);
  for (const customer of ctx.customers.values()) {
    if (!customer.client_number) {
      continue;
    }
    if (codes.has(customer.client_number)) {
      throw new Error(
        `Código de cliente ${ctx.provider} duplicado: ${customer.client_number}`
      );
    }
    codes.add(customer.client_number);
    const cluster = customer.rubro ?? customer.customer_channel;
    const clusterCode = ctx.config.clusters[cluster];
    if (!clusterCode) {
      throw new Error(
        `Falta código de cluster para ${cluster} (cliente ${customer.client_number})`
      );
    }
    const seller = customer.assigned_seller_id
      ? sellerFor(ctx, customer.assigned_seller_id)
      : null;
    const site = siteByCustomer.get(customer.id);
    const activated = customer.created_at?.slice(0, 10);
    rows.push({
      distributor: ctx.config.distributorCode,
      customer: customer.client_number,
      name: customer.fantasy_name || customer.business_name,
      cluster: clusterCode,
      clusterName: cluster,
      cuit: customer.cuit,
      address: customer.address,
      locality: customer.city,
      city: site?.city ?? customer.city,
      province: customer.province,
      postalCode: customer.postal_code ?? site?.postal_code,
      phone: customer.phone,
      sellerName: seller?.name,
      seller: seller?.code,
      status: customer.is_active ? "A" : "I",
      activated:
        activated && activated >= exportStart(ctx.provider)
          ? activated.replaceAll("-", "")
          : "",
      latitude: site?.latitude ?? 0,
      longitude: site?.longitude ?? 0,
      branch: Number(ctx.config.branch),
      visitDays: "",
    });
  }
  rows.push({
    distributor: ctx.config.distributorCode,
    customer: ctx.config.consumer.code,
    name: ctx.config.consumer.name,
    cluster: ctx.config.consumer.cluster,
    clusterName: "CONSUMIDOR FINAL",
    cuit: ctx.config.consumer.cuit,
    address: ctx.config.consumer.address,
    locality: ctx.config.consumer.city,
    city: ctx.config.consumer.city,
    province: ctx.config.consumer.province,
    postalCode: ctx.config.consumer.postalCode,
    status: "A",
    latitude: 0,
    longitude: 0,
    branch: Number(ctx.config.branch),
  });
  return rows;
}

function zonRows(ctx: ExportContext): Row[] {
  return Object.values(ctx.sellers).map((seller) => ({
    distributor: ctx.config.distributorCode,
    seller: seller.code,
    name: seller.name,
    branch: Number(ctx.config.branch),
  }));
}

async function stoRows(ctx: ExportContext, date: string): Promise<Row[]> {
  const cutoff = new Date(`${date}T00:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() + 1);
  cutoff.setUTCHours(3);
  // Para hoy se informa el saldo observado al momento del envío; para días
  // anteriores se revierten los movimientos registrados después de ese día.
  const [lots, movements] = await Promise.all([
    all(async (from, to) =>
      ctx.db
        .from("product_lots")
        .select("id,product_id,quantity_available,warehouse_id")
        .eq("organization_id", ctx.orgId)
        .in("warehouse_id", ctx.config.warehouseIds)
        .order("id")
        .range(from, to)
    ),
    all(async (from, to) =>
      ctx.db
        .from("stock_movements")
        .select("id,lot_id,previous_stock,new_stock")
        .eq("organization_id", ctx.orgId)
        .in("warehouse_id", ctx.config.warehouseIds)
        .gte("created_at", cutoff.toISOString())
        .order("id")
        .range(from, to)
    ),
  ]);
  const lotIds = new Set(lots.map((lot) => lot.id));
  if (movements.some((movement) => !lotIds.has(movement.lot_id))) {
    throw new Error(
      "No se puede reconstruir stock: hay movimientos de lotes eliminados o trasladados"
    );
  }
  const deltas = new Map<string, number>();
  for (const movement of movements) {
    deltas.set(
      movement.lot_id,
      (deltas.get(movement.lot_id) ?? 0) +
        movement.new_stock -
        movement.previous_stock
    );
  }
  const totals = new Map<
    string,
    { product: string; ean: string; quantity: number }
  >();
  for (const lot of lots) {
    const mapped = productFor(ctx, lot.product_id);
    if (!mapped) {
      continue;
    }
    const qty =
      (lot.quantity_available - (deltas.get(lot.id) ?? 0)) *
      mapped.unitsPerItem;
    if (qty < 0) {
      throw new Error(`Stock negativo reconstruido para ${mapped.code}`);
    }
    const previous = totals.get(mapped.code);
    totals.set(mapped.code, {
      product: mapped.code,
      ean: mapped.ean,
      quantity: (previous?.quantity ?? 0) + qty,
    });
  }
  for (const [id, mapped] of Object.entries(ctx.config.products)) {
    productFor(ctx, id);
    if (!totals.has(mapped.code)) {
      totals.set(mapped.code, {
        product: mapped.code,
        ean: mapped.ean,
        quantity: 0,
      });
    }
  }
  return [...totals.values()].map((item) => ({
    distributor: ctx.config.distributorCode,
    product: item.product,
    ean: item.ean,
    quantity: item.quantity,
    date: date.replaceAll("-", ""),
    branch: Number(ctx.config.branch),
  }));
}

async function mncRows(
  ctx: ExportContext,
  monday: string,
  end: string
): Promise<Row[]> {
  // RLS cerrado por defecto: solo el cliente de servicio, luego de autenticar al admin en la ruta.
  const { createAdminClient } = await import("@/lib/supabase/admin-client");
  // La tabla de la nueva migración todavía no figura en los tipos generados de Supabase.
  const admin = createAdminClient() as unknown as SupabaseClient;
  const rows = await all(async (from, to) =>
    admin
      .from(
        ctx.provider === "PERNOD"
          ? "pernod_no_purchase_events"
          : "molinos_no_purchase_events"
      )
      .select("id,customer_id,seller_id,visit_date,reason")
      .eq("organization_id", ctx.orgId)
      .gte("visit_date", monday)
      .lte("visit_date", end)
      .order("id")
      .range(from, to)
  );
  return rows.map((event) => ({
    distributor: ctx.config.distributorCode,
    customer: customerFor(ctx, event.customer_id),
    seller: sellerFor(ctx, event.seller_id).code,
    date: event.visit_date.replaceAll("-", ""),
    branch:
      ctx.provider === "PERNOD" ? ctx.config.branch : Number(ctx.config.branch),
    reason: event.reason,
  }));
}

export async function buildSigEtlExport(
  ctx: ExportContext,
  kind: MolinosKind,
  date: string
): Promise<MolinosFile> {
  const { monday } = weekRange(date);
  // La semana se reemplaza en destino: nunca producir un acumulado parcial.
  assertExportWindow(
    ctx.provider,
    kind === "sal" || kind === "mnc" ? monday : date
  );
  if (date > new Date().toISOString().slice(0, 10)) {
    throw new Error("No se exportan fechas futuras");
  }
  let rows: Row[];
  switch (kind) {
    case "pop":
      rows = await popRows(ctx);
      break;
    case "zon":
      rows = zonRows(ctx);
      break;
    case "sto":
      rows = await stoRows(ctx, date);
      break;
    case "sal":
      rows = await salesRows(ctx, monday, date);
      break;
    case "mnc":
      rows = await mncRows(ctx, monday, date);
      break;
    default:
      throw new Error("Tipo de archivo SIG ETL inválido");
  }
  return {
    name: molinosFilename({
      distributor: ctx.config.distributorCode,
      branch: ctx.config.branch,
      date,
      kind,
    }),
    content: fixedFile(kind, rows, ctx.provider),
    rows: rows.length,
    kind,
    week: weekRange(date).week,
  };
}

export const buildMolinosExport = buildSigEtlExport;
