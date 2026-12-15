import "server-only";

import { createClient } from "@/lib/supabase/server";
import { getOrgSettings } from "@/modules/organizations/service/org-settings.service";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import type { CostLot, SupplierInvoiceOption } from "../types";

export const LOT_COST_PAGE_SIZE = 20;
const LOT_BATCH_SIZE = 200;
const likeMetacharacters = /[*%_\\]/g;
const SUPPLIER_SEARCH_MIN_LENGTH = 2;
const SUPPLIER_SEARCH_PAGE_SIZE = 100;
const lotSelect = `id, product_id, lot_number, quantity_available,
  product:products!product_lots_product_id_fkey!inner(name, sku, unit_of_measure),
  warehouse:warehouses!product_lots_warehouse_org_fk(name),
  balance:lot_purchase_cost_balances(
    cost:lot_purchase_cost_snapshots(
      id, quantity, stock_unit, units_per_box, received_at, receipt_currency,
      receipt_unit_cost, list_reference, volume_discount_percentage,
      goods_discount_percentage, prompt_payment_discount_percentage,
      post_invoice_discounts_include_taxes,
      receipt:purchase_receipt_items(purchase_order_id),
      invoice:lot_purchase_invoice_costs(confirmed_at, supplier_invoice_id, currency, invoice_date, invoice_reference,
        invoice_line_reference, net_amount, vat_amount, internal_tax_amount)
    )
  )`;

type Client = Awaited<ReturnType<typeof createClient>>;

function stockedLots(client: Client, organizationId: string) {
  return client
    .from("product_lots")
    .select(lotSelect)
    .eq("organization_id", organizationId)
    .eq("product.organization_id", organizationId)
    .or("has_variants.is.null,has_variants.eq.false", {
      referencedTable: "product",
    })
    .is("product_variant_id", null)
    .gt("quantity_available", 0);
}

function mapLot({
  balance,
  ...lot
}: Omit<CostLot, "cost"> & {
  balance: { cost: CostLot["cost"] } | null;
}): CostLot {
  return { ...lot, cost: balance?.cost ?? null };
}

export async function getLotCostContext(orgSlug: string) {
  const org = await getOrganizationBySlug(orgSlug);
  if (!(org?.id && (await getOrgSettings(orgSlug)).lot_cost_tracking_enabled)) {
    return null;
  }
  return { organizationId: org.id, client: await createClient() };
}

type Context = NonNullable<Awaited<ReturnType<typeof getLotCostContext>>>;

export async function getCostProducts(
  { client, organizationId }: Context,
  search: string,
  page: number
) {
  const term = search.trim().slice(0, 100);
  const searchPattern = term.replace(likeMetacharacters, "\\$&");
  const quotedPattern = JSON.stringify(`%${searchPattern}%`);
  let supplierIds: string[] = [];
  let supplierSearchTruncated = false;

  if (term.length >= SUPPLIER_SEARCH_MIN_LENGTH) {
    const {
      data: supplierRows,
      count: supplierCount,
      error: supplierError,
    } = await client
      .from("suppliers")
      .select("id", { count: "exact" })
      .eq("organization_id", organizationId)
      .ilike("name", `%${searchPattern}%`)
      .order("name")
      .range(0, SUPPLIER_SEARCH_PAGE_SIZE - 1);
    if (supplierError) {
      throw new Error("No se pudieron buscar proveedores.");
    }
    supplierIds = (supplierRows ?? []).map(({ id }) => id);
    supplierSearchTruncated = (supplierCount ?? 0) > SUPPLIER_SEARCH_PAGE_SIZE;
  }

  const query = client
    .from("products")
    .select(
      "id, name, sku, unit_of_measure, supplier:suppliers!products_supplier_id_fkey(name), stock:product_lots!product_lots_product_id_fkey!inner()",
      { count: "exact" }
    )
    .eq("organization_id", organizationId)
    .or("has_variants.is.null,has_variants.eq.false")
    .eq("stock.organization_id", organizationId)
    .is("stock.product_variant_id", null)
    .gt("stock.quantity_available", 0);
  if (term) {
    // supplier_id is the product's canonical provider; actual invoice origins
    // remain per-lot and are shown in the expanded cost details.
    const clauses = [
      `name.ilike.${quotedPattern}`,
      `sku.ilike.${quotedPattern}`,
      ...(supplierIds.length
        ? [`supplier_id.in.(${supplierIds.join(",")})`]
        : []),
    ];
    query.or(clauses.join(","));
  }
  const start = (page - 1) * LOT_COST_PAGE_SIZE;
  const { data, count, error } = await query
    .order("name")
    .order("id")
    .range(start, start + LOT_COST_PAGE_SIZE - 1);
  if (error) {
    throw new Error("No se pudieron consultar los productos con stock.");
  }
  return { products: data ?? [], count: count ?? 0, supplierSearchTruncated };
}

export async function getCostLots(
  { client, organizationId }: Context,
  productIds: string[]
) {
  const lots: CostLot[] = [];
  if (productIds.length === 0) {
    return lots;
  }
  for (let start = 0; ; start += LOT_BATCH_SIZE) {
    const { data, error } = await stockedLots(client, organizationId)
      .in("product_id", productIds)
      .order("id")
      .range(start, start + LOT_BATCH_SIZE - 1);
    if (error) {
      throw new Error("No se pudieron consultar los costos por lote.");
    }
    lots.push(...data.map(mapLot));
    if (data.length < LOT_BATCH_SIZE) {
      return lots;
    }
  }
}

export async function getCostLot(
  { client, organizationId }: Context,
  lotId: string
) {
  const { data, error } = await stockedLots(client, organizationId)
    .eq("id", lotId)
    .maybeSingle();
  if (error) {
    throw new Error("No se pudo consultar el lote.");
  }
  return data && mapLot(data);
}

export async function getLotPurchase(
  { client, organizationId }: Context,
  purchaseId: string
) {
  const { data, error } = await client
    .from("purchase_orders")
    .select("id, purchase_number, supplier_id, supplier:suppliers(name)")
    .eq("organization_id", organizationId)
    .eq("id", purchaseId)
    .maybeSingle();
  if (error) {
    throw new Error("No se pudo consultar la compra de origen.");
  }
  return data;
}

const invoiceFields =
  "id, invoice_type, invoice_date, point_of_sale, invoice_number, currency";

export async function getLotSupplierInvoices(
  { client, organizationId }: Context,
  purchaseId: string,
  supplierId: string
): Promise<SupplierInvoiceOption[]> {
  const [direct, linked] = await Promise.all([
    client
      .from("supplier_invoices")
      .select(invoiceFields)
      .eq("organization_id", organizationId)
      .eq("purchase_order_id", purchaseId)
      .eq("supplier_id", supplierId)
      .eq("status", "REGISTERED"),
    client
      .from("supplier_invoice_purchase_orders")
      .select(`invoice:supplier_invoices!inner(${invoiceFields})`)
      .eq("organization_id", organizationId)
      .eq("purchase_order_id", purchaseId)
      .eq("invoice.organization_id", organizationId)
      .eq("invoice.supplier_id", supplierId)
      .eq("invoice.status", "REGISTERED"),
  ]);
  if (direct.error || linked.error) {
    throw new Error("No se pudieron consultar las facturas vinculadas.");
  }
  const invoices = new Map(direct.data.map((invoice) => [invoice.id, invoice]));
  for (const { invoice } of linked.data) {
    invoices.set(invoice.id, invoice);
  }
  return [...invoices.values()].sort((a, b) =>
    b.invoice_date.localeCompare(a.invoice_date)
  );
}
