"use client";

import { TrashIcon } from "@phosphor-icons/react";
import { CaseUnitQuantityFields } from "@/components/products/case-unit-quantity-fields";
import { VariantStockMatrix } from "@/components/products/variant-stock-matrix";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { PurchaseItem } from "@/hooks/use-purchase-form";
import type { VariantMeta } from "@/hooks/use-variant-loader";
import { truncateMoney } from "@/lib/decimal";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { splitCaseUnitQuantity } from "@/modules/inventory/utils/case-units";
import type { ProductWithPrice } from "@/modules/purchases/service/purchases.service";
import type { ItemTaxInput } from "@/modules/taxes/item-tax-calculations";
import {
  buildItemizedTaxPlan,
  type ItemTaxSnapshot,
} from "@/modules/taxes/item-tax-calculations";
import type { Tax } from "@/modules/taxes/types";
import { PurchaseItemTaxPicker } from "../shared/purchase-item-tax-picker";
import { PurchaseLineDiscounts } from "../shared/purchase-line-discounts";

function isWeightOrVolumeUnit(unit: string): boolean {
  return unit === "KG" || unit === "LT" || unit === "MT";
}

function parseInputValue(
  e: React.ChangeEvent<HTMLInputElement>
): number | null {
  const value = Number.parseFloat(e.target.value);
  if (!Number.isNaN(value)) {
    return value;
  }
  if (e.target.value === "") {
    return 0;
  }
  return null;
}

function getUnitOfMeasure(itemUnit: string | null | undefined): string {
  return itemUnit || "UN";
}

function getUnitLabelName(unitOfMeasure: string): string {
  const labels: Record<string, string> = {
    UN: "unidad",
    KG: "kg",
    LT: "lt",
    MT: "m",
    CAJA: "caja",
  };
  return labels[unitOfMeasure] || unitOfMeasure;
}

function getEmptyOrValue(value: number | null | undefined): number | "" {
  if (!value || Number.isNaN(value)) {
    return "";
  }
  return value;
}

function formatMeasureValue(value: number, unitLabel: string): string {
  return `${value.toLocaleString("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${unitLabel}`;
}

function VariantItemCard({
  item,
  discountsEnabled,
  index,
  product,
  variantMeta,
  currency = "ARS",
  onRemoveItem,
  onUpdateUnitCost,
  onVariantStockChange,
  onUpdateDiscount,
}: {
  item: PurchaseItem;
  discountsEnabled: boolean;
  index: number;
  product: ProductWithPrice | undefined;
  variantMeta: VariantMeta | undefined;
  currency?: string;
  onRemoveItem: (index: number) => void;
  onUpdateUnitCost: (index: number, cost: number) => void;
  onVariantStockChange: (
    index: number,
    color: string,
    talle: string,
    value: number
  ) => void;
  onUpdateDiscount: (index: number, percent: number) => void;
}) {
  const hasItemizedDiscounts = discountsEnabled || item.list_unit_cost != null;
  const showDiscount =
    !hasItemizedDiscounts || (item.discount_percent ?? 0) > 0;
  const handleUnitCostChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = Number.parseFloat(e.target.value);
    if (!Number.isNaN(value)) {
      onUpdateUnitCost(index, value);
    } else if (e.target.value === "") {
      onUpdateUnitCost(index, 0);
    }
  };

  const handleDiscountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = Number.parseFloat(e.target.value);
    if (!Number.isNaN(value) && value >= 0) {
      onUpdateDiscount(index, value);
    } else if (e.target.value === "") {
      onUpdateDiscount(index, 0);
    }
  };

  const discountValue =
    Number.isNaN(item.discount_percent) || item.discount_percent === 0
      ? ""
      : item.discount_percent;

  return (
    <div className="space-y-3 px-4 py-3" key={`${item.product_id}-${index}`}>
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium">{item.product_name}</p>
            {product?.brand ? (
              <span className="text-muted-foreground text-xs">
                {product.brand}
              </span>
            ) : null}
          </div>
          <p className="text-muted-foreground text-sm">
            SKU {product?.sku ?? "N/A"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground text-xs">
            Cant: {item.quantity}
          </span>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                aria-label="Eliminar producto"
                className="hover:bg-destructive/10 hover:text-destructive"
                onClick={() => onRemoveItem(index)}
                size="icon"
                type="button"
                variant="ghost"
              >
                <TrashIcon className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>Eliminar producto</p>
            </TooltipContent>
          </Tooltip>
        </div>
      </div>
      {variantMeta ? (
        <div className="overflow-x-auto">
          <VariantStockMatrix
            colores={variantMeta.colores}
            editable
            onChange={(color, talle, value) =>
              onVariantStockChange(index, color, talle, value)
            }
            stocks={item.variant_stocks ?? {}}
            talles={variantMeta.talles}
          />
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">Cargando variantes...</p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-5">
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">Precio</span>
          {item.list_unit_cost != null ? (
            <p className="text-sm">
              {formatCurrency(item.unit_cost, currency)}
            </p>
          ) : (
            <div className="flex items-center gap-1">
              <span className="text-sm">$</span>
              <Input
                className="h-8 w-20"
                min={0}
                onChange={handleUnitCostChange}
                placeholder="0.00"
                step="0.01"
                type="number"
                value={item.unit_cost || ""}
              />
            </div>
          )}
        </div>

        {showDiscount && (
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground text-xs">
              {hasItemizedDiscounts ? "Descuento adicional" : "Descuento %"}
            </span>
            {hasItemizedDiscounts ? (
              <p className="text-sm">{item.discount_percent}%</p>
            ) : (
              <Input
                className="h-8 w-20"
                inputMode="decimal"
                max={100}
                min={0}
                onChange={handleDiscountChange}
                step="0.01"
                type="number"
                value={discountValue}
              />
            )}
          </div>
        )}

        <div className="flex flex-col items-start gap-1">
          <span className="text-muted-foreground text-xs">Subtotal</span>
          <p className="font-medium">
            {formatCurrency(item.subtotal, currency)}
          </p>
        </div>
      </div>
    </div>
  );
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: The row supports legacy, measured and case-based quantity and price controls.
function NonVariantItemRow({
  item,
  discountsEnabled,
  index,
  product,
  currency = "ARS",
  onRemoveItem,
  onUpdateQuantity,
  onUpdateUnitCost,
  onUpdatePricePerKg,
  onUpdateDiscount,
}: {
  item: PurchaseItem;
  discountsEnabled: boolean;
  index: number;
  product: ProductWithPrice | undefined;
  currency?: string;
  onRemoveItem: (index: number) => void;
  onUpdateQuantity: (index: number, quantity: number) => void;
  onUpdateUnitCost: (index: number, cost: number) => void;
  onUpdatePricePerKg: (index: number, price: number) => void;
  onUpdateDiscount: (index: number, percent: number) => void;
}) {
  const hasItemizedDiscounts = discountsEnabled || item.list_unit_cost != null;
  const showDiscount =
    !hasItemizedDiscounts || (item.discount_percent ?? 0) > 0;
  const unitOfMeasure = getUnitOfMeasure(item.unit_of_measure);
  const unitLabel = getUnitLabelName(unitOfMeasure);
  const unitsPerBox = item.units_per_box ?? product?.units_per_box ?? null;
  const isCaseProduct = unitOfMeasure === "CAJA" && Boolean(unitsPerBox);
  const caseQuantity = isCaseProduct
    ? splitCaseUnitQuantity(item.quantity, unitsPerBox ?? 0)
    : null;

  const itemIsWeightOrVolume = isWeightOrVolumeUnit(unitOfMeasure);

  const measureLabelMap: Record<string, string> = {
    KG: "Peso (kg)",
    LT: "Volumen (lt)",
    MT: "Longitud (m)",
  };
  const measureLabel = itemIsWeightOrVolume
    ? (measureLabelMap[unitOfMeasure] ?? "Medida")
    : "Medida";

  let measureValue: number | undefined;
  if (itemIsWeightOrVolume) {
    measureValue =
      unitOfMeasure === "KG" ? item.total_weight_kg : item.unit_quantity;
  }

  const showMeasure =
    itemIsWeightOrVolume && measureValue !== undefined && measureValue > 0;

  const measureDisplay = showMeasure
    ? formatMeasureValue(measureValue ?? 0, unitLabel)
    : unitLabel;

  const handleNumericChange =
    (field: "quantity" | "unitCost" | "pricePerKg" | "discount") =>
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = parseInputValue(e);
      if (value === null) {
        return;
      }
      if (field !== "unitCost" && value < 0) {
        return;
      }
      if (field === "unitCost" && isCaseProduct && unitsPerBox) {
        onUpdateUnitCost(index, value / unitsPerBox);
        return;
      }
      const updateMap = {
        quantity: onUpdateQuantity,
        unitCost: onUpdateUnitCost,
        pricePerKg: onUpdatePricePerKg,
        discount: onUpdateDiscount,
      } as const;
      updateMap[field](index, value);
    };

  const qtyValue = getEmptyOrValue(item.quantity);
  const discountValue = getEmptyOrValue(item.discount_percent);
  let priceControl: React.ReactNode;
  if (item.list_unit_cost != null) {
    let price = item.unit_cost;
    if (isCaseProduct && unitsPerBox) {
      price = truncateMoney(item.unit_cost * unitsPerBox);
    } else if (itemIsWeightOrVolume && item.weight_per_unit) {
      price = item.price_per_kg ?? item.unit_cost;
    }
    priceControl = <p className="text-sm">{formatCurrency(price, currency)}</p>;
  } else if (isCaseProduct && unitsPerBox) {
    priceControl = (
      <div className="flex items-center gap-1">
        <span className="text-sm">$</span>
        <Input
          className="h-8 w-full"
          min={0}
          onChange={handleNumericChange("unitCost")}
          placeholder="0.00"
          step="0.01"
          type="number"
          value={
            item.unit_cost ? truncateMoney(item.unit_cost * unitsPerBox) : ""
          }
        />
      </div>
    );
  } else if (itemIsWeightOrVolume && item.weight_per_unit) {
    priceControl = (
      <div className="flex items-center gap-1">
        <span className="text-sm">$</span>
        <Input
          className="h-8 w-20"
          min={0}
          onChange={handleNumericChange("pricePerKg")}
          placeholder="0.00"
          step="0.01"
          type="number"
          value={item.price_per_kg || ""}
        />
      </div>
    );
  } else {
    priceControl = (
      <div className="flex items-center gap-1">
        <span className="text-sm">$</span>
        <Input
          className="h-8 w-20"
          min={0}
          onChange={handleNumericChange("unitCost")}
          placeholder="0.00"
          step="0.01"
          type="number"
          value={item.unit_cost || ""}
        />
      </div>
    );
  }

  return (
    <div className="px-4 py-3" key={`${item.product_id}-${index}`}>
      <div
        className={cn(
          "grid gap-3",
          isCaseProduct && "grid-cols-2 items-end sm:grid-cols-3",
          isCaseProduct &&
            (showDiscount
              ? "xl:grid-cols-[minmax(160px,1.4fr)_minmax(110px,1fr)_minmax(80px,0.7fr)_minmax(120px,1fr)_auto]"
              : "xl:grid-cols-[minmax(160px,1.4fr)_minmax(110px,1fr)_minmax(120px,1fr)_auto]"),
          !isCaseProduct && "sm:items-center",
          !isCaseProduct &&
            (showDiscount
              ? "sm:grid-cols-[minmax(0,2fr)_80px_100px_100px_80px_120px_auto]"
              : "sm:grid-cols-[minmax(0,2fr)_80px_100px_100px_120px_auto]")
        )}
      >
        <div
          className={cn(
            "min-w-0",
            isCaseProduct &&
              (showDiscount
                ? "col-span-2 sm:col-span-3 xl:col-span-5"
                : "col-span-2 sm:col-span-3 xl:col-span-4")
          )}
        >
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium">{item.product_name}</p>
            {product?.brand ? (
              <span className="text-muted-foreground text-xs">
                {product.brand}
              </span>
            ) : null}
          </div>
          <p className="text-muted-foreground text-sm">
            SKU {product?.sku ?? "N/A"}
            {isCaseProduct ? ` · ${unitsPerBox} unidades por caja` : ""}
          </p>
        </div>

        <div
          className={cn(
            "flex flex-col gap-1",
            isCaseProduct && "col-span-2 sm:col-span-1"
          )}
        >
          {isCaseProduct && caseQuantity ? (
            <CaseUnitQuantityFields
              compact
              onChange={(quantity) => onUpdateQuantity(index, quantity)}
              totalUnits={item.quantity}
              unitsPerBox={unitsPerBox ?? 0}
            />
          ) : (
            <>
              <span className="text-muted-foreground text-xs">Cantidad</span>
              <Input
                className="h-8 w-full"
                inputMode="decimal"
                min={0}
                onChange={handleNumericChange("quantity")}
                placeholder="0"
                step="0.01"
                type="number"
                value={qtyValue}
              />
            </>
          )}
        </div>

        {!isCaseProduct && (
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground text-xs">
              {measureLabel}
            </span>
            <span className="text-sm">{measureDisplay}</span>
          </div>
        )}

        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">
            {isCaseProduct ? "Precio por caja" : "Precio"}
          </span>
          {priceControl}
        </div>

        {showDiscount && (
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground text-xs">
              {hasItemizedDiscounts ? "Descuento adicional" : "Descuento %"}
            </span>
            {hasItemizedDiscounts ? (
              <p className="text-sm">{item.discount_percent}%</p>
            ) : (
              <Input
                className="h-8 w-full"
                inputMode="decimal"
                max={100}
                min={0}
                onChange={handleNumericChange("discount")}
                step="0.01"
                type="number"
                value={discountValue}
              />
            )}
          </div>
        )}

        <div className="flex flex-col items-start gap-1 sm:items-end">
          <span className="text-muted-foreground text-xs">Subtotal</span>
          <p className="font-medium">
            {formatCurrency(item.subtotal, currency)}
          </p>
        </div>

        <div className="flex items-center justify-start sm:justify-end">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                aria-label="Eliminar producto"
                className="hover:bg-destructive/10 hover:text-destructive"
                onClick={() => onRemoveItem(index)}
                size="icon"
                type="button"
                variant="ghost"
              >
                <TrashIcon className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>Eliminar producto</p>
            </TooltipContent>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}

type RenderItemProps = {
  discountsEnabled: boolean;
  netAmount: number;
  item: PurchaseItem;
  index: number;
  products: ProductWithPrice[];
  currency?: string;
  variantMetaMap: Record<string, VariantMeta>;
  productTaxes: Map<string, ItemTaxInput[]>;
  fallbackTaxes: ItemTaxInput[];
  taxes: Tax[];
  calculatedTaxes: ItemTaxSnapshot[];
  onUpdateItem: (index: number, item: PurchaseItem) => void;
  onRemoveItem: (index: number) => void;
  handleUpdateDiscount: (index: number, percent: number) => void;
  handleUpdateUnitCost: (index: number, cost: number) => void;
  handleVariantStockChange: (
    index: number,
    color: string,
    talle: string,
    value: number
  ) => void;
  handleUpdatePricePerKg: (index: number, price: number) => void;
  handleUpdateQuantity: (index: number, quantity: number) => void;
};

function renderPurchaseItem(props: RenderItemProps) {
  const {
    item,
    index,
    products,
    currency = "ARS",
    variantMetaMap,
    productTaxes,
    fallbackTaxes,
    taxes,
    calculatedTaxes,
    discountsEnabled,
    netAmount,
    onUpdateItem,
    onRemoveItem,
    handleUpdateDiscount,
    handleUpdateUnitCost,
    handleVariantStockChange,
    handleUpdatePricePerKg,
    handleUpdateQuantity,
  } = props;

  const product = products.find((p) => p.id === item.product_id);
  const isVariantItem = item.has_variants && product?.has_variants;

  if (isVariantItem) {
    return (
      <div key={`${item.product_id}-${index}`}>
        <VariantItemCard
          currency={currency}
          discountsEnabled={discountsEnabled}
          index={index}
          item={item}
          key={`${item.product_id}-${index}`}
          onRemoveItem={onRemoveItem}
          onUpdateDiscount={handleUpdateDiscount}
          onUpdateUnitCost={handleUpdateUnitCost}
          onVariantStockChange={handleVariantStockChange}
          product={product}
          variantMeta={variantMetaMap[item.product_id]}
        />
        <div className="px-4 pb-3">
          {discountsEnabled && (
            <PurchaseLineDiscounts
              currency={currency}
              editable
              item={item}
              netAmount={netAmount}
              onChange={(details) =>
                onUpdateItem(index, { ...item, ...details })
              }
              taxAmount={calculatedTaxes.reduce(
                (sum, tax) => sum + tax.taxAmount,
                0
              )}
            />
          )}
          <PurchaseItemTaxPicker
            availableTaxes={taxes}
            calculatedTaxes={calculatedTaxes}
            currency={currency}
            editable
            fallbackTaxes={fallbackTaxes}
            onChange={(next) => onUpdateItem(index, { ...item, taxes: next })}
            productName={item.product_name}
            productTaxes={productTaxes.get(item.product_id)}
            taxes={item.taxes}
          />
        </div>
      </div>
    );
  }

  return (
    <div key={`${item.product_id}-${index}`}>
      <NonVariantItemRow
        currency={currency}
        discountsEnabled={discountsEnabled}
        index={index}
        item={item}
        key={`${item.product_id}-${index}`}
        onRemoveItem={onRemoveItem}
        onUpdateDiscount={handleUpdateDiscount}
        onUpdatePricePerKg={handleUpdatePricePerKg}
        onUpdateQuantity={handleUpdateQuantity}
        onUpdateUnitCost={handleUpdateUnitCost}
        product={product}
      />
      <div className="px-4 pb-3">
        {discountsEnabled && (
          <PurchaseLineDiscounts
            currency={currency}
            editable
            item={item}
            netAmount={netAmount}
            onChange={(details) => onUpdateItem(index, { ...item, ...details })}
            taxAmount={calculatedTaxes.reduce(
              (sum, tax) => sum + tax.taxAmount,
              0
            )}
          />
        )}
        <PurchaseItemTaxPicker
          availableTaxes={taxes}
          calculatedTaxes={calculatedTaxes}
          currency={currency}
          editable
          fallbackTaxes={fallbackTaxes}
          onChange={(next) => onUpdateItem(index, { ...item, taxes: next })}
          productName={item.product_name}
          productTaxes={productTaxes.get(item.product_id)}
          taxes={item.taxes}
        />
      </div>
    </div>
  );
}

type ItemsViewProps = {
  discountsEnabled?: boolean;
  items: PurchaseItem[];
  products: ProductWithPrice[];
  currency?: string;
  variantMetaMap: Record<string, VariantMeta>;
  productTaxes: Map<string, ItemTaxInput[]>;
  fallbackTaxes?: ItemTaxInput[];
  taxes: Tax[];
  globalDiscountPercent: number;
  onUpdateItem: (index: number, item: PurchaseItem) => void;
  onRemoveItem: (index: number) => void;
  handleUpdateDiscount: (index: number, percent: number) => void;
  handleUpdateUnitCost: (index: number, cost: number) => void;
  handleVariantStockChange: (
    index: number,
    color: string,
    talle: string,
    value: number
  ) => void;
  handleUpdatePricePerKg: (index: number, price: number) => void;
  handleUpdateQuantity: (index: number, quantity: number) => void;
};

export function ItemsView({
  discountsEnabled = false,
  items,
  products,
  currency = "ARS",
  variantMetaMap,
  productTaxes,
  fallbackTaxes = [],
  taxes,
  globalDiscountPercent,
  onUpdateItem,
  onRemoveItem,
  handleUpdateDiscount,
  handleUpdateUnitCost,
  handleVariantStockChange,
  handleUpdatePricePerKg,
  handleUpdateQuantity,
}: ItemsViewProps) {
  if (items.length === 0) {
    return (
      <div className="rounded-lg border">
        <Empty>
          <EmptyContent>
            <EmptyTitle>Sin productos agregados</EmptyTitle>
            <EmptyDescription>
              Selecciona un producto y cantidad para sumarlo a la compra.
            </EmptyDescription>
          </EmptyContent>
        </Empty>
      </div>
    );
  }

  const subtotal = items.reduce(
    (sum, item) => truncateMoney(sum + truncateMoney(item.subtotal)),
    0
  );
  const plan = buildItemizedTaxPlan({
    lines: items.map((item, index) => ({
      lineId: `item-${index}`,
      productId: item.product_id,
      netAmount: item.subtotal,
      taxes: item.taxes ?? productTaxes.get(item.product_id),
    })),
    globalDiscountAmount: truncateMoney(
      Math.min(subtotal, (subtotal * globalDiscountPercent) / 100)
    ),
    fallbackTaxes,
  });

  return (
    <div className="rounded-lg border">
      <div className="divide-y">
        {items.map((item, index) =>
          renderPurchaseItem({
            discountsEnabled,
            netAmount: plan.lineBases.get(`item-${index}`) ?? item.subtotal,
            item,
            index,
            products,
            currency,
            variantMetaMap,
            productTaxes,
            fallbackTaxes,
            taxes,
            calculatedTaxes: plan.itemTaxes.filter(
              (tax) => tax.lineId === `item-${index}`
            ),
            onUpdateItem,
            onRemoveItem,
            handleUpdateDiscount,
            handleUpdateUnitCost,
            handleVariantStockChange,
            handleUpdatePricePerKg,
            handleUpdateQuantity,
          })
        )}
      </div>
    </div>
  );
}
