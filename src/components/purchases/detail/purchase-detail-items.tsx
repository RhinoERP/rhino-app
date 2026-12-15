"use client";

import { CaretUpDownIcon } from "@phosphor-icons/react";
import { Check, ChevronsUpDown, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { CaseUnitQuantityFields } from "@/components/products/case-unit-quantity-fields";
import { VariantStockMatrix } from "@/components/products/variant-stock-matrix";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { VariantMeta } from "@/hooks/use-variant-loader";
import { truncateMoney } from "@/lib/decimal";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Category } from "@/modules/categories/types";
import {
  getPricePerIndividualUnit,
  splitCaseUnitQuantity,
} from "@/modules/inventory/utils/case-units";
import type { ProductWithPrice } from "@/modules/purchases/service/purchases.service";
import {
  convertToBaseUnits,
  getAvailableUnits,
  getPricePerKg,
  getUnitLabel,
  type InputUnit,
} from "@/modules/purchases/utils/purchase-calculations";
import {
  getPurchaseDiscountDetails,
  type PurchaseDiscountDetails,
  recalculateHabitualPurchaseLine,
} from "@/modules/purchases/utils/purchase-discounts";
import {
  quantityAfterVariantChange,
  sumPurchaseVariantStocks,
} from "@/modules/purchases/utils/purchase-item-variants";
import {
  buildItemizedTaxPlan,
  type ItemTaxInput,
  type ItemTaxSnapshot,
} from "@/modules/taxes/item-tax-calculations";
import type { Tax } from "@/modules/taxes/types";
import { PurchaseItemTaxPicker } from "../shared/purchase-item-tax-picker";
import { PurchaseLineDiscounts } from "../shared/purchase-line-discounts";
import { VariantBreakdown } from "../shared/variant-breakdown";

export type PurchaseDetailItem = PurchaseDiscountDetails & {
  id?: string;
  product_id: string;
  product_name: string;
  quantity: number;
  unit_quantity: number;
  unit_cost: number;
  subtotal: number;
  unit_of_measure?: string;
  units_per_box?: number | null;
  weight_per_unit?: number | null;
  total_weight_kg?: number | null;
  price_per_kg?: number;
  discount_percent?: number;
  has_variants?: boolean;
  variant_stocks?: Record<string, Record<string, number>> | null;
  taxes?: ItemTaxInput[];
  persistedTaxes?: ItemTaxSnapshot[];
};

function withUpdatedPurchaseUnitCost(
  item: PurchaseDetailItem,
  unitCost: number
): PurchaseDetailItem {
  const pricePerKg =
    item.unit_of_measure === "KG" ? unitCost : item.price_per_kg;
  const gross =
    item.total_weight_kg && pricePerKg
      ? item.total_weight_kg * pricePerKg
      : item.unit_quantity * unitCost;
  const discount = Math.min(
    Math.max(0, ((item.discount_percent ?? 0) / 100) * gross),
    Math.max(0, gross)
  );

  return {
    ...item,
    unit_cost: unitCost,
    price_per_kg: pricePerKg,
    subtotal: Math.max(0, gross - discount),
  };
}

type PurchaseDetailItemsProps = {
  discountsEnabled?: boolean;
  postInvoiceIncludeTaxes?: boolean;
  items: PurchaseDetailItem[];
  products: ProductWithPrice[];
  supplierId: string;
  currency?: string;
  isEditingDetails: boolean;
  hasItemTaxSnapshots: boolean;
  onItemsChange: (items: PurchaseDetailItem[]) => void;
  onError: (error: string | null) => void;
  categories?: Category[];
  taxes: Tax[];
  productTaxes: Map<string, ItemTaxInput[]>;
  fallbackTaxes: ItemTaxInput[];
  globalDiscountPercent: number;
  receivedProgress: Record<string, { quantity: number }>;
  variantMetaMap: Record<string, VariantMeta>;
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Component handles multiple unit types, conversions, and complex state management
export function PurchaseDetailItems({
  discountsEnabled = false,
  postInvoiceIncludeTaxes = false,
  items,
  products,
  supplierId,
  currency = "ARS",
  isEditingDetails,
  hasItemTaxSnapshots,
  onItemsChange,
  onError,
  categories = [],
  taxes,
  productTaxes,
  fallbackTaxes,
  globalDiscountPercent,
  receivedProgress,
  variantMetaMap,
}: PurchaseDetailItemsProps) {
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [selectedQuantity, setSelectedQuantity] = useState<number>(0);
  const [inputUnit, setInputUnit] = useState<InputUnit>("UNITS");
  const [isProductPickerOpen, setIsProductPickerOpen] = useState(false);
  const [brandFilter, setBrandFilter] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [isBrandFilterOpen, setIsBrandFilterOpen] = useState(false);
  const [isCategoryFilterOpen, setIsCategoryFilterOpen] = useState(false);
  const orderSubtotal = items.reduce(
    (sum, item) => truncateMoney(sum + truncateMoney(item.subtotal)),
    0
  );
  const taxPlan = buildItemizedTaxPlan({
    lines: items.map((item, index) => ({
      lineId: item.id ?? `new-${index}`,
      productId: item.product_id,
      netAmount: item.subtotal,
      taxes: item.taxes ?? productTaxes.get(item.product_id),
    })),
    globalDiscountAmount: truncateMoney(
      Math.min(orderSubtotal, (orderSubtotal * globalDiscountPercent) / 100)
    ),
    fallbackTaxes,
  });

  const selectedProduct = products.find((p) => p.id === selectedProductId);
  const isSelectedCaseProduct = selectedProduct?.unit_of_measure === "CAJA";
  const isSelectedQuantityInvalid = isSelectedCaseProduct
    ? !Number.isSafeInteger(selectedQuantity) ||
      selectedQuantity <= 0 ||
      !selectedProduct?.units_per_box
    : !selectedQuantity || selectedQuantity <= 0;
  const availableUnits = useMemo(
    () => getAvailableUnits(selectedProduct),
    [selectedProduct]
  );

  useEffect(() => {
    if (selectedProduct?.unit_of_measure === "CAJA") {
      if (inputUnit !== "UNITS") {
        setInputUnit("UNITS");
      }
      return;
    }
    if (selectedProduct && !availableUnits.includes(inputUnit)) {
      setInputUnit(availableUnits[0] ?? "UNITS");
    }
  }, [selectedProduct, availableUnits, inputUnit]);

  const baseFilteredProducts = products.filter(
    (p) => p.supplier_id === supplierId
  );

  const brandOptions = useMemo(() => {
    const brands = new Set<string>();
    for (const product of baseFilteredProducts) {
      const brand = product.brand?.trim();
      if (brand) {
        brands.add(brand);
      }
    }
    return Array.from(brands).sort((a, b) => a.localeCompare(b));
  }, [baseFilteredProducts]);

  const categoryOptions = useMemo(
    () =>
      categories
        .filter((cat) =>
          baseFilteredProducts.some((p) => p.category_id === cat.id)
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [categories, baseFilteredProducts]
  );

  const filteredProducts = useMemo(
    () =>
      baseFilteredProducts.filter((product) => {
        const normalizedBrand = product.brand?.trim() ?? "";

        if (brandFilter && normalizedBrand !== brandFilter) {
          return false;
        }

        if (categoryFilter && product.category_id !== categoryFilter) {
          return false;
        }

        return true;
      }),
    [brandFilter, categoryFilter, baseFilteredProducts]
  );

  const brandFilterLabel = useMemo(() => {
    if (!brandFilter) {
      return "Todas";
    }
    return brandOptions.find((brand) => brand === brandFilter) ?? "Todas";
  }, [brandFilter, brandOptions]);

  const categoryFilterLabel = useMemo(() => {
    if (!categoryFilter) {
      return "Todas";
    }
    return (
      categoryOptions.find((option) => option.id === categoryFilter)?.name ??
      "Todas"
    );
  }, [categoryFilter, categoryOptions]);

  const updateItemQuantity = (
    item: PurchaseDetailItem,
    quantity: number
  ): PurchaseDetailItem => {
    const validatedQuantity = Math.max(0, quantity);

    const isWeightOrVolume =
      item.unit_of_measure === "KG" ||
      item.unit_of_measure === "LT" ||
      item.unit_of_measure === "MT";

    let unitQuantity: number;
    let totalWeight: number | null;

    if (isWeightOrVolume && item.weight_per_unit && item.weight_per_unit > 0) {
      unitQuantity = validatedQuantity * item.weight_per_unit;
      totalWeight = unitQuantity;
    } else {
      unitQuantity = validatedQuantity;
      totalWeight = null;
    }

    const pricePerKg = item.price_per_kg ?? item.unit_cost;
    let gross: number;
    if (totalWeight && pricePerKg && isWeightOrVolume) {
      gross = totalWeight * pricePerKg;
    } else {
      gross = validatedQuantity * item.unit_cost;
    }

    const discountPercent = item.discount_percent ?? 0;
    const discount = Math.min(
      Math.max(0, (discountPercent / 100) * gross),
      Math.max(0, gross)
    );
    const subtotal = Math.max(0, gross - discount);

    return recalculateHabitualPurchaseLine({
      ...item,
      quantity: validatedQuantity,
      unit_quantity: unitQuantity,
      total_weight_kg: totalWeight ?? undefined,
      subtotal,
    });
  };

  const handleQuantityChange = (id: string | undefined, value: string) => {
    if (!id) {
      return;
    }
    const parsed = Number.parseFloat(value);
    const quantity = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
    onItemsChange(
      items.map((item) => {
        if (item.id !== id) {
          return item;
        }
        return updateItemQuantity(item, quantity);
      })
    );
  };

  const handleVariantStockChange = (
    id: string | undefined,
    color: string,
    talle: string,
    value: number
  ) => {
    if (!id) {
      return;
    }
    onItemsChange(
      items.map((item) => {
        if (item.id !== id) {
          return item;
        }
        const nextStocks = {
          ...item.variant_stocks,
          [color]: { ...item.variant_stocks?.[color], [talle]: value },
        };
        const nextQuantity = quantityAfterVariantChange(
          item.quantity,
          item.variant_stocks,
          nextStocks
        );
        return {
          ...updateItemQuantity(item, nextQuantity),
          variant_stocks: nextStocks,
        };
      })
    );
  };

  const handleUnitCostChange = (id: string | undefined, value: string) => {
    if (!id) {
      return;
    }
    const parsed = Number.parseFloat(value);
    const enteredPrice = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
    const currentItem = items.find((item) => item.id === id);
    if (!currentItem) {
      return;
    }
    const unitCost =
      currentItem.unit_of_measure === "CAJA" && currentItem.units_per_box
        ? enteredPrice / currentItem.units_per_box
        : enteredPrice;
    onItemsChange(
      items.map((item) =>
        item.id === id ? withUpdatedPurchaseUnitCost(item, unitCost) : item
      )
    );
  };

  const handlePricePerKgChange = (id: string | undefined, value: string) => {
    if (!id) {
      return;
    }
    const parsed = Number.parseFloat(value);
    const pricePerKg = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
    onItemsChange(
      items.map((item) => {
        if (item.id === id) {
          const unitCost =
            item.unit_of_measure === "KG" ? pricePerKg : item.unit_cost;
          let gross: number;
          if (item.total_weight_kg) {
            gross = item.total_weight_kg * pricePerKg;
          } else {
            gross = item.unit_quantity * unitCost;
          }
          const discountPercent = item.discount_percent ?? 0;
          const discount = Math.min(
            Math.max(0, (discountPercent / 100) * gross),
            Math.max(0, gross)
          );
          const subtotal = Math.max(0, gross - discount);
          return {
            ...item,
            unit_cost: unitCost,
            price_per_kg: pricePerKg,
            subtotal,
          };
        }
        return item;
      })
    );
  };

  const validateProductSelection = (): string | null => {
    if (!selectedProductId) {
      return "Selecciona un producto para agregarlo";
    }
    if (selectedProduct?.unit_of_measure === "CAJA") {
      if (isSelectedQuantityInvalid) {
        return "Ingresá una cantidad válida en cajas y unidades";
      }
      return null;
    }
    if (!selectedQuantity || selectedQuantity <= 0) {
      return "La cantidad debe ser mayor a 0";
    }
    return null;
  };

  const calculateItemQuantities = (
    selectedQty: number,
    unitOfMeasure: string,
    weightPerUnit: number | null | undefined
  ) => {
    const isWeightOrVolume =
      unitOfMeasure === "KG" ||
      unitOfMeasure === "LT" ||
      unitOfMeasure === "MT";

    if (isWeightOrVolume && weightPerUnit && weightPerUnit > 0) {
      const calculatedQuantity = selectedQty / weightPerUnit;
      return {
        itemQuantity: Math.max(1, calculatedQuantity),
        itemUnitQuantity: selectedQty,
        itemTotalWeight: selectedQty,
      };
    }

    return {
      itemQuantity: Math.max(1, selectedQty),
      itemUnitQuantity: selectedQty,
      itemTotalWeight: null,
    };
  };

  const calculateItemData = (
    product: ProductWithPrice,
    selectedQty: number,
    inputUnitParam: InputUnit = "UNITS"
  ): PurchaseDetailItem | null => {
    if (!(product.id && product.name)) {
      return null;
    }

    const baseQuantity = convertToBaseUnits(
      selectedQty,
      inputUnitParam,
      product
    );

    const unitOfMeasure = product.unit_of_measure || "UN";
    const listedUnitCost = product.cost_price ?? 0;
    const unitCost =
      unitOfMeasure === "CAJA"
        ? getPricePerIndividualUnit(listedUnitCost, product.units_per_box ?? 0)
        : listedUnitCost;
    const weightPerUnit = product.weight_per_unit;

    const { itemQuantity, itemUnitQuantity, itemTotalWeight } =
      calculateItemQuantities(baseQuantity, unitOfMeasure, weightPerUnit);

    const isWeightOrVolume =
      unitOfMeasure === "KG" ||
      unitOfMeasure === "LT" ||
      unitOfMeasure === "MT";
    const pricePerKg = getPricePerKg(unitOfMeasure, unitCost);
    let gross: number;
    if (itemTotalWeight && pricePerKg && isWeightOrVolume) {
      gross = itemTotalWeight * pricePerKg;
    } else {
      gross = itemQuantity * unitCost;
    }
    const subtotal = gross;

    return recalculateHabitualPurchaseLine({
      ...getPurchaseDiscountDetails(product.purchase_discounts),
      id: crypto.randomUUID(),
      product_id: product.id,
      product_name: product.name,
      quantity: itemQuantity,
      unit_quantity: itemUnitQuantity,
      unit_cost: unitCost,
      subtotal,
      unit_of_measure: unitOfMeasure,
      units_per_box: product.units_per_box,
      weight_per_unit: weightPerUnit,
      total_weight_kg: itemTotalWeight ?? undefined,
      price_per_kg: pricePerKg,
      discount_percent: 0,
      has_variants: product.has_variants,
      variant_stocks: product.has_variants ? {} : null,
    });
  };

  const handleDiscountChange = (id: string | undefined, value: string) => {
    if (!id) {
      return;
    }
    const parsed = Number.parseFloat(value);
    const discountPercent = Number.isNaN(parsed)
      ? 0
      : Math.min(Math.max(0, parsed), 100);
    onItemsChange(
      items.map((item) => {
        if (item.id !== id) {
          return item;
        }
        const pricePerKg = item.price_per_kg ?? item.unit_cost;
        const isWeightOrVolume =
          item.unit_of_measure === "KG" ||
          item.unit_of_measure === "LT" ||
          item.unit_of_measure === "MT";
        let gross: number;
        if (item.total_weight_kg && pricePerKg && isWeightOrVolume) {
          gross = item.total_weight_kg * pricePerKg;
        } else {
          gross = item.unit_quantity * item.unit_cost;
        }
        const discount = Math.min(
          Math.max(0, (discountPercent / 100) * gross),
          Math.max(0, gross)
        );
        const subtotal = Math.max(0, gross - discount);
        return recalculateHabitualPurchaseLine({
          ...item,
          discount_percent: discountPercent,
          subtotal,
        });
      })
    );
  };

  const handleAddProduct = () => {
    const validationError = validateProductSelection();
    if (validationError) {
      onError(validationError);
      return;
    }

    const product = products.find((p) => p.id === selectedProductId);
    if (!product) {
      onError("Producto no encontrado");
      return;
    }

    const isCaseProduct = product.unit_of_measure === "CAJA";
    const quantity = selectedQuantity;
    const newItem = calculateItemData(
      product,
      quantity,
      isCaseProduct ? "UNITS" : inputUnit
    );
    if (!newItem) {
      onError("Error al crear el item del producto");
      return;
    }

    onItemsChange([...items, newItem]);

    setSelectedProductId("");
    setSelectedQuantity(0);
    setInputUnit("UNITS");
    onError(null);
  };

  const handleRemoveItem = (id: string | undefined) => {
    if (!id) {
      return;
    }
    onItemsChange(items.filter((item) => item.id !== id));
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Productos de la compra</CardTitle>
        <CardDescription>
          {isEditingDetails
            ? "Puedes agregar, editar o eliminar productos. En modo edición también puedes ajustar cantidades y precios."
            : "Lista de productos de la orden de compra."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-6">
          {isEditingDetails && (
            <div className="flex flex-col gap-4">
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="brandFilter">Marca</Label>
                  <Popover
                    onOpenChange={setIsBrandFilterOpen}
                    open={isBrandFilterOpen}
                  >
                    <PopoverTrigger asChild>
                      <Button
                        aria-expanded={isBrandFilterOpen}
                        className="w-full justify-between text-left font-normal"
                        id="brandFilter"
                        role="combobox"
                        variant="outline"
                      >
                        <span className="truncate">
                          {brandFilterLabel || "Todas"}
                        </span>
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-[280px] max-w-[90vw] p-0"
                      sideOffset={8}
                    >
                      <Command>
                        <CommandInput placeholder="Buscar marca..." />
                        <CommandList>
                          <CommandEmpty>Sin resultados.</CommandEmpty>
                          <CommandGroup>
                            <CommandItem
                              key="all"
                              onSelect={() => {
                                setBrandFilter("");
                                setIsBrandFilterOpen(false);
                              }}
                              value="Todas"
                            >
                              <span className="flex-1 truncate">Todas</span>
                              <Check
                                className={cn(
                                  "h-4 w-4 shrink-0 text-primary transition-opacity",
                                  brandFilter ? "opacity-0" : "opacity-100"
                                )}
                              />
                            </CommandItem>
                            {brandOptions.map((brand) => (
                              <CommandItem
                                key={brand}
                                onSelect={() => {
                                  setBrandFilter(brand);
                                  setIsBrandFilterOpen(false);
                                }}
                                value={brand}
                              >
                                <span className="flex-1 truncate">{brand}</span>
                                <Check
                                  className={cn(
                                    "h-4 w-4 shrink-0 text-primary transition-opacity",
                                    brandFilter === brand
                                      ? "opacity-100"
                                      : "opacity-0"
                                  )}
                                />
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="categoryFilter">Categoría</Label>
                  <Popover
                    onOpenChange={setIsCategoryFilterOpen}
                    open={isCategoryFilterOpen}
                  >
                    <PopoverTrigger asChild>
                      <Button
                        aria-expanded={isCategoryFilterOpen}
                        className="w-full justify-between text-left font-normal"
                        id="categoryFilter"
                        role="combobox"
                        variant="outline"
                      >
                        <span className="truncate">
                          {categoryFilterLabel || "Todas"}
                        </span>
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-[280px] max-w-[90vw] p-0"
                      sideOffset={8}
                    >
                      <Command>
                        <CommandInput placeholder="Buscar categoría..." />
                        <CommandList>
                          <CommandEmpty>Sin resultados.</CommandEmpty>
                          <CommandGroup>
                            <CommandItem
                              key="all"
                              onSelect={() => {
                                setCategoryFilter("");
                                setIsCategoryFilterOpen(false);
                              }}
                              value="Todas"
                            >
                              <span className="flex-1 truncate">Todas</span>
                              <Check
                                className={cn(
                                  "h-4 w-4 shrink-0 text-primary transition-opacity",
                                  categoryFilter ? "opacity-0" : "opacity-100"
                                )}
                              />
                            </CommandItem>
                            {categoryOptions.map((category) => (
                              <CommandItem
                                key={category.id}
                                onSelect={() => {
                                  setCategoryFilter(category.id);
                                  setIsCategoryFilterOpen(false);
                                }}
                                value={category.name}
                              >
                                <span className="flex-1 truncate">
                                  {category.name}
                                </span>
                                <Check
                                  className={cn(
                                    "h-4 w-4 shrink-0 text-primary transition-opacity",
                                    categoryFilter === category.id
                                      ? "opacity-100"
                                      : "opacity-0"
                                  )}
                                />
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
                <div className="flex-1 space-y-2">
                  <label className="font-medium text-sm" htmlFor="product">
                    Producto
                  </label>
                  <Popover
                    onOpenChange={setIsProductPickerOpen}
                    open={isProductPickerOpen}
                  >
                    <PopoverTrigger asChild>
                      <Button
                        aria-expanded={isProductPickerOpen}
                        className="w-full justify-between"
                        disabled={filteredProducts.length === 0}
                        id="product"
                        role="combobox"
                        variant="outline"
                      >
                        {selectedProduct ? (
                          <div className="flex items-center justify-between gap-4">
                            <span>{selectedProduct.name}</span>
                            <span className="text-muted-foreground text-xs">
                              {formatCurrency(
                                selectedProduct.cost_price ?? 0,
                                selectedProduct.currency ?? "ARS"
                              )}
                            </span>
                          </div>
                        ) : (
                          <span>
                            {filteredProducts.length === 0
                              ? "No hay productos disponibles"
                              : "Seleccione un producto"}
                          </span>
                        )}
                        <CaretUpDownIcon className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-(--radix-popover-trigger-width) p-0"
                    >
                      <Command>
                        <CommandInput placeholder="Buscar producto por nombre o SKU..." />
                        <CommandList>
                          <CommandEmpty>
                            No se encontraron productos para los filtros
                            aplicados.
                          </CommandEmpty>
                          <CommandGroup>
                            {filteredProducts
                              .filter((product) => product.id)
                              .map((product) => (
                                <CommandItem
                                  key={product.id}
                                  keywords={[
                                    product.name ?? "",
                                    product.sku ?? "",
                                  ]}
                                  onSelect={() => {
                                    setSelectedProductId(product.id ?? "");
                                    setSelectedQuantity(0);
                                    setIsProductPickerOpen(false);
                                  }}
                                  value={product.id ?? ""}
                                >
                                  <div className="flex w-full items-start gap-3">
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate font-medium">
                                        {product.name}
                                      </p>
                                      <p className="text-muted-foreground text-xs">
                                        SKU {product.sku} ·{" "}
                                        {formatCurrency(
                                          product.cost_price ?? 0,
                                          product.currency ?? "ARS"
                                        )}
                                      </p>
                                    </div>
                                    <Check
                                      className={cn(
                                        "h-4 w-4 shrink-0 text-primary transition-opacity",
                                        selectedProductId === product.id
                                          ? "opacity-100"
                                          : "opacity-0"
                                      )}
                                    />
                                  </div>
                                </CommandItem>
                              ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>

                {selectedProduct &&
                  !isSelectedCaseProduct &&
                  availableUnits.length > 1 && (
                    <div className="w-full space-y-2 sm:w-32">
                      <Label
                        className="font-medium text-sm"
                        htmlFor="inputUnit"
                      >
                        Unidad
                      </Label>
                      <Select
                        onValueChange={(value) =>
                          setInputUnit(value as InputUnit)
                        }
                        value={inputUnit}
                      >
                        <SelectTrigger id="inputUnit">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {availableUnits.map((unit) => (
                            <SelectItem key={unit} value={unit}>
                              {getUnitLabel(unit)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                {isSelectedCaseProduct ? (
                  <div className="w-full sm:w-64">
                    <CaseUnitQuantityFields
                      key={selectedProductId}
                      onChange={setSelectedQuantity}
                      totalUnits={selectedQuantity}
                      unitsPerBox={selectedProduct?.units_per_box ?? 0}
                    />
                  </div>
                ) : (
                  <div className="w-full space-y-2 sm:w-32">
                    <Label className="font-medium text-sm" htmlFor="quantity">
                      {selectedProduct ? getUnitLabel(inputUnit) : "Cantidad"}
                    </Label>
                    <div className="space-y-1">
                      <Input
                        id="quantity"
                        min="0.01"
                        onChange={(e) => {
                          const parsed = Number.parseFloat(e.target.value);
                          setSelectedQuantity(
                            Number.isNaN(parsed) ? 0 : parsed
                          );
                        }}
                        placeholder="0"
                        step="0.01"
                        type="number"
                        value={
                          !selectedQuantity || Number.isNaN(selectedQuantity)
                            ? ""
                            : selectedQuantity
                        }
                      />
                    </div>
                  </div>
                )}

                <Button
                  className="sm:mb-0"
                  disabled={!selectedProductId || isSelectedQuantityInvalid}
                  onClick={handleAddProduct}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Agregar
                </Button>
              </div>
            </div>
          )}

          {items.length === 0 ? (
            <div className="rounded-lg border">
              <Empty>
                <EmptyContent>
                  <EmptyTitle>Sin productos agregados</EmptyTitle>
                  <EmptyDescription>
                    {isEditingDetails
                      ? "Selecciona un producto y cantidad para sumarlo a la compra."
                      : "No hay productos cargados en esta compra."}
                  </EmptyDescription>
                </EmptyContent>
              </Empty>
            </div>
          ) : (
            <div className="rounded-lg border">
              <div className="divide-y">
                {/* biome-ignore lint/complexity/noExcessiveCognitiveComplexity: UI form composition requires several conditionals */}
                {items.map((item) => {
                  const product = products.find(
                    (p) => p.id === item.product_id
                  );
                  const isVariantItem =
                    item.has_variants || product?.has_variants;
                  const assignedVariants = isVariantItem
                    ? sumPurchaseVariantStocks(item.variant_stocks)
                    : 0;
                  const unitOfMeasure = item.unit_of_measure || "UN";
                  const unitsPerBox =
                    item.units_per_box ?? product?.units_per_box ?? null;
                  const isCaseProduct =
                    unitOfMeasure === "CAJA" && Boolean(unitsPerBox);
                  const caseQuantity = isCaseProduct
                    ? splitCaseUnitQuantity(item.quantity, unitsPerBox ?? 0)
                    : null;
                  const unitOfMeasureLabels: Record<string, string> = {
                    UN: "unidad",
                    KG: "kg",
                    LT: "lt",
                    MT: "m",
                    CAJA: "caja",
                  };
                  const unitLabel =
                    unitOfMeasureLabels[unitOfMeasure] || unitOfMeasure;
                  const hasItemizedDiscounts =
                    discountsEnabled || item.list_unit_cost != null;
                  const showDiscount =
                    !hasItemizedDiscounts || (item.discount_percent ?? 0) > 0;

                  const itemIsWeightOrVolume =
                    item.unit_of_measure === "KG" ||
                    item.unit_of_measure === "LT" ||
                    item.unit_of_measure === "MT";

                  let measureLabel = "Medida";
                  if (itemIsWeightOrVolume) {
                    if (unitOfMeasure === "KG") {
                      measureLabel = "Peso (kg)";
                    } else if (unitOfMeasure === "LT") {
                      measureLabel = "Volumen (lt)";
                    } else if (unitOfMeasure === "MT") {
                      measureLabel = "Longitud (m)";
                    }
                  }

                  let measureValue: number | undefined;
                  if (itemIsWeightOrVolume) {
                    if (unitOfMeasure === "KG") {
                      measureValue = item.total_weight_kg ?? undefined;
                    } else {
                      measureValue = item.unit_quantity;
                    }
                  }

                  return (
                    <div
                      className={cn(
                        "grid gap-3 px-4 py-3",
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
                      key={item.id ?? item.product_id}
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
                          {isCaseProduct
                            ? ` · ${unitsPerBox} unidades por caja`
                            : ""}
                        </p>
                        {(receivedProgress[item.id ?? ""]?.quantity ?? 0) >
                          0 && (
                          <p className="text-teal-700 text-xs">
                            Recibidas:{" "}
                            {receivedProgress[item.id ?? ""]?.quantity ?? 0} ·
                            Pendientes:{" "}
                            {Math.max(
                              0,
                              item.quantity -
                                (receivedProgress[item.id ?? ""]?.quantity ?? 0)
                            )}
                          </p>
                        )}
                        {!isEditingDetails &&
                        isVariantItem &&
                        item.variant_stocks ? (
                          <VariantBreakdown
                            className="mt-1"
                            variantStocks={item.variant_stocks}
                          />
                        ) : null}
                      </div>

                      <div
                        className={cn(
                          "flex flex-col gap-1",
                          isCaseProduct && "col-span-2 sm:col-span-1"
                        )}
                      >
                        {!(isCaseProduct && isEditingDetails) && (
                          <span className="text-muted-foreground text-xs">
                            Cantidad
                          </span>
                        )}
                        {isEditingDetails &&
                          !isVariantItem &&
                          isCaseProduct &&
                          caseQuantity &&
                          unitsPerBox && (
                            <CaseUnitQuantityFields
                              compact
                              onChange={(quantity) =>
                                handleQuantityChange(item.id, String(quantity))
                              }
                              totalUnits={item.quantity}
                              unitsPerBox={unitsPerBox}
                            />
                          )}
                        {isEditingDetails &&
                          !isVariantItem &&
                          !(isCaseProduct && caseQuantity) && (
                            <Input
                              className="h-8 w-full"
                              inputMode={
                                itemIsWeightOrVolume ? "decimal" : "numeric"
                              }
                              min={itemIsWeightOrVolume ? 0.01 : 1}
                              onChange={(event) => {
                                const value = Number.parseFloat(
                                  event.target.value
                                );
                                if (!Number.isNaN(value) && value >= 0) {
                                  handleQuantityChange(
                                    item.id,
                                    event.target.value
                                  );
                                } else if (event.target.value === "") {
                                  handleQuantityChange(item.id, "0");
                                }
                              }}
                              placeholder={itemIsWeightOrVolume ? "0" : "1"}
                              step={itemIsWeightOrVolume ? "0.01" : "1"}
                              type="number"
                              value={
                                !item.quantity || Number.isNaN(item.quantity)
                                  ? ""
                                  : item.quantity
                              }
                            />
                          )}
                        {(!isEditingDetails || isVariantItem) && (
                          <p className="text-sm">
                            {isCaseProduct && caseQuantity
                              ? `${caseQuantity.boxes} caja(s) · ${caseQuantity.units} un.`
                              : item.quantity}
                          </p>
                        )}
                      </div>

                      {!isCaseProduct && (
                        <div className="flex flex-col gap-1">
                          <span className="text-muted-foreground text-xs">
                            {measureLabel}
                          </span>
                          <span className="text-sm">
                            {(() => {
                              if (!itemIsWeightOrVolume) {
                                return unitLabel;
                              }
                              if (
                                measureValue !== undefined &&
                                measureValue > 0
                              ) {
                                let unit = "kg";
                                if (unitOfMeasure === "LT") {
                                  unit = "lt";
                                } else if (unitOfMeasure === "MT") {
                                  unit = "m";
                                }
                                return `${measureValue.toLocaleString("es-AR", {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })} ${unit}`;
                              }
                              return unitLabel;
                            })()}
                          </span>
                        </div>
                      )}

                      <div className="flex flex-col gap-1">
                        <span className="text-muted-foreground text-xs">
                          {isCaseProduct ? "Precio por caja" : "Precio"}
                        </span>
                        {/* biome-ignore lint/complexity/noExcessiveCognitiveComplexity: The price editor handles box, weight and standard unit prices in one row. */}
                        {(() => {
                          if (isEditingDetails && item.list_unit_cost == null) {
                            if (itemIsWeightOrVolume && item.weight_per_unit) {
                              return (
                                <div className="flex items-center gap-1">
                                  <span className="text-sm">$</span>
                                  <Input
                                    className="h-8 w-20"
                                    min={0}
                                    onChange={(e) => {
                                      const value = Number.parseFloat(
                                        e.target.value
                                      );
                                      if (!Number.isNaN(value) && value >= 0) {
                                        handlePricePerKgChange(
                                          item.id,
                                          e.target.value
                                        );
                                      } else if (e.target.value === "") {
                                        handlePricePerKgChange(item.id, "0");
                                      }
                                    }}
                                    placeholder="0.00"
                                    step="0.01"
                                    type="number"
                                    value={item.price_per_kg || ""}
                                  />
                                </div>
                              );
                            }
                            return (
                              <div className="flex items-center gap-1">
                                <span className="text-sm">$</span>
                                <Input
                                  className="h-8 w-20"
                                  min={0}
                                  onChange={(e) => {
                                    const value = Number.parseFloat(
                                      e.target.value
                                    );
                                    if (!Number.isNaN(value) && value >= 0) {
                                      handleUnitCostChange(
                                        item.id,
                                        e.target.value
                                      );
                                    } else if (e.target.value === "") {
                                      handleUnitCostChange(item.id, "0");
                                    }
                                  }}
                                  placeholder="0.00"
                                  step="0.01"
                                  type="number"
                                  value={
                                    isCaseProduct && unitsPerBox
                                      ? truncateMoney(
                                          item.unit_cost * unitsPerBox
                                        ) || ""
                                      : item.unit_cost || ""
                                  }
                                />
                              </div>
                            );
                          }
                          return (
                            <p className="text-sm">
                              {(() => {
                                if (
                                  itemIsWeightOrVolume &&
                                  item.total_weight_kg
                                ) {
                                  return formatCurrency(
                                    item.price_per_kg ?? item.unit_cost ?? 0,
                                    currency
                                  );
                                }
                                return formatCurrency(
                                  isCaseProduct && unitsPerBox
                                    ? item.unit_cost * unitsPerBox
                                    : item.unit_cost,
                                  currency
                                );
                              })()}
                            </p>
                          );
                        })()}
                      </div>

                      {showDiscount && (
                        <div className="flex flex-col gap-1">
                          <span className="text-muted-foreground text-xs">
                            {hasItemizedDiscounts
                              ? "Descuento adicional"
                              : "Descuento %"}
                          </span>
                          {isEditingDetails && !hasItemizedDiscounts ? (
                            <Input
                              className="h-8 w-full"
                              inputMode="decimal"
                              max={100}
                              min={0}
                              onChange={(event) => {
                                handleDiscountChange(
                                  item.id,
                                  event.target.value
                                );
                              }}
                              step="0.01"
                              type="number"
                              value={
                                Number.isNaN(item.discount_percent) ||
                                item.discount_percent === 0
                                  ? ""
                                  : item.discount_percent
                              }
                            />
                          ) : (
                            <p className="text-sm">
                              {item.discount_percent &&
                              item.discount_percent > 0
                                ? `${item.discount_percent}%`
                                : "-"}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="flex flex-col items-start gap-1 sm:items-end">
                        <span className="text-muted-foreground text-xs">
                          Subtotal
                        </span>
                        <p className="font-medium">
                          {formatCurrency(item.subtotal, currency)}
                        </p>
                      </div>

                      {isEditingDetails && (
                        <div className="flex items-center justify-start sm:justify-end">
                          <Button
                            onClick={() => handleRemoveItem(item.id)}
                            size="icon"
                            type="button"
                            variant="ghost"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      )}
                      {isEditingDetails && isVariantItem && (
                        <div className="space-y-2 sm:col-span-full">
                          <p className="font-medium text-sm">
                            Talles y colores
                          </p>
                          {variantMetaMap[item.product_id] ? (
                            <VariantStockMatrix
                              colores={variantMetaMap[item.product_id].colores}
                              editable
                              isCellAvailable={(color, talle) =>
                                variantMetaMap[
                                  item.product_id
                                ].availableSizesByColor[color]?.includes(
                                  talle
                                ) ?? false
                              }
                              onChange={(color, talle, value) =>
                                handleVariantStockChange(
                                  item.id,
                                  color,
                                  talle,
                                  value
                                )
                              }
                              stocks={item.variant_stocks ?? {}}
                              talles={variantMetaMap[item.product_id].talles}
                            />
                          ) : (
                            <p className="text-muted-foreground text-sm">
                              Cargando variantes...
                            </p>
                          )}
                          {assignedVariants !== item.quantity && (
                            <output className="text-amber-700 text-sm">
                              Asignadas por talle y color: {assignedVariants} de{" "}
                              {item.quantity} unidades.
                            </output>
                          )}
                        </div>
                      )}
                      {(discountsEnabled ||
                        Object.keys(getPurchaseDiscountDetails(item)).length >
                          0) && (
                        <div className="col-span-full">
                          <PurchaseLineDiscounts
                            currency={currency}
                            editable={isEditingDetails && discountsEnabled}
                            item={item}
                            netAmount={
                              isEditingDetails
                                ? (taxPlan.lineBases.get(item.id ?? "") ??
                                  item.subtotal)
                                : (item.persistedTaxes?.[0]?.baseAmount ??
                                  taxPlan.lineBases.get(item.id ?? "") ??
                                  item.subtotal)
                            }
                            onChange={(details) =>
                              onItemsChange(
                                items.map((current) =>
                                  current === item
                                    ? {
                                        ...item,
                                        post_invoice_discounts_include_taxes:
                                          item.post_invoice_discounts_include_taxes ??
                                          postInvoiceIncludeTaxes,
                                        ...details,
                                      }
                                    : current
                                )
                              )
                            }
                            taxAmount={(isEditingDetails
                              ? taxPlan.itemTaxes.filter(
                                  (tax) => tax.lineId === item.id
                                )
                              : (item.persistedTaxes ?? [])
                            ).reduce((sum, tax) => sum + tax.taxAmount, 0)}
                          />
                        </div>
                      )}
                      {(isEditingDetails || hasItemTaxSnapshots) && (
                        <div className="sm:col-span-full">
                          <PurchaseItemTaxPicker
                            availableTaxes={taxes}
                            calculatedTaxes={
                              isEditingDetails
                                ? taxPlan.itemTaxes.filter(
                                    (tax) =>
                                      tax.lineId ===
                                      (item.id ?? `new-${items.indexOf(item)}`)
                                  )
                                : (item.persistedTaxes ?? [])
                            }
                            currency={currency}
                            editable={isEditingDetails}
                            fallbackTaxes={fallbackTaxes}
                            onChange={(next) =>
                              onItemsChange(
                                items.map((current) =>
                                  current === item
                                    ? { ...current, taxes: next }
                                    : current
                                )
                              )
                            }
                            productName={item.product_name}
                            productTaxes={productTaxes.get(item.product_id)}
                            taxes={item.taxes}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
