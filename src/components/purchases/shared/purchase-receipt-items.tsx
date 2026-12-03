"use client";

import { PlusCircle, Trash } from "@phosphor-icons/react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { CalendarIcon } from "lucide-react";
import { useEffect } from "react";
import type {
  Control,
  FieldArrayWithId,
  UseFormSetValue,
  UseFormWatch,
} from "react-hook-form";
import { Controller, useFieldArray, useWatch } from "react-hook-form";
import { CaseUnitQuantityFields } from "@/components/products/case-unit-quantity-fields";
import { VariantStockMatrix } from "@/components/products/variant-stock-matrix";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { splitCaseUnitQuantity } from "@/modules/inventory/utils/case-units";
import {
  getPurchaseUnitShortLabel,
  isMeasuredUnit,
} from "@/modules/purchases/utils/purchase-units";
import { hasPendingPurchaseReceipt } from "@/modules/purchases/utils/receipt-progress";
import type {
  ReceiptFormValues,
  ReceivedItemForm,
  VariantProductData,
} from "./purchase-receipt";

type PurchaseReceiptItemsProps = {
  itemFields: FieldArrayWithId<ReceiptFormValues, "items", "id">[];
  control: Control<ReceiptFormValues>;
  setValue: UseFormSetValue<ReceiptFormValues>;
  watch: UseFormWatch<ReceiptFormValues>;
  onToggleAll: (checked: boolean) => void;
  onProcessSelected: () => void;
  allSelected: boolean;
  selectedCount: number;
  isProcessing: boolean;
  currency?: string;
  variantData: Record<string, VariantProductData>;
  variantStockValues: Record<string, Record<string, Record<string, number>>>;
  onLoadVariantData: (
    productId: string,
    prefilledStocks?: Record<string, Record<string, number>> | null
  ) => void;
  onVariantStockChange: (
    productId: string,
    color: string,
    talle: string,
    value: number
  ) => void;
};

/** Sub-component that renders the lots section for one item row. */
function ItemLotRows({
  itemIndex,
  item,
  control,
  setValue,
}: {
  itemIndex: number;
  item: ReceivedItemForm;
  control: Control<ReceiptFormValues>;
  setValue: UseFormSetValue<ReceiptFormValues>;
}) {
  const { fields, append, remove } = useFieldArray({
    control,
    name: `items.${itemIndex}.lots`,
  });
  // useWatch on the array level for live totals — this is safe because we are
  // NOT mixing it with setValue on individual paths anymore.
  const lots = useWatch({
    control,
    name: `items.${itemIndex}.lots`,
  });

  const isWeightBased = isMeasuredUnit(item.unit_of_measure);
  const isCaseProduct =
    item.unit_of_measure === "CAJA" && Boolean(item.units_per_box);
  const unitLabel = getPurchaseUnitShortLabel(item.unit_of_measure);

  const assignedQuantity =
    lots?.reduce((sum, lot) => sum + (Number(lot.quantity) || 0), 0) ?? 0;
  const assignedUnitQuantity =
    lots?.reduce((sum, lot) => sum + (Number(lot.unitQuantity) || 0), 0) ?? 0;

  const pendingUnits = item.orderedQuantity - assignedQuantity;
  const pendingUnitQty = item.orderedUnitQuantity - assignedUnitQuantity;

  const isOverAllocated = isWeightBased
    ? assignedUnitQuantity > item.orderedUnitQuantity + 0.001
    : assignedQuantity > item.orderedQuantity;

  const pendingLabel = isWeightBased
    ? `Pendiente: ${pendingUnitQty.toLocaleString("es-AR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })} ${unitLabel} · ${pendingUnits} un`
    : `Pendiente: ${pendingUnits} un`;

  const handleAddLot = () => {
    append({
      _key: crypto.randomUUID(),
      lotNumber: "",
      expirationDate: undefined,
      quantity: 0,
      unitQuantity: 0,
    });
  };

  return (
    <div className="space-y-3">
      {/* Pending allocation indicator */}
      <div className="flex items-center justify-between">
        <span className="font-medium text-muted-foreground text-xs">Lotes</span>
        <Badge
          className="text-xs"
          variant={isOverAllocated ? "destructive" : "secondary"}
        >
          {isOverAllocated ? "Excede la cantidad pedida" : pendingLabel}
        </Badge>
      </div>

      {fields.map((field, lotIndex) => (
        <div
          className="space-y-3 rounded-md border border-dashed bg-muted/30 p-3"
          key={field.id}
        >
          <div className="flex items-center justify-between">
            <span className="font-medium text-muted-foreground text-xs">
              Lote #{lotIndex + 1}
            </span>
            {fields.length > 1 && (
              <Button
                className="h-6 w-6 text-destructive hover:text-destructive"
                onClick={() => remove(lotIndex)}
                size="icon"
                type="button"
                variant="ghost"
              >
                <Trash size={14} />
                <span className="sr-only">Eliminar lote</span>
              </Button>
            )}
          </div>

          <div
            className={cn(
              "grid gap-3",
              isWeightBased || isCaseProduct ? "sm:grid-cols-2" : "grid-cols-1"
            )}
          >
            {isWeightBased && (
              <div className="space-y-1.5">
                <Label className="text-xs" htmlFor={`lot-unitqty-${field.id}`}>
                  Cantidad ({unitLabel})
                </Label>
                <Controller
                  control={control}
                  name={`items.${itemIndex}.lots.${lotIndex}.unitQuantity`}
                  render={({ field: f }) => (
                    <Input
                      className="h-8"
                      id={`lot-unitqty-${field.id}`}
                      min="0"
                      onBlur={f.onBlur}
                      onChange={(e) =>
                        f.onChange(Number.parseFloat(e.target.value) || 0)
                      }
                      placeholder="0.00"
                      step="0.01"
                      type="number"
                      value={f.value || ""}
                    />
                  )}
                />
              </div>
            )}

            {isCaseProduct && item.units_per_box ? (
              <Controller
                control={control}
                name={`items.${itemIndex}.lots.${lotIndex}.quantity`}
                render={({ field: f }) => {
                  const updateQuantity = (nextQuantity: number) => {
                    f.onChange(nextQuantity);
                    setValue(
                      `items.${itemIndex}.lots.${lotIndex}.unitQuantity`,
                      nextQuantity
                    );
                  };

                  return (
                    <div className="space-y-1.5">
                      <Label className="text-xs">Cajas y unidades</Label>
                      <CaseUnitQuantityFields
                        compact
                        onChange={updateQuantity}
                        totalUnits={Number(f.value) || 0}
                        unitsPerBox={item.units_per_box ?? 0}
                      />
                    </div>
                  );
                }}
              />
            ) : (
              <div className="space-y-1.5">
                <Label className="text-xs" htmlFor={`lot-qty-${field.id}`}>
                  Unidades
                </Label>
                <Controller
                  control={control}
                  name={`items.${itemIndex}.lots.${lotIndex}.quantity`}
                  render={({ field: f }) => (
                    <Input
                      className="h-8"
                      id={`lot-qty-${field.id}`}
                      min="0"
                      onBlur={f.onBlur}
                      onChange={(e) =>
                        f.onChange(Number.parseFloat(e.target.value) || 0)
                      }
                      type="number"
                      value={f.value ?? ""}
                    />
                  )}
                />
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs" htmlFor={`lot-number-${field.id}`}>
                Número de lote
              </Label>
              <Controller
                control={control}
                name={`items.${itemIndex}.lots.${lotIndex}.lotNumber`}
                render={({ field: f }) => (
                  <Input
                    className="h-8"
                    id={`lot-number-${field.id}`}
                    onBlur={f.onBlur}
                    onChange={f.onChange}
                    placeholder="Ej: L-20251201"
                    value={f.value ?? ""}
                  />
                )}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs" htmlFor={`lot-expiry-${field.id}`}>
                Fecha de vencimiento
              </Label>
              <Controller
                control={control}
                name={`items.${itemIndex}.lots.${lotIndex}.expirationDate`}
                render={({ field: f }) => (
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        className={cn(
                          "h-8 w-full justify-start text-left font-normal text-xs",
                          !f.value && "text-muted-foreground"
                        )}
                        id={`lot-expiry-${field.id}`}
                        type="button"
                        variant="outline"
                      >
                        <CalendarIcon className="mr-2 h-3.5 w-3.5" />
                        {f.value ? (
                          format(f.value, "PP", { locale: es })
                        ) : (
                          <span>Seleccionar</span>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-auto p-0">
                      <Calendar
                        initialFocus
                        locale={es}
                        mode="single"
                        onSelect={(date) => f.onChange(date)}
                        selected={f.value}
                      />
                    </PopoverContent>
                  </Popover>
                )}
              />
            </div>
          </div>
        </div>
      ))}

      <Button
        className="h-8 w-full border-dashed text-xs"
        onClick={handleAddLot}
        size="sm"
        type="button"
        variant="outline"
      >
        <PlusCircle className="mr-2 h-3.5 w-3.5" />
        Agregar lote
      </Button>
    </div>
  );
}

/** Sub-component that renders the variant matrix for a variant product. */
function ProductVariantMatrixSection({
  orderedQuantity,
  variantData,
  variantStockValues,
  onVariantStockChange,
}: {
  orderedQuantity: number;
  variantData: VariantProductData | undefined;
  variantStockValues: Record<string, Record<string, number>>;
  onVariantStockChange: (color: string, talle: string, value: number) => void;
}) {
  if (!variantData) {
    return (
      <div className="rounded-md border px-3 py-6 text-center text-muted-foreground text-sm">
        Cargando variantes...
      </div>
    );
  }

  const totalReceived = Object.values(variantStockValues).reduce(
    (sum, talles) => sum + Object.values(talles).reduce((s, qty) => s + qty, 0),
    0
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-medium text-muted-foreground text-xs">
          Stock por variante
        </span>
        <Badge className="text-xs" variant="secondary">
          {totalReceived > orderedQuantity
            ? `Excedente: ${totalReceived} / ${orderedQuantity} un`
            : `Recibido: ${totalReceived} / ${orderedQuantity} un`}
        </Badge>
      </div>
      <VariantStockMatrix
        colores={variantData.colores}
        editable={true}
        onChange={onVariantStockChange}
        stocks={variantStockValues}
        talles={variantData.talles}
      />
    </div>
  );
}

export function PurchaseReceiptItems({
  itemFields,
  control,
  setValue,
  watch,
  onToggleAll,
  onProcessSelected,
  allSelected,
  selectedCount,
  isProcessing,
  currency = "ARS",
  variantData,
  variantStockValues,
  onLoadVariantData,
  onVariantStockChange,
}: PurchaseReceiptItemsProps) {
  const items = watch("items");
  const receivableCount = items.filter((item) =>
    hasPendingPurchaseReceipt({
      newItem: item.newItem,
      quantity: item.orderedQuantity,
      unitQuantity: item.orderedUnitQuantity,
    })
  ).length;

  // Load variant data eagerly for all variant products with prefilled stocks
  useEffect(() => {
    for (const item of items) {
      if (item.has_variants) {
        onLoadVariantData(item.productId, item.variant_stocks);
      }
    }
  }, [items, onLoadVariantData]);

  function getVariantTotal(
    productStocks: Record<string, Record<string, number>>
  ): number {
    return Object.values(productStocks).reduce(
      (sum, talles) => sum + Object.values(talles).reduce((s, q) => s + q, 0),
      0
    );
  }

  function renderItemContent(
    item: ReceivedItemForm,
    idx: number
  ): React.ReactNode {
    if (!item.received) {
      return null;
    }
    if (item.has_variants) {
      return (
        <>
          <Separator />
          <ProductVariantMatrixSection
            onVariantStockChange={(color, talle, value) =>
              onVariantStockChange(item.productId, color, talle, value)
            }
            orderedQuantity={item.orderedQuantity}
            variantData={variantData[item.productId]}
            variantStockValues={variantStockValues[item.productId] ?? {}}
          />
        </>
      );
    }
    return (
      <>
        <Separator />
        <ItemLotRows
          control={control}
          item={item}
          itemIndex={idx}
          setValue={setValue}
        />
      </>
    );
  }

  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: The receipt row composes per-unit pricing, box conversion, variants and lot allocation.
  function renderItemCard(
    field: FieldArrayWithId<ReceiptFormValues, "items", "id">,
    itemIndex: number
  ) {
    const item = items[itemIndex];
    if (!item) {
      return null;
    }

    const isWeightBased = isMeasuredUnit(item.unit_of_measure);
    const isCaseProduct =
      item.unit_of_measure === "CAJA" && Boolean(item.units_per_box);
    const unitLabel = getPurchaseUnitShortLabel(item.unit_of_measure);
    const lots = item.lots ?? [];
    const unitCost = item.unitCost ?? 0;
    const productDisplay = item.product_name || item.productId;
    const assignedUnitQuantity = lots.reduce(
      (sum, lot) => sum + (lot.unitQuantity ?? 0),
      0
    );
    const totalVariantQty = item.has_variants
      ? getVariantTotal(variantStockValues[item.productId] ?? {})
      : 0;
    const effectiveQty = item.has_variants
      ? totalVariantQty
      : assignedUnitQuantity;
    const subtotal = effectiveQty * unitCost;
    const unitCostStr = `${formatCurrency(
      item.unit_of_measure === "CAJA" && item.units_per_box
        ? item.unitCost * item.units_per_box
        : item.unitCost,
      currency
    )}/${item.unit_of_measure === "CAJA" ? "caja" : unitLabel}`;
    const hasPendingQuantity = hasPendingPurchaseReceipt({
      newItem: item.newItem,
      quantity: item.orderedQuantity,
      unitQuantity: item.orderedUnitQuantity,
    });
    let orderQtyDetail = "";
    if (isCaseProduct && item.units_per_box) {
      const quantity = splitCaseUnitQuantity(
        item.orderedQuantity,
        item.units_per_box
      );
      orderQtyDetail = ` · ${quantity.boxes} caja(s) + ${quantity.units} un.`;
    } else if (isWeightBased && item.orderedUnitQuantity > 0) {
      orderQtyDetail = ` · ${item.orderedUnitQuantity.toLocaleString("es-AR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })} ${unitLabel}`;
    }

    return (
      <div
        className="space-y-4 rounded-lg border p-4 hover:bg-muted/50"
        key={field.id}
      >
        {/* Header row: checkbox + product name + summary */}
        <div className="flex items-start gap-3">
          <Controller
            control={control}
            name={`items.${itemIndex}.received`}
            render={({ field: f }) => (
              <Checkbox
                checked={hasPendingQuantity && f.value}
                className="mt-1"
                disabled={!hasPendingQuantity}
                onCheckedChange={(checked) => f.onChange(Boolean(checked))}
              />
            )}
          />
          <div className="flex-1 space-y-1">
            <p className="font-medium">{productDisplay}</p>
            <p className="text-muted-foreground text-sm">
              {hasPendingQuantity
                ? `Pendiente de recibir: ${item.orderedQuantity} unidades`
                : "Ya recibido"}
              {orderQtyDetail}
              {" · "}
              {unitCostStr}
              {" · "}
              Subtotal estimado: {formatCurrency(subtotal, currency)}
            </p>
          </div>
        </div>

        {/* Unit cost row */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label className="text-xs" htmlFor={`price-${field.id}`}>
              Precio/{item.unit_of_measure === "CAJA" ? "caja" : unitLabel} ($)
            </Label>
            <Controller
              control={control}
              name={`items.${itemIndex}.unitCost`}
              render={({ field: f }) => (
                <Input
                  className="h-9"
                  id={`price-${field.id}`}
                  min="0"
                  onBlur={f.onBlur}
                  onChange={(e) => {
                    const value = Number.parseFloat(e.target.value) || 0;
                    f.onChange(
                      item.unit_of_measure === "CAJA" && item.units_per_box
                        ? value / item.units_per_box
                        : value
                    );
                  }}
                  placeholder="0.00"
                  step="0.01"
                  type="number"
                  value={
                    item.unit_of_measure === "CAJA" && item.units_per_box
                      ? f.value * item.units_per_box || ""
                      : f.value || ""
                  }
                />
              )}
            />
          </div>
        </div>

        {/* Variant matrix or lot rows */}
        {renderItemContent(item, itemIndex)}
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="text-lg">Productos a recibir</CardTitle>
            <CardDescription>
              Marque los productos recibidos, ajuste precio y distribuya la
              cantidad entre los lotes correspondientes
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 rounded-md border px-3 py-2">
              <Checkbox
                checked={
                  allSelected ||
                  (selectedCount > 0 && selectedCount < receivableCount
                    ? "indeterminate"
                    : false)
                }
                id="select-all-items"
                onCheckedChange={(checked) => onToggleAll(Boolean(checked))}
              />
              <Label className="text-xs" htmlFor="select-all-items">
                Seleccionar todos
              </Label>
            </div>
            <Button
              disabled={isProcessing || selectedCount === 0}
              onClick={onProcessSelected}
              size="sm"
              type="button"
            >
              Procesar seleccionados ({selectedCount})
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {itemFields.map((field, itemIndex) => renderItemCard(field, itemIndex))}
      </CardContent>
    </Card>
  );
}
