import type { SupabaseClient } from "@supabase/supabase-js";
import { getAssignmentsByCustomer } from "@/modules/customer-supplier-assignments/service/assignments.service";
import { getPricePerIndividualUnit } from "@/modules/inventory/utils/case-units";
import { getOrgSettings } from "@/modules/organizations/service/org-settings.service";
import { getPriceLevelsByOrgSlug } from "@/modules/price-levels/service/price-levels.service";
import { getPriceListItemsBatch } from "@/modules/price-lists/service/price-lists.service";
import type { SaleProduct } from "@/modules/sales/types";
import {
  buildPriceLevelAssignment,
  buildProductPriceMap,
  resolveAssignment,
} from "@/modules/sales/utils/customer-pre-sale-pricing";
import { getSalesPriceListsByOrgSlug } from "@/modules/sales-price-lists/service/sales-price-lists.service";
import type { Database } from "@/types/supabase";

type PriceItem = {
  id?: string | null;
  type?: string | null;
  productId?: string | null;
  unitPrice: number;
  basePrice?: number | null;
};

type StoredPrice = {
  id: string;
  product_id: string | null;
  unit_price: number;
  base_price: number;
};

function matchesPrice(actual: number, expected: number): boolean {
  return Number.isFinite(actual) && Math.abs(actual - expected) <= 0.000_001;
}

function assertAdjustmentPrice(
  item: PriceItem,
  stored: StoredPrice | undefined
): void {
  if (
    !stored ||
    stored.product_id !== null ||
    !matchesPrice(item.unitPrice, stored.unit_price)
  ) {
    throw new Error(
      "No tienes permiso para agregar o cambiar ajustes manuales"
    );
  }
}

function getExpectedPrices(params: {
  product: SaleProduct | undefined;
  listedPrice: number | undefined;
  mode: "creation" | "detail";
  original: StoredPrice | null;
}): { unitPrice: number; basePrice: number } {
  const { product, listedPrice, mode, original } = params;
  const pricePerMeasure = listedPrice ?? 0;
  const detailUnitPrice =
    mode === "detail" &&
    product?.tracksStockUnits &&
    product.averageQuantityPerUnit &&
    product.averageQuantityPerUnit > 0
      ? pricePerMeasure * product.averageQuantityPerUnit
      : pricePerMeasure;
  const referencePrice =
    product?.unitOfMeasure === "CAJA"
      ? getPricePerIndividualUnit(detailUnitPrice, product.unitsPerBox ?? 0)
      : detailUnitPrice;
  const unitPrice = original?.unit_price ?? referencePrice;
  return {
    unitPrice,
    basePrice:
      original?.base_price ??
      (mode === "detail" && product?.unitOfMeasure !== "CAJA"
        ? pricePerMeasure
        : unitPrice),
  };
}

function assertSingleItemPrice(params: {
  item: PriceItem;
  stored: StoredPrice | undefined;
  product: SaleProduct | undefined;
  listedPrice: number | undefined;
  mode: "creation" | "detail";
}): void {
  const { item, stored, product, listedPrice, mode } = params;
  if (item.type === "adjustment" || !item.productId) {
    assertAdjustmentPrice(item, stored);
    return;
  }
  const original = stored?.product_id === item.productId ? stored : null;
  if (!(original || (product && listedPrice !== undefined))) {
    throw new Error("No se pudo verificar el precio del producto");
  }
  const expected = getExpectedPrices({ product, listedPrice, mode, original });
  const submittedBasePrice = item.basePrice ?? item.unitPrice;
  if (
    !(
      matchesPrice(item.unitPrice, expected.unitPrice) &&
      matchesPrice(submittedBasePrice, expected.basePrice)
    )
  ) {
    throw new Error(
      "No tienes permiso para modificar el precio unitario de los productos"
    );
  }
}

export function assertPreSaleItemPrices({
  items,
  products,
  prices,
  storedItems = [],
  mode = "creation",
}: {
  items: PriceItem[];
  products: SaleProduct[];
  prices: Map<string, number>;
  storedItems?: StoredPrice[];
  mode?: "creation" | "detail";
}): void {
  const productById = new Map(products.map((product) => [product.id, product]));
  const storedById = new Map(storedItems.map((item) => [item.id, item]));
  for (const item of items) {
    const stored = item.id ? storedById.get(item.id) : undefined;
    assertSingleItemPrice({
      item,
      stored,
      product: item.productId ? productById.get(item.productId) : undefined,
      listedPrice: item.productId ? prices.get(item.productId) : undefined,
      mode,
    });
  }
}

export async function getPreSaleReferencePrices({
  supabase,
  orgSlug,
  organizationId,
  customerId,
  priceLevelId,
  products,
}: {
  supabase: SupabaseClient<Database>;
  orgSlug: string;
  organizationId: string;
  customerId: string;
  priceLevelId?: string | null;
  products: SaleProduct[];
}): Promise<Map<string, number>> {
  const [
    { data: customer, error: customerError },
    settings,
    priceLevels,
    salesPriceLists,
  ] = await Promise.all([
    supabase
      .from("customers")
      .select("price_level_id, sales_price_list_id")
      .eq("id", customerId)
      .eq("organization_id", organizationId)
      .maybeSingle(),
    getOrgSettings(orgSlug),
    getPriceLevelsByOrgSlug(orgSlug),
    getSalesPriceListsByOrgSlug(orgSlug),
  ]);
  if (customerError || !customer) {
    throw new Error("No se pudieron verificar los precios del cliente");
  }
  const assignments = settings.configurable_price_lists_enabled
    ? await getAssignmentsByCustomer(orgSlug, customerId)
    : [];
  const listIds = [
    ...new Set(
      assignments
        .map((assignment) => assignment.price_list_id)
        .filter((id): id is string => Boolean(id))
    ),
  ];
  const listItems = await getPriceListItemsBatch(orgSlug, listIds);
  const supplierPriceListItems = new Map(
    assignments
      .filter((assignment) => assignment.price_list_id)
      .map((assignment) => [
        assignment.supplier_id,
        new Map(
          (listItems[assignment.price_list_id as string] ?? []).map((item) => [
            item.productId,
            item,
          ])
        ),
      ])
  );
  const supplierAssignmentMap = new Map(
    assignments
      .filter(
        (assignment) =>
          assignment.price_level_id || assignment.sales_price_list_id
      )
      .map((assignment) => [
        assignment.supplier_id,
        resolveAssignment(assignment, priceLevels, salesPriceLists),
      ])
  );
  const fallback = buildPriceLevelAssignment(
    priceLevels.find((level) => level.id === customer.price_level_id) ?? null,
    salesPriceLists.find((list) => list.id === customer.sales_price_list_id) ??
      null
  );
  const overrideLevel = priceLevelId
    ? priceLevels.find((level) => level.id === priceLevelId)
    : null;
  if (priceLevelId && !overrideLevel) {
    throw new Error("Nivel de precios no encontrado");
  }
  return buildProductPriceMap({
    products,
    supplierAssignmentMap,
    supplierPriceListItems,
    fallback,
    overrideLevel,
  });
}
