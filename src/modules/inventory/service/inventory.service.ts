import { z } from "zod";
import { truncateMoney } from "@/lib/decimal";
import { createClient } from "@/lib/supabase/server";
import { getOrgSettings } from "@/modules/organizations/service/org-settings.service";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import type { Database } from "@/types/supabase";
import type {
  DirectSaleTemplateProduct,
  PaginatedResult,
  Product,
  ProductDetail,
  ProductLotWithStatus,
  ProductVariantWithStock,
  SortParam,
  StockFilters,
  StockItem,
  StockMetrics,
  StockMovementSource,
  StockMovementType,
  StockMovementWithLot,
  StockPaginatedParams,
} from "../types";
import { calculateSalePriceFromCostAndMargin } from "../utils/price-calculations";
import {
  type ProductCatalog,
  parseProductCatalog,
} from "../utils/product-catalog";
import { parseStockMetrics } from "../utils/stock-metrics-schema";
import { getDefaultWarehouseId } from "./default-warehouse.service";
import {
  applyWarehouseStockMovement,
  resolveInventoryWarehouseId,
  setWarehouseStockBalance,
} from "./stock-maintenance.service";
import { fetchStockBalances, throwStockReadError } from "./stock-scope.service";
import { createVariantsWithInitialBalances } from "./variant-balances.service";
import { assertWarehouseAccess } from "./warehouse-stock.service";

type ProductWithRelations = Database["public"]["Tables"]["products"]["Row"] & {
  categories?: { id: string; name: string } | null;
  suppliers?: { id: string; name: string } | null;
};

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

const stockMovementSourceSchema = z
  .enum([
    "MANUAL",
    "IMPORT",
    "PURCHASE",
    "SALE",
    "POS",
    "ORDER",
    "RETURN",
    "SYSTEM",
  ])
  .catch("SYSTEM");

type PriceListItemWithList = {
  cost_price: number;
  price_lists?: {
    id: string;
    name?: string | null;
    valid_from?: string | null;
    supplier_id?: string | null;
    is_active?: boolean | null;
    created_at?: string | null;
  } | null;
};

type LotUsageMovementRow = Pick<
  Database["public"]["Tables"]["stock_movements"]["Row"],
  "lot_id" | "type" | "quantity" | "unit_quantity" | "reason"
>;

type LotMovementUsage = {
  totalMovementCount: number;
  hasSalesReferences: boolean;
  soldQuantityFromSales: number;
  soldUnitQuantityFromSales: number | null;
};

const SALE_REASON_PREFIX = "venta";
const SALE_RESTOCK_REASON_PREFIX = "reingreso venta";
const SALE_STOCK_MOVEMENT_TYPES = new Set<string>(["OUTBOUND", "POS_SALE"]);
const NO_EXPIRATION_FALLBACK = "2100-12-31";

function sanitizeOptionalText(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function resolveBarcodeValue(sku: string, barcode?: string | null): string {
  return sanitizeOptionalText(barcode) ?? sku.trim();
}

async function ensureBarcodeIsAvailable(params: {
  supabase: SupabaseServerClient;
  organizationId: string;
  barcode: string;
  excludeProductId?: string;
}): Promise<void> {
  const { supabase, organizationId, barcode, excludeProductId } = params;

  let query = supabase
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId)
    .eq("barcode", barcode);

  if (excludeProductId) {
    query = query.neq("id", excludeProductId);
  }

  const { count, error } = await query;

  if (error) {
    throw new Error(`No se pudo validar el código de barras: ${error.message}`);
  }

  if ((count ?? 0) > 0) {
    throw new Error(
      `El código de barras "${barcode}" ya está asignado a otro producto.`
    );
  }
}

function getProductPersistenceErrorMessage(
  errorMessage: string,
  barcode: string
): string {
  if (errorMessage.toLowerCase().includes("barcode")) {
    return `El código de barras "${barcode}" ya está asignado a otro producto.`;
  }

  return errorMessage;
}
function validateProfitMargin(profitMargin: number | undefined) {
  if (profitMargin === undefined) {
    return;
  }

  if (!Number.isFinite(profitMargin) || profitMargin < 0) {
    throw new Error("El margen debe ser mayor o igual a 0");
  }
}

function validateCasePackaging(input: {
  unit_of_measure: Database["public"]["Enums"]["unit_of_measure_type"];
  units_per_box?: number;
  has_variants?: boolean;
}) {
  if (input.unit_of_measure !== "CAJA") {
    return;
  }
  if (
    !Number.isSafeInteger(input.units_per_box) ||
    (input.units_per_box ?? 0) <= 0
  ) {
    throw new Error("Las unidades por caja deben ser un entero mayor que 0");
  }
  if (input.has_variants) {
    throw new Error("Los productos por caja no admiten variantes");
  }
}
export type CreateProductInput = {
  orgSlug: string;
  name: string;
  sku: string;
  barcode?: string;
  description?: string;
  brand?: string;
  accounting_account_code?: string;
  profit_margin?: number;
  min_stock?: number;
  sale_price?: number;
  category_id?: string;
  supplier_id?: string;
  unit_of_measure: Database["public"]["Enums"]["unit_of_measure_type"];
  units_per_box?: number;
  boxes_per_pallet?: number;
  weight_per_unit?: number;
  image_url?: string;
  catalog?: ProductCatalog;
  tracks_stock_units?: boolean;
  has_variants?: boolean;
  talles?: string[];
  colores?: string[];
  tax_ids?: string[];
};

type ProductMeta = {
  unit_of_measure: Database["public"]["Enums"]["unit_of_measure_type"] | null;
  tracks_stock_units: boolean | null;
  units_per_box: number | null;
  has_variants: boolean | null;
};

async function syncProductTaxAssignments(params: {
  supabase: SupabaseServerClient;
  orgId: string;
  productId: string;
  taxIds?: string[];
}): Promise<void> {
  if (!params.taxIds) {
    return;
  }

  const uniqueTaxIds = Array.from(new Set(params.taxIds.filter(Boolean)));
  const { error: deleteError } = await params.supabase
    .from("product_tax_assignments" as never)
    .delete()
    .eq("organization_id", params.orgId)
    .eq("product_id", params.productId);

  if (deleteError) {
    throw new Error(
      `No se pudieron actualizar los impuestos del producto: ${deleteError.message}`
    );
  }

  if (uniqueTaxIds.length === 0) {
    return;
  }

  const { error: insertError } = await params.supabase
    .from("product_tax_assignments" as never)
    .insert(
      uniqueTaxIds.map((taxId) => ({
        organization_id: params.orgId,
        product_id: params.productId,
        tax_id: taxId,
      })) as never
    );

  if (insertError) {
    throw new Error(
      `No se pudieron guardar los impuestos del producto: ${insertError.message}`
    );
  }
}

export async function getProductTaxIds(
  orgSlug: string,
  productId: string
): Promise<string[]> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_tax_assignments" as never)
    .select("tax_id")
    .eq("organization_id", org.id)
    .eq("product_id", productId);

  if (error) {
    throw new Error(
      `No se pudieron obtener los impuestos del producto: ${error.message}`
    );
  }

  return ((data ?? []) as Array<{ tax_id?: string | null }>)
    .map((row) => row.tax_id)
    .filter((taxId): taxId is string => Boolean(taxId));
}

type StockDetailRow = Database["public"]["Views"]["view_stock_detail"]["Row"];
type StockCatalogRow = Omit<StockDetailRow, "total_stock">;
const STOCK_CATALOG_COLUMNS =
  "product_id, sku, product_name, description, brand, profit_margin, min_stock, unit_of_measure, is_active, image_url, organization_id, category_name, supplier_name, sale_price";

const STOCK_QUERY_CHUNK_SIZE = 100;

function chunkIds(ids: string[]): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += STOCK_QUERY_CHUNK_SIZE) {
    chunks.push(ids.slice(i, i + STOCK_QUERY_CHUNK_SIZE));
  }
  return chunks;
}

function buildStockSummaryQuery(
  supabase: SupabaseServerClient,
  orgId: string,
  filters: StockFilters
) {
  let query = supabase
    .from("view_stock_detail")
    .select(STOCK_CATALOG_COLUMNS)
    .eq("organization_id", orgId);

  if (filters.query) {
    query = query.or(
      `sku.ilike.%${filters.query}%,product_name.ilike.%${filters.query}%`
    );
  }

  if (filters.supplier) {
    query = query.eq("supplier_name", filters.supplier);
  }

  if (filters.category) {
    query = query.eq("category_name", filters.category);
  }

  if (filters.status === "active") {
    query = query.eq("is_active", true);
  } else if (filters.status === "inactive") {
    query = query.eq("is_active", false);
  }

  return query.order("product_name");
}

function extractProductIds(data: StockCatalogRow[]): string[] {
  return data
    .map((item) => item.product_id)
    .filter((id): id is string => Boolean(id));
}

async function fetchProductMetaById(
  supabase: SupabaseServerClient,
  orgId: string,
  productIds: string[]
): Promise<Map<string, ProductMeta>> {
  const productMetaById = new Map<string, ProductMeta>();
  if (productIds.length === 0) {
    return productMetaById;
  }

  const results = await Promise.all(
    chunkIds(productIds).map((chunk) =>
      supabase
        .from("products")
        .select(
          "id, unit_of_measure, tracks_stock_units, units_per_box, has_variants"
        )
        .eq("organization_id", orgId)
        .in("id", chunk)
    )
  );
  const products = results.flatMap((result) => result.data ?? []);
  const firstError = results.find((result) => result.error);

  if (firstError?.error) {
    throw new Error(
      `Error fetching product metadata: ${firstError.error.message}`
    );
  }

  for (const product of products ?? []) {
    if (!product.id) {
      continue;
    }
    productMetaById.set(product.id, {
      unit_of_measure: product.unit_of_measure ?? null,
      tracks_stock_units: product.tracks_stock_units ?? null,
      units_per_box: product.units_per_box ?? null,
      has_variants: product.has_variants ?? null,
    });
  }

  return productMetaById;
}

async function buildStockItemsForScope({
  supabase,
  orgId,
  data,
  warehouseId,
}: {
  supabase: SupabaseServerClient;
  orgId: string;
  data: StockCatalogRow[];
  warehouseId?: string;
}): Promise<StockItem[]> {
  const ids = extractProductIds(data);
  const [meta, balances] = await Promise.all([
    fetchProductMetaById(supabase, orgId, ids),
    fetchStockBalances(supabase, orgId, ids, warehouseId),
  ]);
  return buildStockItems(data, meta, balances);
}

function buildStockItems(
  data: StockCatalogRow[],
  productMetaById: Map<string, ProductMeta>,
  balances: Map<string, { quantity: number; units: number }>
): StockItem[] {
  return data
    .filter((item) => item.product_id && item.sku && item.product_name)
    .map((item) => {
      const productId = item.product_id as string;
      const productMeta = productMetaById.get(productId);
      const balance = balances.get(productId);
      const unitOfMeasure = productMeta?.unit_of_measure ?? null;
      const tracksUnits = productMeta?.tracks_stock_units ?? null;
      const hasVariants = productMeta?.has_variants ?? false;
      const totalUnits =
        tracksUnits && (unitOfMeasure === "KG" || unitOfMeasure === "LT")
          ? (balance?.units ?? 0)
          : null;

      return {
        ...item,
        product_id: productId,
        sku: item.sku as string,
        product_name: item.product_name as string,
        total_stock: balance?.quantity ?? 0,
        is_active: item.is_active ?? true,
        unit_of_measure: unitOfMeasure,
        tracks_stock_units: tracksUnits,
        units_per_box: productMeta?.units_per_box ?? null,
        total_unit_stock: totalUnits,
        has_variants: hasVariants,
      };
    });
}
function getProductCreationVariants(
  hasVariants: boolean | undefined,
  talles: string[] | undefined,
  colores: string[] | undefined
) {
  if (!hasVariants) {
    return [];
  }
  if (
    !(Array.isArray(talles) && Array.isArray(colores)) ||
    talles.length === 0 ||
    colores.length === 0
  ) {
    throw new Error(
      "Se requiere al menos un talle y un color si el producto tiene variantes"
    );
  }
  if (
    talles.some((talle) => typeof talle !== "string" || !talle.trim()) ||
    colores.some((color) => typeof color !== "string" || !color.trim())
  ) {
    throw new Error("Los talles y colores no pueden estar vacíos");
  }
  if (talles.length * colores.length > 1000) {
    throw new Error(
      "El producto admite hasta 1000 combinaciones de talle y color"
    );
  }
  return talles.flatMap((talle) =>
    colores.map((color) => ({ talle: talle.trim(), color: color.trim() }))
  );
}

function buildProductCreationPayload(input: CreateProductInput) {
  const canTrackUnits =
    input.unit_of_measure === "KG" || input.unit_of_measure === "LT";
  return {
    name: input.name.trim(),
    sku: input.sku.trim(),
    barcode: resolveBarcodeValue(input.sku, input.barcode),
    description: sanitizeOptionalText(input.description),
    brand: sanitizeOptionalText(input.brand),
    accounting_account_code: sanitizeOptionalText(
      input.accounting_account_code
    ),
    profit_margin: input.profit_margin ?? null,
    min_stock: input.min_stock ?? null,
    ...(typeof input.sale_price === "number"
      ? { sale_price: input.sale_price }
      : {}),
    category_id: input.category_id || null,
    supplier_id: input.supplier_id || null,
    unit_of_measure: input.unit_of_measure,
    units_per_box: input.units_per_box || null,
    boxes_per_pallet: input.boxes_per_pallet || null,
    weight_per_unit: input.weight_per_unit || null,
    image_url: sanitizeOptionalText(input.image_url),
    tracks_stock_units: canTrackUnits && Boolean(input.tracks_stock_units),
    has_variants: input.has_variants ?? false,
  };
}

/** Creates the product and all initial associations in a single DB transaction. */
export async function createProductForOrg(
  input: CreateProductInput
): Promise<Product> {
  const {
    orgSlug,
    name,
    sku,
    profit_margin,
    has_variants,
    talles,
    colores,
    tax_ids,
  } = input;

  if (!name?.trim()) {
    throw new Error("El nombre del producto es requerido");
  }

  if (!sku?.trim()) {
    throw new Error("El SKU es requerido");
  }

  validateProfitMargin(profit_margin);
  validateCasePackaging(input);
  const combinations = getProductCreationVariants(
    has_variants,
    talles,
    colores
  );

  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  if (
    input.unit_of_measure === "CAJA" &&
    !(await getOrgSettings(orgSlug)).case_units_enabled
  ) {
    throw new Error("La unidad Caja no está habilitada para esta organización");
  }

  const supabase = await createClient();
  const baseProductData = buildProductCreationPayload(input);

  const args = {
    p_org_id: org.id,
    p_product: baseProductData,
    p_variants: combinations,
    ...(tax_ids ? { p_tax_ids: [...new Set(tax_ids.filter(Boolean))] } : {}),
  };
  const creation = input.catalog
    ? supabase.rpc("save_inventory_product_catalog", {
        ...args,
        p_details: parseProductCatalog(input.catalog, input.units_per_box),
      })
    : supabase.rpc("create_inventory_product", args);
  const { data: productData, error: productError } = await creation.single();

  if (productError || !productData) {
    throw new Error(
      `No se pudo crear el producto: ${getProductPersistenceErrorMessage(productError?.message ?? "", baseProductData.barcode)}`
    );
  }

  return productData;
}

export type UpdateProductInput = Omit<CreateProductInput, "orgSlug"> & {
  orgSlug: string;
  productId: string;
  is_active?: boolean;
};

/**
 * Updates an existing product within the organization.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: keeps validation and persistence together for clarity
export async function updateProductForOrg(
  input: UpdateProductInput
): Promise<Product> {
  const {
    orgSlug,
    productId,
    name,
    sku,
    barcode,
    description,
    brand,
    accounting_account_code,
    sale_price,
    profit_margin,
    min_stock,
    category_id,
    supplier_id,
    unit_of_measure,
    units_per_box,
    boxes_per_pallet,
    weight_per_unit,
    image_url,
    is_active,
    tracks_stock_units,
    has_variants,
    talles,
    colores,
    tax_ids,
  } = input;

  if (!name?.trim()) {
    throw new Error("El nombre del producto es requerido");
  }

  if (!sku?.trim()) {
    throw new Error("El SKU es requerido");
  }

  validateProfitMargin(profit_margin);
  validateCasePackaging(input);

  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();
  const normalizedSku = sku.trim();
  const normalizedBarcode =
    barcode !== undefined
      ? resolveBarcodeValue(normalizedSku, barcode)
      : undefined;

  if (normalizedBarcode) {
    await ensureBarcodeIsAvailable({
      supabase,
      organizationId: org.id,
      barcode: normalizedBarcode,
      excludeProductId: productId,
    });
  }

  const canTrackUnits = unit_of_measure === "KG" || unit_of_measure === "LT";
  let normalizedTracksUnits: boolean | undefined = false;

  if (canTrackUnits) {
    normalizedTracksUnits =
      typeof tracks_stock_units === "boolean" ? tracks_stock_units : undefined;
  }

  const { data: currentProduct, error: currentProductError } = await supabase
    .from("products")
    .select("has_variants, unit_of_measure")
    .eq("id", productId)
    .eq("organization_id", org.id)
    .single();

  if (currentProductError) {
    throw new Error(
      `Error al consultar el producto: ${currentProductError.message}`
    );
  }

  if (
    unit_of_measure === "CAJA" &&
    currentProduct?.unit_of_measure !== "CAJA" &&
    !(await getOrgSettings(orgSlug)).case_units_enabled
  ) {
    throw new Error("La unidad Caja no está habilitada para esta organización");
  }

  if (
    has_variants !== undefined &&
    currentProduct?.has_variants !== has_variants
  ) {
    // Check if it has sales by checking outbound movements with reason 'venta'
    const { data: productLots } = await supabase
      .from("product_lots")
      .select("id")
      .eq("product_id", productId);

    if (productLots && productLots.length > 0) {
      const lotIds = productLots.map((l) => l.id);
      const { data: sales } = await supabase
        .from("stock_movements")
        .select("id")
        .eq("type", "OUTBOUND")
        .ilike("reason", "venta%")
        .in("lot_id", lotIds)
        .limit(1);

      if (sales && sales.length > 0) {
        throw new Error(
          "No se puede cambiar el manejo de variantes porque el producto ya tiene ventas registradas."
        );
      }
    }
  }

  const changes = {
    name: name.trim(),
    sku: normalizedSku,
    ...(normalizedBarcode !== undefined ? { barcode: normalizedBarcode } : {}),
    description: sanitizeOptionalText(description),
    brand: sanitizeOptionalText(brand),
    accounting_account_code: sanitizeOptionalText(accounting_account_code),
    ...(profit_margin !== undefined
      ? { profit_margin: profit_margin ?? null }
      : {}),
    ...(min_stock !== undefined ? { min_stock: min_stock ?? null } : {}),
    ...(typeof sale_price === "number" ? { sale_price } : {}),
    category_id: category_id || null,
    supplier_id: supplier_id || null,
    unit_of_measure,
    units_per_box: units_per_box || null,
    boxes_per_pallet: boxes_per_pallet || null,
    weight_per_unit: weight_per_unit || null,
    ...(image_url !== undefined
      ? { image_url: sanitizeOptionalText(image_url) }
      : {}),
    ...(typeof is_active === "boolean" ? { is_active } : {}),
    ...(normalizedTracksUnits !== undefined
      ? { tracks_stock_units: normalizedTracksUnits }
      : {}),
    ...(has_variants !== undefined ? { has_variants } : {}),
    updated_at: new Date().toISOString(),
  };
  const { data, error } = input.catalog
    ? await supabase
        .rpc("save_inventory_product_catalog", {
          p_org_id: org.id,
          p_product_id: productId,
          p_product: changes,
          p_details: parseProductCatalog(input.catalog, input.units_per_box),
        })
        .maybeSingle()
    : await supabase
        .from("products")
        .update(changes)
        .eq("id", productId)
        .eq("organization_id", org.id)
        .select("*")
        .maybeSingle();

  if (error) {
    throw new Error(
      `No se pudo actualizar el producto: ${getProductPersistenceErrorMessage(
        error.message,
        normalizedBarcode ?? normalizedSku
      )}`
    );
  }

  if (!data) {
    throw new Error("No se pudo actualizar el producto");
  }

  if (has_variants && talles && colores) {
    if (talles.length === 0 || colores.length === 0) {
      throw new Error(
        "Se requiere al menos un talle y un color si el producto tiene variantes"
      );
    }

    const { data: existingVariants, error: fetchError } = await supabase
      .from("product_variants")
      .select("id, talle, color")
      .eq("organization_id", org.id)
      .eq("product_id", productId);

    if (fetchError) {
      throw new Error(
        `Error al obtener variantes existentes: ${fetchError.message}`
      );
    }

    const existingSet = new Set(
      existingVariants?.map((v) => `${v.talle}-${v.color}`) || []
    );

    const desiredKeys = new Set(
      talles.flatMap((t) => colores.map((c) => `${t}-${c}`))
    );

    // Desactivar las que ya no están
    const variantsToRemove =
      existingVariants?.filter(
        (v) => !desiredKeys.has(`${v.talle}-${v.color}`)
      ) || [];
    for (const v of variantsToRemove) {
      await supabase
        .from("product_variants")
        .update({ is_active: false })
        .eq("id", v.id);
    }

    // Identificar las nuevas
    const missingCombinations: { talle: string; color: string }[] = [];
    for (const talle of talles) {
      for (const color of colores) {
        if (!existingSet.has(`${talle}-${color}`)) {
          missingCombinations.push({ talle, color });
        }
      }
    }

    if (missingCombinations.length > 0) {
      const warehouseId = await getDefaultWarehouseId(supabase, org.id);
      await createVariantsWithInitialBalances({
        supabase,
        orgId: org.id,
        productId,
        warehouseId,
        combinations: missingCombinations,
      });
    }
  }

  await syncProductTaxAssignments({
    supabase,
    orgId: org.id,
    productId: data.id,
    taxIds: tax_ids,
  });

  return data;
}

/**
 * Gets aggregated stock summary for all products in an organization.
 * Uses the view_stock_detail view which includes pre-joined category and supplier names.
 */
export async function getStockSummary(
  orgSlug: string,
  filters: StockFilters = {}
): Promise<StockItem[]> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();

  const query = buildStockSummaryQuery(supabase, org.id, filters);
  const { data, error } = await query;

  if (error) {
    throw new Error(`Error fetching stock data: ${error.message}`);
  }

  if (!data || data.length === 0) {
    return [];
  }

  return buildStockItemsForScope({ supabase, orgId: org.id, data });
}

async function assertOptionalStockWarehouseAccess(
  orgSlug: string,
  warehouseId?: string
) {
  if (warehouseId) {
    await assertWarehouseAccess(orgSlug, warehouseId, { requireActive: false });
  }
}

export async function getStockPaginated(
  orgSlug: string,
  params: StockPaginatedParams
): Promise<PaginatedResult<StockItem>> {
  const page = Math.max(1, params.page);
  const pageSize = Math.min(100, Math.max(1, params.pageSize));
  await assertOptionalStockWarehouseAccess(orgSlug, params.warehouseId);

  const ALLOWED_SORT_COLUMNS: string[] = [
    "product_name",
    "sku",
    "category_name",
    "supplier_name",
    "sale_price",
    "profit_margin",
  ];
  const sort = (params.sort ?? []).filter((s) =>
    ALLOWED_SORT_COLUMNS.includes(s.id)
  );

  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    return {
      data: [],
      totalCount: 0,
      page,
      pageSize,
    };
  }

  const supabase = await createClient();

  let query = supabase
    .from("view_stock_detail")
    .select(STOCK_CATALOG_COLUMNS, { count: "exact" })
    .eq("organization_id", org.id);

  if (params.search) {
    query = query.or(
      `sku.ilike.%${params.search}%,product_name.ilike.%${params.search}%`
    );
  }

  if (params.category) {
    query = query.eq("category_name", params.category);
  }

  const activeStatus = { active: true, inactive: false }[
    params.status as "active" | "inactive"
  ];
  if (activeStatus !== undefined) {
    query = query.eq("is_active", activeStatus);
  }

  if (sort.length > 0) {
    for (const s of sort) {
      query = query.order(s.id, { ascending: !s.desc });
    }
  } else {
    query = query.order("product_name");
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  query = query.range(from, to);

  const { data, error, count } = await query;

  if (error) {
    throw new Error(
      `No se pudo consultar el catálogo de stock: ${error.message}`
    );
  }
  if (!data || data.length === 0) {
    return {
      data: [],
      totalCount: count ?? 0,
      page,
      pageSize,
    };
  }

  return {
    data: await buildStockItemsForScope({
      supabase,
      orgId: org.id,
      data,
      warehouseId: params.warehouseId,
    }),
    totalCount: count ?? 0,
    page,
    pageSize,
  };
}

export async function getAllStockForExport(
  orgSlug: string,
  filters?: {
    search?: string;
    category?: string;
    status?: string;
    warehouseId?: string;
  }
): Promise<StockItem[]> {
  await assertOptionalStockWarehouseAccess(orgSlug, filters?.warehouseId);
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    return [];
  }

  // TODO: add inventory.read permission check

  const supabase = await createClient();

  let query = supabase
    .from("view_stock_detail")
    .select(STOCK_CATALOG_COLUMNS)
    .eq("organization_id", org.id)
    .order("product_name")
    .order("product_id");

  if (filters?.search) {
    query = query.or(
      `sku.ilike.%${filters.search}%,product_name.ilike.%${filters.search}%`
    );
  }

  if (filters?.category) {
    query = query.eq("category_name", filters.category);
  }

  if (filters?.status === "active") {
    query = query.eq("is_active", true);
  } else if (filters?.status === "inactive") {
    query = query.eq("is_active", false);
  }

  const items: StockItem[] = [];
  for (let offset = 0; ; offset += 1000) {
    const result = await query.range(offset, offset + 999);
    if (result.error) {
      throw new Error(`No se pudo exportar el stock: ${result.error.message}`);
    }
    items.push(
      ...(await buildStockItemsForScope({
        supabase,
        orgId: org.id,
        data: result.data ?? [],
        warehouseId: filters?.warehouseId,
      }))
    );
    if ((result.data?.length ?? 0) < 1000) {
      break;
    }
  }

  return items;
}

export async function getStockMetrics(
  orgSlug: string,
  warehouseId?: string,
  signal?: AbortSignal
): Promise<StockMetrics> {
  const org = await getOrganizationBySlug(orgSlug);
  if (!org) {
    throw new Error("Organización no encontrada");
  }
  const supabase = await createClient();
  let query = supabase.rpc("get_inventory_stock_metrics", {
    p_org_id: org.id,
    ...(warehouseId ? { p_warehouse_id: warehouseId } : {}),
  });
  if (signal) {
    query = query.abortSignal(signal);
  }
  const { data, error } = await query;
  if (error) {
    throwStockReadError(error);
  }
  return parseStockMetrics(data);
}

/**
 * Gets all variants and their stock for a specific product.
 */
export async function getProductVariantsWithStock(
  orgSlug: string,
  productId: string,
  warehouseId?: string
): Promise<ProductVariantWithStock[]> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("product_variants")
    .select("*")
    .eq("organization_id", org.id)
    .eq("product_id", productId)
    .eq("is_active", true)
    .order("talle")
    .order("color");

  if (error) {
    throw new Error(`Error obteniendo variantes: ${error.message}`);
  }

  const balances = await getProductVariantsByProductId(
    orgSlug,
    productId,
    warehouseId
  );
  const stockByVariant = new Map(
    balances.map((variant) => [variant.id, variant.stock])
  );
  return (data ?? []).map((variant) => ({
    ...variant,
    product_lots: {
      quantity_available: stockByVariant.get(variant.id) ?? 0,
    },
  }));
}

/**
 * Gets unique suppliers for filter options.
 */
export async function getSuppliers(
  orgSlug: string
): Promise<Array<{ id: string; name: string }>> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("suppliers")
    .select("id, name")
    .eq("organization_id", org.id)
    .eq("is_active", true)
    .order("name");

  if (error) {
    throw new Error(`Error fetching suppliers: ${error.message}`);
  }

  return data ?? [];
}

/**
 * Gets unique brands for filter options.
 */
export async function getBrands(orgSlug: string): Promise<string[]> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("products")
    .select("brand")
    .eq("organization_id", org.id)
    .not("brand", "is", null)
    .order("brand");

  if (error) {
    throw new Error(`Error fetching brands: ${error.message}`);
  }

  const uniqueBrands = [
    ...new Set(data?.map((p) => p.brand).filter((b): b is string => !!b)),
  ];

  return uniqueBrands;
}

/**
 * Gets categories for filter options.
 */
export async function getCategories(
  orgSlug: string
): Promise<Array<{ id: string; name: string }>> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("categories")
    .select("id, name")
    .eq("organization_id", org.id)
    .order("name");

  if (error) {
    throw new Error(`Error fetching categories: ${error.message}`);
  }

  return data ?? [];
}

const addLotStatus = (
  lot: Database["public"]["Tables"]["product_lots"]["Row"],
  usage?: LotMovementUsage
): ProductLotWithStatus => {
  const today = new Date();
  const todayStart = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );
  const expirationDate = lot.expiration_date
    ? new Date(lot.expiration_date)
    : null;

  const expiresInDays = expirationDate
    ? Math.ceil(
        (expirationDate.getTime() - todayStart.getTime()) /
          (1000 * 60 * 60 * 24)
      )
    : null;

  const isExpired =
    expirationDate !== null && expirationDate.getTime() < todayStart.getTime();

  return {
    ...lot,
    isExpired,
    expiresInDays,
    hasSalesReferences: usage?.hasSalesReferences ?? false,
    soldQuantityFromSales: usage?.soldQuantityFromSales ?? 0,
    soldUnitQuantityFromSales: usage?.soldUnitQuantityFromSales ?? null,
  };
};

const normalizeMovementReason = (reason: string | null): string =>
  reason?.trim().toLocaleLowerCase() ?? "";

const isSaleOutboundMovement = (movement: LotUsageMovementRow): boolean =>
  SALE_STOCK_MOVEMENT_TYPES.has(movement.type) &&
  normalizeMovementReason(movement.reason).startsWith(SALE_REASON_PREFIX);

const isSaleRestockMovement = (movement: LotUsageMovementRow): boolean =>
  movement.type === "INBOUND" &&
  normalizeMovementReason(movement.reason).startsWith(
    SALE_RESTOCK_REASON_PREFIX
  );

const buildEmptyLotMovementUsage = (): LotMovementUsage => ({
  totalMovementCount: 0,
  hasSalesReferences: false,
  soldQuantityFromSales: 0,
  soldUnitQuantityFromSales: null,
});

type LotMovementUsageAccumulator = {
  totalMovementCount: number;
  hasSalesReferences: boolean;
  saleOutboundQuantity: number;
  saleRestockQuantity: number;
  saleOutboundUnits: number;
  saleRestockUnits: number;
};

const createLotMovementUsageAccumulator = (): LotMovementUsageAccumulator => ({
  totalMovementCount: 0,
  hasSalesReferences: false,
  saleOutboundQuantity: 0,
  saleRestockQuantity: 0,
  saleOutboundUnits: 0,
  saleRestockUnits: 0,
});

const applySaleOutboundUsage = (
  accumulator: LotMovementUsageAccumulator,
  movement: LotUsageMovementRow
) => {
  if (!isSaleOutboundMovement(movement)) {
    return;
  }

  accumulator.hasSalesReferences = true;
  accumulator.saleOutboundQuantity += Math.abs(movement.quantity ?? 0);
  accumulator.saleOutboundUnits += Math.abs(movement.unit_quantity ?? 0);
};

const applySaleRestockUsage = (
  accumulator: LotMovementUsageAccumulator,
  movement: LotUsageMovementRow
) => {
  if (!isSaleRestockMovement(movement)) {
    return;
  }

  accumulator.hasSalesReferences = true;
  accumulator.saleRestockQuantity += Math.abs(movement.quantity ?? 0);
  accumulator.saleRestockUnits += Math.abs(movement.unit_quantity ?? 0);
};

const applyMovementToLotUsage = (
  accumulator: LotMovementUsageAccumulator,
  movement: LotUsageMovementRow
) => {
  accumulator.totalMovementCount += 1;
  applySaleOutboundUsage(accumulator, movement);
  applySaleRestockUsage(accumulator, movement);
};

const finalizeLotMovementUsage = (
  accumulator: LotMovementUsageAccumulator
): LotMovementUsage => {
  const soldUnitQuantityFromSales =
    accumulator.saleOutboundUnits > 0 || accumulator.saleRestockUnits > 0
      ? Math.max(
          0,
          accumulator.saleOutboundUnits - accumulator.saleRestockUnits
        )
      : null;

  return {
    totalMovementCount: accumulator.totalMovementCount,
    hasSalesReferences: accumulator.hasSalesReferences,
    soldQuantityFromSales: Math.max(
      0,
      accumulator.saleOutboundQuantity - accumulator.saleRestockQuantity
    ),
    soldUnitQuantityFromSales,
  };
};

function summarizeLotMovementUsage(
  movements: LotUsageMovementRow[]
): Map<string, LotMovementUsage> {
  const usageAccByLotId = new Map<string, LotMovementUsageAccumulator>();

  for (const movement of movements) {
    if (!movement.lot_id) {
      continue;
    }

    const current =
      usageAccByLotId.get(movement.lot_id) ??
      createLotMovementUsageAccumulator();
    applyMovementToLotUsage(current, movement);
    usageAccByLotId.set(movement.lot_id, current);
  }

  const usageByLotId = new Map<string, LotMovementUsage>();

  for (const [lotId, usage] of usageAccByLotId.entries()) {
    usageByLotId.set(lotId, finalizeLotMovementUsage(usage));
  }

  return usageByLotId;
}

async function fetchLotMovementUsageByIds(
  supabase: SupabaseServerClient,
  orgId: string,
  lotIds: string[]
): Promise<Map<string, LotMovementUsage>> {
  if (lotIds.length === 0) {
    return new Map<string, LotMovementUsage>();
  }

  const { data, error } = await supabase
    .from("stock_movements")
    .select("lot_id, type, quantity, unit_quantity, reason")
    .eq("organization_id", orgId)
    .in("lot_id", lotIds);

  if (error) {
    throw new Error(`Error obteniendo uso de lotes: ${error.message}`);
  }

  return summarizeLotMovementUsage((data ?? []) as LotUsageMovementRow[]);
}

async function fetchLotMovementUsage(
  supabase: SupabaseServerClient,
  orgId: string,
  lotId: string
): Promise<LotMovementUsage> {
  const usageByLotId = await fetchLotMovementUsageByIds(supabase, orgId, [
    lotId,
  ]);

  return usageByLotId.get(lotId) ?? buildEmptyLotMovementUsage();
}

async function fetchLotMovements(
  supabase: SupabaseServerClient,
  orgId: string,
  lotId: string
): Promise<LotUsageMovementRow[]> {
  const { data, error } = await supabase
    .from("stock_movements")
    .select("lot_id, type, quantity, unit_quantity, reason")
    .eq("organization_id", orgId)
    .eq("lot_id", lotId);

  if (error) {
    throw new Error(`Error obteniendo movimientos del lote: ${error.message}`);
  }

  return (data ?? []) as LotUsageMovementRow[];
}

const mapCategory = (
  product: ProductWithRelations
): { id: string; name: string } | null =>
  product.categories && typeof product.categories === "object"
    ? {
        id: (product.categories as { id: string; name: string }).id,
        name: (product.categories as { id: string; name: string }).name,
      }
    : null;

const mapSupplier = (
  product: ProductWithRelations
): { id: string; name: string } | null =>
  product.suppliers && typeof product.suppliers === "object"
    ? {
        id: (product.suppliers as { id: string; name: string }).id,
        name: (product.suppliers as { id: string; name: string }).name,
      }
    : null;

type PriceListQueryParams = {
  supabase: SupabaseServerClient;
  orgId: string;
  productId: string;
  supplierId: string | null;
  onlyActive: boolean;
};

const buildPriceListQuery = ({
  supabase,
  orgId,
  productId,
  supplierId,
  onlyActive,
}: PriceListQueryParams) => {
  let query = supabase
    .from("price_list_items")
    .select(
      `
        cost_price,
        price_lists!inner(
          id,
          name,
          valid_from,
          supplier_id,
          is_active,
          created_at
        )
      `
    )
    .eq("product_id", productId)
    .eq("price_lists.organization_id", orgId)
    .order("valid_from", { ascending: false, foreignTable: "price_lists" })
    .order("created_at", { ascending: false, foreignTable: "price_lists" })
    .limit(1);

  if (onlyActive) {
    query = query.eq("price_lists.is_active", true);
  }

  if (supplierId) {
    query = query.eq("price_lists.supplier_id", supplierId);
  }

  return query;
};

const fetchPriceListItem = async (params: PriceListQueryParams) => {
  const { onlyActive } = params;
  const { data, error } =
    await buildPriceListQuery(params).maybeSingle<PriceListItemWithList>();

  if (error) {
    throw new Error(
      `Error fetching price list item${onlyActive ? " (active)" : ""}: ${
        error.message
      }`
    );
  }

  return data;
};

const calculateSalePrice = (
  costPrice: number | null,
  profitMargin: number | null,
  fallbackSalePrice: number | null
): number | null => {
  const calculatedSalePrice = calculateSalePriceFromCostAndMargin(
    costPrice,
    profitMargin
  );
  if (calculatedSalePrice != null) {
    return calculatedSalePrice;
  }

  return fallbackSalePrice ?? null;
};

const resolvePriceInfo = async (
  supabase: SupabaseServerClient,
  orgId: string,
  product: ProductWithRelations,
  productId: string
) => {
  const queryParamsBase = {
    supabase,
    orgId,
    productId,
    supplierId: product.supplier_id ?? null,
  };

  const activePriceItem = await fetchPriceListItem({
    ...queryParamsBase,
    onlyActive: true,
  });

  const priceListItem =
    activePriceItem ??
    (await fetchPriceListItem({
      ...queryParamsBase,
      onlyActive: false,
    }));

  const costPrice = priceListItem?.cost_price ?? null;
  const profitMargin =
    typeof product.profit_margin === "number" ? product.profit_margin : null;

  const salePrice = calculateSalePrice(
    costPrice,
    profitMargin,
    product.sale_price ?? null
  );

  return { costPrice, salePrice };
};

const fetchProductWithRelations = async (
  supabase: SupabaseServerClient,
  orgId: string,
  productId: string
) => {
  const { data, error } = await supabase
    .from("products")
    .select(
      `
        *,
        categories!products_category_id_fkey ( id, name ),
        suppliers!products_supplier_id_fkey ( id, name ),
        unit_presentation:product_presentations!products_organization_id_unit_presentation_id_fkey(id,code,name),
        box_presentation:product_presentations!products_organization_id_box_presentation_id_fkey(id,code,name),
        supplier_codes:product_suppliers(supplier_id,supplier_product_code)
      `
    )
    .eq("organization_id", orgId)
    .eq("id", productId)
    .maybeSingle<ProductWithRelations>();

  if (error) {
    throw new Error(`Error fetching product: ${error.message}`);
  }

  return data;
};

const fetchTotalsForProduct = async (
  supabase: SupabaseServerClient,
  orgId: string,
  productId: string,
  hasVariants?: boolean
) => {
  if (hasVariants) {
    const { data: variants, error: variantsError } = await supabase
      .from("product_lots")
      .select(
        "quantity_available, variant:product_variants!product_lots_variant_fk!inner(is_active)"
      )
      .eq("organization_id", orgId)
      .eq("product_id", productId)
      .eq("variant.is_active", true);

    if (variantsError) {
      throw new Error(`Error fetching variant stock: ${variantsError.message}`);
    }

    const totalQuantity =
      variants?.reduce((acc, v) => {
        const stock = v.quantity_available;
        return acc + stock;
      }, 0) ?? 0;

    return { totalQuantity, totalUnits: null };
  }

  const { data, error } = await supabase
    .from("product_lots")
    .select("quantity_available, unit_quantity_available")
    .eq("organization_id", orgId)
    .eq("product_id", productId);

  if (error) {
    throw new Error(`Error fetching stock: ${error.message}`);
  }

  return (
    data?.reduce<{ totalQuantity: number; totalUnits: number | null }>(
      (acc, lot) => ({
        totalQuantity: acc.totalQuantity + (lot.quantity_available ?? 0),
        totalUnits:
          acc.totalUnits != null || lot.unit_quantity_available != null
            ? (acc.totalUnits ?? 0) + (lot.unit_quantity_available ?? 0)
            : null,
      }),
      { totalQuantity: 0, totalUnits: null }
    ) ?? { totalQuantity: 0, totalUnits: null }
  );
};

/**
 * Gets full product detail including category, supplier and aggregated stock.
 */
export async function getProductDetail(
  orgSlug: string,
  productId: string
): Promise<ProductDetail | null> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();

  const product = await fetchProductWithRelations(supabase, org.id, productId);

  if (!product) {
    return null;
  }

  const { totalQuantity, totalUnits } = await fetchTotalsForProduct(
    supabase,
    org.id,
    productId,
    product.has_variants
  );

  const { costPrice, salePrice } = await resolvePriceInfo(
    supabase,
    org.id,
    product,
    productId
  );

  const category = mapCategory(product);
  const supplier = mapSupplier(product);

  return {
    product,
    category,
    supplier,
    totalStock: totalQuantity,
    totalUnitStock: totalUnits,
    costPrice,
    salePrice,
  };
}

/**
 * Returns all lots for a product, enriched with expiration status.
 */
export async function getProductLots(
  orgSlug: string,
  productId: string
): Promise<ProductLotWithStatus[]> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("product_lots")
    .select("*")
    .eq("organization_id", org.id)
    .eq("product_id", productId)
    .order("expiration_date", { ascending: true });

  if (error) {
    throw new Error(`Error fetching product lots: ${error.message}`);
  }

  const lots = data ?? [];
  const lotIds = lots.map((lot) => lot.id).filter(Boolean);
  const usageByLotId = await fetchLotMovementUsageByIds(
    supabase,
    org.id,
    lotIds
  );

  return lots.map((lot) => addLotStatus(lot, usageByLotId.get(lot.id)));
}

/**
 * Returns all lots for a product filtering by lot ID
 */

export async function getProductLotById(
  orgSlug: string,
  lotId: string
): Promise<ProductLotWithStatus | null> {
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    return null;
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_lots")
    .select("*")
    .eq("id", lotId)
    .eq("organization_id", org.id)
    .single();
  if (error) {
    return null;
  }
  return addLotStatus(data, undefined);
}

/**
 * Gets stock movements for a product (or a single variant lot), ordered by newest first.
 *
 * If `lotId` is provided, only movements for that lot are returned. The lot must
 * belong to the given product, otherwise an empty list is returned.
 */
export async function getStockMovementsForProduct(
  orgSlug: string,
  productId: string,
  limit = 30,
  variantId?: string
): Promise<StockMovementWithLot[]> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();

  const { data: lots, error: lotsError } = await supabase
    .from("product_lots")
    .select("id, product_variant_id")
    .eq("organization_id", org.id)
    .eq("product_id", productId);

  if (lotsError) {
    throw new Error(`Error fetching product lots: ${lotsError.message}`);
  }

  const relevantLots = variantId
    ? (lots ?? []).filter((lot) => lot.product_variant_id === variantId)
    : (lots ?? []);
  if (relevantLots.length === 0) {
    return [];
  }

  const lotIds = relevantLots.map((lot) => lot.id);

  const stockMovementSelect = `
        id,
        lot_id,
        type,
        quantity,
        previous_stock,
        new_stock,
        unit_quantity,
        reason,
        source,
        created_by,
        created_at,
        product_lots:product_lots!stock_movements_lot_id_fkey (
          id,
          lot_number,
          expiration_date,
          product_id,
          product_variants:product_variants!product_lots_variant_fk(talle, color)
        )
      `;
  const movementsQuery = supabase
    .from("stock_movements")
    .select(stockMovementSelect)
    .eq("organization_id", org.id)
    .order("created_at", { ascending: false });

  const { data, error } = await movementsQuery
    .in("lot_id", lotIds)
    .limit(limit);

  if (error) {
    throw new Error(`Error fetching stock movements: ${error.message}`);
  }

  const { data: members } = await supabase.rpc(
    "get_organization_members_with_users",
    { org_slug_param: orgSlug }
  );
  const memberNames = new Map<string, string>();
  for (const member of (members ?? []) as Array<{
    user_id: string | null;
    full_name: string | null;
    email: string | null;
  }>) {
    if (member.user_id) {
      memberNames.set(
        member.user_id,
        member.full_name ?? member.email ?? "Usuario"
      );
    }
  }

  const movementRows = data ?? [];

  return movementRows
    .filter((movement) => movement.product_lots)
    .map((movement) => {
      const variant = movement.product_lots?.product_variants ?? null;

      return {
        id: movement.id,
        lot_id: movement.product_lots?.id ?? movement.lot_id,
        lot_number: movement.product_lots?.lot_number ?? "-",
        lot_expiration_date: movement.product_lots?.expiration_date ?? null,
        talle: variant?.talle ?? null,
        color: variant?.color ?? null,
        type: movement.type,
        quantity: movement.quantity,
        previous_stock: movement.previous_stock,
        new_stock: movement.new_stock,
        unit_quantity: movement.unit_quantity ?? null,
        reason: movement.reason,
        source: stockMovementSourceSchema.parse(movement.source),
        created_by: movement.created_by,
        created_by_name: movement.created_by
          ? (memberNames.get(movement.created_by) ?? "Usuario")
          : null,
        created_at: movement.created_at,
      };
    });
}

export type CreateProductLotInput = {
  orgSlug: string;
  warehouseId?: string;
  productVariantId?: string;
  productId: string;
  lotNumber: string;
  expirationDate: string | null;
  quantity: number;
  unitQuantity?: number;
  createdBy?: string | null;
  source?: StockMovementSource;
};

/**
 * Creates a lot for a product.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: keeps validation and persistence together for clarity
export async function createProductLotForOrg(
  input: CreateProductLotInput
): Promise<ProductLotWithStatus> {
  const {
    orgSlug,
    productId,
    lotNumber,
    expirationDate,
    quantity,
    unitQuantity,
    createdBy,
    source,
  } = input;

  if (!lotNumber?.trim()) {
    throw new Error("El número de lote es requerido");
  }

  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();

  const { data: product, error: productError } = await supabase
    .from("products")
    .select(
      "id, organization_id, unit_of_measure, tracks_stock_units, has_variants"
    )
    .eq("id", productId)
    .eq("organization_id", org.id)
    .maybeSingle();

  if (productError) {
    throw new Error(`Error validando el producto: ${productError.message}`);
  }

  if (!product) {
    throw new Error("Producto no encontrado para esta organización");
  }

  if (product.unit_of_measure === "CAJA" && !Number.isSafeInteger(quantity)) {
    throw new Error(
      "El stock de un producto por caja debe expresarse en unidades enteras"
    );
  }

  let finalExpirationDate = expirationDate;
  if (product.has_variants && !input.productVariantId) {
    throw new Error("Seleccioná una variante para crear su existencia");
  }
  if (input.productVariantId) {
    const { data: variant, error: variantError } = await supabase
      .from("product_variants")
      .select("id")
      .eq("organization_id", org.id)
      .eq("product_id", productId)
      .eq("id", input.productVariantId)
      .single();
    if (variantError || !variant || !product.has_variants) {
      throw new Error("La variante no pertenece al producto seleccionado");
    }
  }
  if (product.has_variants) {
    finalExpirationDate = null;
  } else if (!finalExpirationDate) {
    // Permitir sin vencimiento para productos sin variantes
    finalExpirationDate = null;
  }

  if (finalExpirationDate) {
    const parsed = new Date(finalExpirationDate);
    const year = parsed.getFullYear();
    if (Number.isNaN(parsed.getTime()) || year < 1900 || year > 2100) {
      throw new Error("La fecha de vencimiento no es válida");
    }
  }

  const sanitizedQuantity =
    Number.isFinite(quantity) && quantity > 0 ? quantity : 0;

  const isUnitTracked =
    (product.unit_of_measure === "KG" || product.unit_of_measure === "LT") &&
    Boolean(product.tracks_stock_units);

  let sanitizedUnitQuantity: number | null = null;
  if (isUnitTracked) {
    sanitizedUnitQuantity =
      typeof unitQuantity === "number" &&
      Number.isFinite(unitQuantity) &&
      unitQuantity >= 0
        ? unitQuantity
        : 0;
  }

  const resolvedExpiration = product.has_variants
    ? null
    : (finalExpirationDate ?? NO_EXPIRATION_FALLBACK);
  const warehouseId = await resolveInventoryWarehouseId(
    orgSlug,
    input.warehouseId
  );

  const insertPayload: Database["public"]["Tables"]["product_lots"]["Insert"] =
    {
      organization_id: org.id,
      warehouse_id: warehouseId,
      product_id: productId,
      product_variant_id: input.productVariantId,
      lot_number: lotNumber.trim(),
      expiration_date: resolvedExpiration,
      quantity_available: 0,
    };

  if (isUnitTracked) {
    insertPayload.unit_quantity_available = 0;
  }

  const { data, error } = await supabase
    .from("product_lots")
    .insert(insertPayload)
    .select("*")
    .maybeSingle();

  if (error) {
    throw new Error(`No se pudo crear el lote: ${error.message}`);
  }

  if (!data) {
    throw new Error("No se pudo crear el lote");
  }

  if (sanitizedQuantity > 0 || (sanitizedUnitQuantity ?? 0) > 0) {
    try {
      await createStockMovementForOrg({
        orgSlug,
        warehouseId,
        productId,
        lotId: data.id,
        type: sanitizedQuantity > 0 ? "INBOUND" : "ADJUSTMENT",
        quantity: sanitizedQuantity,
        unitQuantity: isUnitTracked ? sanitizedUnitQuantity : undefined,
        reason: "Stock inicial del lote",
        createdBy,
        source: source ?? "MANUAL",
      });
      data.quantity_available = sanitizedQuantity;
      if (isUnitTracked) {
        data.unit_quantity_available = sanitizedUnitQuantity ?? 0;
      }
    } catch (movementError) {
      await supabase.from("product_lots").delete().eq("id", data.id);
      throw movementError;
    }
  }

  return addLotStatus(data);
}

export type UpdateProductLotInput = {
  orgSlug: string;
  warehouseId?: string;
  productId: string;
  lotId: string;
  lotNumber: string;
  expirationDate: string | null;
  quantity: number;
  unitQuantity?: number;
  createdBy?: string | null;
  source?: StockMovementSource;
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: lot edition includes inventory consistency checks tied to sales usage
export async function updateProductLotForOrg(
  input: UpdateProductLotInput
): Promise<ProductLotWithStatus> {
  const {
    orgSlug,
    productId,
    lotId,
    lotNumber,
    expirationDate,
    quantity,
    unitQuantity,
    createdBy,
    source,
  } = input;

  if (!lotId) {
    throw new Error("El lote es requerido");
  }

  if (!lotNumber?.trim()) {
    throw new Error("El número de lote es requerido");
  }

  if (expirationDate) {
    const parsed = new Date(expirationDate);
    const year = parsed.getFullYear();
    if (Number.isNaN(parsed.getTime()) || year < 1900 || year > 2100) {
      throw new Error("La fecha de vencimiento no es válida");
    }
  }

  if (!Number.isFinite(quantity) || quantity < 0) {
    throw new Error("La cantidad no puede ser negativa");
  }

  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();

  const { data: product, error: productError } = await supabase
    .from("products")
    .select("id, organization_id, unit_of_measure, tracks_stock_units")
    .eq("id", productId)
    .eq("organization_id", org.id)
    .maybeSingle();

  if (productError) {
    throw new Error(`Error validando el producto: ${productError.message}`);
  }

  if (!product) {
    throw new Error("Producto no encontrado para esta organización");
  }
  if (product.unit_of_measure === "CAJA" && !Number.isSafeInteger(quantity)) {
    throw new Error(
      "El stock de un producto por caja debe expresarse en unidades enteras"
    );
  }

  const { data: lot, error: lotError } = await supabase
    .from("product_lots")
    .select(
      "id, product_id, product_variant_id, warehouse_id, organization_id, lot_number, expiration_date, quantity_available, unit_quantity_available"
    )
    .eq("id", lotId)
    .eq("organization_id", org.id)
    .maybeSingle();

  if (lotError) {
    throw new Error(`Error obteniendo el lote: ${lotError.message}`);
  }

  if (!lot) {
    throw new Error("Lote no encontrado");
  }

  if (lot.product_id !== productId) {
    throw new Error("El lote no pertenece al producto seleccionado");
  }
  if (input.warehouseId && input.warehouseId !== lot.warehouse_id) {
    throw new Error("No se puede mover un lote editando su depósito");
  }
  await resolveInventoryWarehouseId(orgSlug, lot.warehouse_id);

  const isUnitTracked =
    (product.unit_of_measure === "KG" || product.unit_of_measure === "LT") &&
    Boolean(product.tracks_stock_units);

  let sanitizedUnitQuantity: number | null = null;
  if (isUnitTracked) {
    if (
      unitQuantity === undefined ||
      !Number.isFinite(unitQuantity) ||
      unitQuantity < 0
    ) {
      throw new Error("Las unidades no pueden ser negativas");
    }
    sanitizedUnitQuantity = unitQuantity;
  }

  const lotUsage = await fetchLotMovementUsage(supabase, org.id, lotId);
  const normalizedQuantity = Math.max(0, quantity);

  const soldQuantityFromSales = lotUsage.soldQuantityFromSales ?? 0;
  const soldUnitQuantityFromSales = lotUsage.soldUnitQuantityFromSales ?? 0;

  if (soldQuantityFromSales > 0) {
    const previousQuantity = lot.quantity_available ?? 0;
    const minAllowedQuantity = Math.max(
      0,
      previousQuantity - soldQuantityFromSales
    );

    if (normalizedQuantity < minAllowedQuantity) {
      throw new Error(
        `No puedes reducir la cantidad por debajo de ${minAllowedQuantity.toLocaleString("es-AR")} porque este lote ya fue usado en ventas. Si necesitas reducir stock, realiza un ajuste en los movimientos de stock.`
      );
    }
  }

  if (isUnitTracked && soldUnitQuantityFromSales > 0) {
    const previousUnitQuantity = lot.unit_quantity_available ?? 0;
    const minAllowedUnitQuantity = Math.max(
      0,
      previousUnitQuantity - soldUnitQuantityFromSales
    );

    if ((sanitizedUnitQuantity ?? 0) < minAllowedUnitQuantity) {
      throw new Error(
        `No puedes reducir las unidades por debajo de ${minAllowedUnitQuantity.toLocaleString("es-AR")} porque este lote ya fue usado en ventas. Si necesitas reducir stock, realiza un ajuste en los movimientos de stock.`
      );
    }
  }

  const resolvedExpiration = lot.product_variant_id
    ? expirationDate
    : (expirationDate ?? NO_EXPIRATION_FALLBACK);

  const updatePayload: Database["public"]["Tables"]["product_lots"]["Update"] =
    {
      lot_number: lotNumber.trim(),
      expiration_date: resolvedExpiration,
      updated_at: new Date().toISOString(),
    };

  const { data: updatedLot, error: updateError } = await supabase
    .from("product_lots")
    .update(updatePayload)
    .eq("id", lotId)
    .eq("organization_id", org.id)
    .select("*")
    .maybeSingle();

  if (updateError) {
    throw new Error(`No se pudo actualizar el lote: ${updateError.message}`);
  }

  if (!updatedLot) {
    throw new Error("No se pudo actualizar el lote");
  }

  const quantityDelta = normalizedQuantity - (lot.quantity_available ?? 0);
  const unitQuantityDelta = isUnitTracked
    ? (sanitizedUnitQuantity ?? 0) - (lot.unit_quantity_available ?? 0)
    : null;

  if (quantityDelta !== 0 || (unitQuantityDelta ?? 0) !== 0) {
    if (!createdBy) {
      throw new Error(
        "Se requiere un usuario para modificar el stock del lote"
      );
    }

    await setWarehouseStockBalance({
      orgSlug,
      warehouseId: lot.warehouse_id,
      productId,
      lotId,
      productVariantId: lot.product_variant_id,
      lotNumber: lotNumber.trim(),
      expirationDate: resolvedExpiration,
      quantity: normalizedQuantity,
      unitQuantity: isUnitTracked ? sanitizedUnitQuantity : undefined,
      reason: "Edición manual del lote",
      source: source === "IMPORT" ? "IMPORT" : "MANUAL",
    });
    updatedLot.quantity_available = normalizedQuantity;
    if (isUnitTracked) {
      updatedLot.unit_quantity_available = sanitizedUnitQuantity ?? 0;
    }
  }

  return addLotStatus(updatedLot, lotUsage);
}

export type DeleteProductLotInput = {
  orgSlug: string;
  productId: string;
  lotId: string;
};

export async function deleteProductLotForOrg(
  input: DeleteProductLotInput
): Promise<void> {
  const { orgSlug, productId, lotId } = input;

  if (!lotId) {
    throw new Error("El lote es requerido");
  }

  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();

  const { data: lot, error: lotError } = await supabase
    .from("product_lots")
    .select("id, product_id, warehouse_id")
    .eq("id", lotId)
    .eq("organization_id", org.id)
    .maybeSingle();

  if (lotError) {
    throw new Error(`Error obteniendo el lote: ${lotError.message}`);
  }

  if (!lot) {
    throw new Error("Lote no encontrado");
  }

  if (lot.product_id !== productId) {
    throw new Error("El lote no pertenece al producto seleccionado");
  }
  await resolveInventoryWarehouseId(orgSlug, lot.warehouse_id);

  const lotMovements = await fetchLotMovements(supabase, org.id, lotId);
  const lotUsage =
    summarizeLotMovementUsage(lotMovements).get(lotId) ??
    buildEmptyLotMovementUsage();

  if (lotUsage.hasSalesReferences) {
    throw new Error(
      "No se puede eliminar el lote porque ya fue usado en ventas."
    );
  }

  const hasNonInboundMovements = lotMovements.some(
    (movement) => movement.type !== "INBOUND"
  );

  if (hasNonInboundMovements) {
    throw new Error(
      "No se puede eliminar el lote porque ya tiene salidas o ajustes de stock registrados."
    );
  }

  if (lotMovements.length > 0) {
    const { error: deleteMovementsError } = await supabase
      .from("stock_movements")
      .delete()
      .eq("organization_id", org.id)
      .eq("lot_id", lotId);

    if (deleteMovementsError) {
      throw new Error(
        `No se pudieron eliminar los movimientos del lote: ${deleteMovementsError.message}`
      );
    }
  }

  const { error: deleteError } = await supabase
    .from("product_lots")
    .delete()
    .eq("id", lotId)
    .eq("organization_id", org.id);

  if (deleteError) {
    if (deleteError.message.toLowerCase().includes("foreign key")) {
      throw new Error(
        "No se puede eliminar el lote porque tiene referencias de stock asociadas."
      );
    }

    throw new Error(`No se pudo eliminar el lote: ${deleteError.message}`);
  }
}

export type CreateStockMovementInput = {
  orgSlug: string;
  warehouseId?: string;
  productId: string;
  lotId: string;
  type: StockMovementType;
  quantity: number;
  reason?: string | null;
  unitQuantity?: number | null;
  createdBy?: string | null;
  source?: StockMovementSource;
};

/**
 * Applies a stock movement to a lot and records it.
 */
export async function createStockMovementForOrg(
  input: CreateStockMovementInput
) {
  if (
    input.type !== "INBOUND" &&
    input.type !== "OUTBOUND" &&
    input.type !== "ADJUSTMENT"
  ) {
    throw new Error("Tipo de movimiento no soportado");
  }
  return await applyWarehouseStockMovement({
    ...input,
    type: input.type,
    source: input.source === "IMPORT" ? "IMPORT" : "MANUAL",
  });
}

/**
 * Gets all products for a specific supplier in an organization.
 * Returns products with name and SKU for export purposes.
 */
export async function getProductsBySupplierId(
  orgSlug: string,
  supplierId: string
): Promise<Pick<Product, "id" | "name" | "sku">[]> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("products")
    .select("id, name, sku")
    .eq("organization_id", org.id)
    .eq("supplier_id", supplierId)
    .eq("is_active", true)
    .order("name");

  if (error) {
    throw new Error(`Error al obtener productos: ${error.message}`);
  }

  return data ?? [];
}

/**
 * Gets active organization products with current cost for the direct sale price template.
 */
export async function getDirectSaleTemplateProductsByOrgSlug(
  orgSlug: string
): Promise<DirectSaleTemplateProduct[]> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("products_with_price")
    .select("id, sku, name, cost_price")
    .eq("organization_id", org.id)
    .eq("is_active", true)
    .order("name");

  if (error) {
    throw new Error(`Error al obtener productos: ${error.message}`);
  }

  return (data ?? [])
    .filter((product) => product.id && product.sku && product.name)
    .map((product) => ({
      id: product.id as string,
      sku: product.sku as string,
      name: product.name as string,
      costPrice: product.cost_price ?? null,
    }));
}

export type ProductVariantRow = {
  id: string;
  talle: string;
  color: string;
  stock: number;
};

export async function getProductVariantsByProductId(
  orgSlug: string,
  productId: string,
  warehouseId?: string
): Promise<ProductVariantRow[]> {
  const supabase = await createClient();

  const { data: org } = await supabase
    .from("organizations")
    .select("id")
    .eq("slug", orgSlug)
    .single();

  if (!org) {
    throw new Error("Organización no encontrada");
  }

  if (warehouseId) {
    await assertWarehouseAccess(orgSlug, warehouseId, { requireActive: false });
  }

  const { data, error } = await supabase
    .from("product_variants")
    .select("id, talle, color")
    .eq("organization_id", org.id)
    .eq("product_id", productId)
    .eq("is_active", true)
    .order("talle")
    .order("color");

  if (error) {
    throw new Error(`Error al obtener variantes: ${error.message}`);
  }
  let lotsQuery = supabase
    .from("product_lots")
    .select("id, product_variant_id, quantity_available")
    .eq("organization_id", org.id)
    .eq("product_id", productId);
  if (warehouseId) {
    lotsQuery = lotsQuery.eq("warehouse_id", warehouseId);
  }
  const lots: {
    product_variant_id: string | null;
    quantity_available: number;
  }[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data: pageLots, error: lotsError } = await lotsQuery
      .order("id")
      .range(offset, offset + 999);
    if (lotsError) {
      throw new Error(
        `Error al obtener saldos de variantes: ${lotsError.message}`
      );
    }
    lots.push(...(pageLots ?? []));
    if ((pageLots?.length ?? 0) < 1000) {
      break;
    }
  }

  return (data ?? []).map((v) => ({
    id: v.id,
    talle: v.talle,
    color: v.color,
    stock: (lots ?? [])
      .filter((lot) => lot.product_variant_id === v.id)
      .reduce((sum, lot) => sum + lot.quantity_available, 0),
  }));
}

/**
 * Syncs the variant combinations (talles x colores) for an existing product.
 * Creates new variants with DEFAULT lots, deactivates removed ones,
 * and reactivates previously deactivated variants whose combination is back.
 */
export async function updateProductVariantsForOrg(
  orgSlug: string,
  productId: string,
  talles: string[],
  colores: string[]
): Promise<void> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();

  const { data: existing, error: fetchError } = await supabase
    .from("product_variants")
    .select("id, talle, color, is_active")
    .eq("organization_id", org.id)
    .eq("product_id", productId);

  if (fetchError) {
    throw new Error(`Error al obtener variantes: ${fetchError.message}`);
  }

  const allVariants = existing ?? [];
  const active = allVariants.filter((v) => v.is_active);
  const inactive = allVariants.filter((v) => !v.is_active);

  const desiredKeys = new Set(
    talles.flatMap((t) => colores.map((c) => `${t}__${c}`))
  );

  const idsToReactivate = inactive
    .filter((v) => desiredKeys.has(`${v.talle}__${v.color}`))
    .map((v) => v.id);

  const idsToDeactivate = active
    .filter((v) => !desiredKeys.has(`${v.talle}__${v.color}`))
    .map((v) => v.id);

  const existingKeys = new Set(
    allVariants.map((v) => `${v.talle}__${v.color}`)
  );

  const newCombinations = talles.flatMap((talle) =>
    colores
      .filter((color) => !existingKeys.has(`${talle}__${color}`))
      .map((color) => ({ talle, color }))
  );

  if (idsToReactivate.length > 0) {
    const { error: reactivateError } = await supabase
      .from("product_variants")
      .update({ is_active: true, updated_at: new Date().toISOString() })
      .in("id", idsToReactivate);

    if (reactivateError) {
      throw new Error(
        `Error al reactivar variantes: ${reactivateError.message}`
      );
    }
  }

  if (idsToDeactivate.length > 0) {
    const { error: deactivateError } = await supabase
      .from("product_variants")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .in("id", idsToDeactivate);

    if (deactivateError) {
      throw new Error(
        `Error al desactivar variantes: ${deactivateError.message}`
      );
    }
  }

  if (newCombinations.length > 0) {
    const warehouseId = await getDefaultWarehouseId(supabase, org.id);
    await createVariantsWithInitialBalances({
      supabase,
      orgId: org.id,
      productId,
      warehouseId,
      combinations: newCombinations,
    });
  }
}

export type DistributorCatalogItem = {
  product_id: string;
  sku: string;
  name: string;
  brand: string | null;
  has_variants: boolean;
  total_stock: number;
  unit_of_measure: Database["public"]["Enums"]["unit_of_measure_type"] | null;
  distributor_price: number | null;
  units_per_box?: number | null;
};

const DISTRIBUTOR_CATALOG_SORT_COLUMNS: Record<string, string> = {
  name: "product_name",
  sku: "sku",
  brand: "brand",
  total_stock: "total_stock",
};

export type DistributorCatalogParams = {
  page: number;
  pageSize: number;
  search?: string;
  sort?: SortParam[];
};

/**
 * Catálogo para usuarios distribuidores: productos activos con su stock y el
 * precio de distribuidor (costo × (1 + margen/100)). Paginado server-side.
 */
function buildDistributorCatalogItem(
  item: {
    product_id: string | null;
    sku: string | null;
    product_name: string | null;
    brand: string | null;
    total_stock: number | null;
    unit_of_measure: Database["public"]["Enums"]["unit_of_measure_type"] | null;
  },
  pricing: {
    costPrice: number | null;
    hasVariants: boolean;
    marginPercent: number;
    unitsPerBox: number | null;
  }
): DistributorCatalogItem | null {
  const { costPrice, hasVariants, marginPercent, unitsPerBox } = pricing;
  if (!item.product_id) {
    return null;
  }

  return {
    product_id: item.product_id,
    sku: item.sku ?? "",
    name: item.product_name ?? "",
    brand: item.brand ?? null,
    has_variants: hasVariants,
    units_per_box: unitsPerBox,
    total_stock: item.total_stock ?? 0,
    unit_of_measure: item.unit_of_measure ?? null,
    distributor_price:
      costPrice != null
        ? truncateMoney(costPrice * (1 + marginPercent / 100))
        : null,
  };
}

async function fetchDistributorCatalogPriceMeta(
  supabase: SupabaseServerClient,
  orgId: string,
  productIds: string[]
): Promise<{
  costByProduct: Map<string, number | null>;
  hasVariantsByProduct: Map<string, boolean>;
  unitsPerBoxByProduct: Map<string, number | null>;
}> {
  if (productIds.length === 0) {
    return {
      costByProduct: new Map<string, number | null>(),
      hasVariantsByProduct: new Map<string, boolean>(),
      unitsPerBoxByProduct: new Map<string, number | null>(),
    };
  }

  const [costsResult, variantsResult] = await Promise.all([
    supabase
      .from("products_with_price")
      .select("id, cost_price")
      .eq("organization_id", orgId)
      .in("id", productIds),
    supabase
      .from("products")
      .select("id, has_variants, units_per_box")
      .eq("organization_id", orgId)
      .in("id", productIds),
  ]);

  if (costsResult.error || variantsResult.error) {
    throw new Error("Error al obtener el catálogo de distribuidores");
  }

  return {
    unitsPerBoxByProduct: new Map(
      (variantsResult.data ?? []).map((row) => [row.id, row.units_per_box])
    ),
    costByProduct: new Map<string, number | null>(
      (costsResult.data ?? []).map((row) => [row.id ?? "", row.cost_price])
    ),
    hasVariantsByProduct: new Map<string, boolean>(
      (variantsResult.data ?? []).map((row) => [
        row.id,
        row.has_variants ?? false,
      ])
    ),
  };
}

export async function getDistributorCatalog(
  orgSlug: string,
  marginPercent: number,
  params: DistributorCatalogParams
): Promise<PaginatedResult<DistributorCatalogItem>> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    return {
      data: [],
      totalCount: 0,
      page: params.page,
      pageSize: params.pageSize,
    };
  }

  const supabase = await createClient();

  let query = supabase
    .from("view_stock_detail")
    .select(
      "product_id, sku, product_name, brand, total_stock, unit_of_measure",
      { count: "exact" }
    )
    .eq("organization_id", org.id)
    .eq("is_active", true);

  if (params.search?.trim()) {
    const term = params.search.trim();
    query = query.or(`sku.ilike.%${term}%,product_name.ilike.%${term}%`);
  }

  let sorted = false;
  for (const sort of params.sort ?? []) {
    const column = DISTRIBUTOR_CATALOG_SORT_COLUMNS[sort.id];
    if (column) {
      query = query.order(column, { ascending: !sort.desc });
      sorted = true;
    }
  }
  if (!sorted) {
    query = query.order("product_name");
  }

  const from = (params.page - 1) * params.pageSize;
  query = query.range(from, from + params.pageSize - 1);

  const { data, error, count } = await query;

  if (error) {
    throw new Error("Error al obtener el catálogo de distribuidores");
  }

  const rows = data ?? [];

  const productIds = rows
    .map((row) => row.product_id)
    .filter((id): id is string => Boolean(id));

  let costByProduct = new Map<string, number | null>();
  let hasVariantsByProduct = new Map<string, boolean>();
  let unitsPerBoxByProduct = new Map<string, number | null>();
  if (productIds.length > 0) {
    ({ costByProduct, hasVariantsByProduct, unitsPerBoxByProduct } =
      await fetchDistributorCatalogPriceMeta(supabase, org.id, productIds));
  }

  const safeMargin = Number.isFinite(marginPercent) ? marginPercent : 0;

  const items = rows
    .map((row) =>
      buildDistributorCatalogItem(row, {
        costPrice: costByProduct.get(row.product_id ?? "") ?? null,
        hasVariants: hasVariantsByProduct.get(row.product_id ?? "") ?? false,
        marginPercent: safeMargin,
        unitsPerBox: unitsPerBoxByProduct.get(row.product_id ?? "") ?? null,
      })
    )
    .filter((item): item is DistributorCatalogItem => item !== null);

  return {
    data: items,
    totalCount: count ?? 0,
    page: params.page,
    pageSize: params.pageSize,
  };
}
