import type { CustomerSupplierAssignment } from "@/modules/customer-supplier-assignments/types";
import {
  calculateSalePrice,
  type SalePriceAdjustment,
} from "@/modules/price-levels/service/price-calculator";
import type { PriceLevel } from "@/modules/price-levels/types";
import type { PriceListItemBasic } from "@/modules/price-lists/service/price-lists.service";
import type { SalesPriceList } from "@/modules/sales-price-lists/types";
import type { SaleProduct } from "../types";

export type PriceLevelAssignment = {
  level: PriceLevel | null;
  adjustments: SalePriceAdjustment[];
};

export function buildPriceLevelAssignment(
  level: PriceLevel | null,
  adjustment: SalesPriceList | null
): PriceLevelAssignment {
  return {
    level,
    adjustments: adjustment
      ? [{ type: adjustment.type, value: adjustment.value }]
      : [],
  };
}

export function resolveAssignment(
  assignment: CustomerSupplierAssignment,
  priceLevels: PriceLevel[],
  salesPriceLists: SalesPriceList[]
): PriceLevelAssignment {
  const level = assignment.price_level_id
    ? (priceLevels.find((pl) => pl.id === assignment.price_level_id) ?? null)
    : null;
  const adjustment = assignment.sales_price_list_id
    ? (salesPriceLists.find((pl) => pl.id === assignment.sales_price_list_id) ??
      null)
    : null;
  return buildPriceLevelAssignment(level, adjustment);
}

export function buildProductPriceMap({
  products,
  supplierAssignmentMap,
  supplierPriceListItems,
  fallback,
  overrideLevel,
}: {
  products: SaleProduct[];
  supplierAssignmentMap: Map<string, PriceLevelAssignment>;
  supplierPriceListItems: Map<string, Map<string, PriceListItemBasic>>;
  fallback: PriceLevelAssignment;
  overrideLevel?: PriceLevel | null;
}): Map<string, number> {
  const priceMap = new Map<string, number>();
  for (const product of products) {
    let costPrice = product.costPrice ?? null;
    if (product.supplierId != null) {
      const item = supplierPriceListItems
        .get(product.supplierId)
        ?.get(product.id);
      if (item) {
        costPrice = item.costPrice;
      }
    }

    let assignment: PriceLevelAssignment;
    if (overrideLevel) {
      assignment = {
        level: overrideLevel,
        adjustments: fallback.adjustments,
      };
    } else if (
      product.supplierId != null &&
      supplierAssignmentMap.has(product.supplierId)
    ) {
      assignment = supplierAssignmentMap.get(
        product.supplierId
      ) as PriceLevelAssignment;
    } else {
      assignment = fallback;
    }

    const { price } = calculateSalePrice({
      basePrice: product.price,
      costPrice,
      level: assignment.level,
      adjustments: assignment.adjustments,
    });
    priceMap.set(product.id, price);
  }
  return priceMap;
}
