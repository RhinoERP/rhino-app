"use client";

import { ClockClockwise } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { usePermissions } from "@/components/auth/permissions-provider";
import { CaseUnitQuantityFields } from "@/components/products/case-unit-quantity-fields";
import { ManualAdjustmentCostFields } from "@/components/stock/manual-adjustment-cost-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDateOnly } from "@/lib/format";
import { formatDateTime } from "@/lib/utils";
import {
  createProductLotAction,
  createStockMovementAction,
} from "@/modules/inventory/actions/stock.actions";
import { useInventoryWarehouse } from "@/modules/inventory/hooks/use-inventory-warehouse";
import { useStockMovementsByVariant } from "@/modules/inventory/hooks/use-stock-movements-by-variant";
import {
  type ManualCostBasis,
  manualCostBoxSize,
  parseManualAdjustmentCost,
} from "@/modules/inventory/kardex/manual-adjustment-cost";
import type { ProductVariantRow } from "@/modules/inventory/service/inventory.service";
import type {
  Product,
  ProductLotWithStatus,
  StockMovementDisplayType,
  StockMovementType,
  StockMovementWithLot,
} from "@/modules/inventory/types";
import { InventoryWarehouseSelector } from "./inventory-warehouse-selector";

const leadingZerosRegex = /^0+/;

type StockMovementsCardProps = {
  kardexEnabled: boolean;
  lots: ProductLotWithStatus[];
  movements: StockMovementWithLot[];
  orgSlug: string;
  productId: string;
  product: Product;
  variants: ProductVariantRow[];
};

const movementLabels: Record<
  StockMovementDisplayType,
  { label: string; className: string; prefix: string }
> = {
  INBOUND: {
    label: "Ingreso",
    className: "bg-emerald-500/10 text-emerald-500 border-emerald-500/40",
    prefix: "+",
  },
  OUTBOUND: {
    label: "Salida",
    className: "bg-red-500/10 text-red-500 border-red-500/40",
    prefix: "-",
  },
  POS_SALE: {
    label: "Venta POS",
    className: "bg-red-500/10 text-red-500 border-red-500/40",
    prefix: "-",
  },
  ADJUSTMENT: {
    label: "Ajuste",
    className: "bg-blue-500/10 text-blue-500 border-blue-500/40",
    prefix: "±",
  },
  TRANSFER: {
    label: "Transferencia",
    className: "bg-blue-500/10 text-blue-500 border-blue-500/40",
    prefix: "⇄",
  },
};

const sourceLabels = {
  MANUAL: "Manual",
  IMPORT: "Importación",
  PURCHASE: "Compra",
  SALE: "Venta",
  POS: "POS",
  ORDER: "Pedido",
  RETURN: "Devolución",
  SYSTEM: "Sistema",
} as const;

function getMovementLotLabel(
  lot: ProductLotWithStatus,
  variants: ProductVariantRow[]
): string {
  const variant = variants.find((row) => row.id === lot.product_variant_id);
  return [
    lot.lot_number,
    variant ? `${variant.talle} / ${variant.color}` : null,
    lot.expiration_date ? formatDateOnly(lot.expiration_date) : "Sin fecha",
    lot.id,
  ]
    .filter(Boolean)
    .join(" · ");
}

const formatChange = (
  previous: number | null | undefined,
  next: number | null | undefined
) => {
  if (previous == null || next == null) {
    return "—";
  }
  const delta = next - previous;
  const deltaLabel = `${delta >= 0 ? "+" : ""}${delta.toLocaleString("es-AR")}`;
  return `${previous.toLocaleString("es-AR")} → ${next.toLocaleString("es-AR")} (${deltaLabel})`;
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: UI composition with multiple states
export function StockMovementsCard({
  kardexEnabled,
  lots,
  movements,
  orgSlug,
  productId,
  product,
  variants,
}: StockMovementsCardProps) {
  const router = useRouter();
  const { can } = usePermissions();
  const canManageInventory = can("inventory.manage");
  const [open, setOpen] = useState(false);
  const warehouse = useInventoryWarehouse(orgSlug, open);
  const warehouseLots = useMemo(
    () => lots.filter((lot) => lot.warehouse_id === warehouse.warehouseId),
    [lots, warehouse.warehouseId]
  );
  const [selectedLotId, setSelectedLotId] = useState<string>(lots[0]?.id ?? "");
  const [type, setType] = useState<StockMovementType>("INBOUND");
  const [quantity, setQuantity] = useState("");
  const [caseAdjustmentDirection, setCaseAdjustmentDirection] =
    useState("increase");
  const [unitQuantity, setUnitQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [manualCost, setManualCost] = useState("");
  const [manualCostReason, setManualCostReason] = useState("");
  const [manualCostBasis, setManualCostBasis] =
    useState<ManualCostBasis>("box");
  const [inboundLotNumber, setInboundLotNumber] = useState("");
  const [inboundExpiration, setInboundExpiration] = useState("");
  const [noExpiry, setNoExpiry] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedMovement, setSelectedMovement] =
    useState<StockMovementWithLot | null>(null);
  const [viewAllOpen, setViewAllOpen] = useState(false);
  const [selectedVariantFilter, setSelectedVariantFilter] =
    useState<string>("all");
  const isWeightBased =
    product.unit_of_measure === "KG" || product.unit_of_measure === "LT";
  const tracksUnits = isWeightBased && Boolean(product.tracks_stock_units);
  const isCaseProduct = product.unit_of_measure === "CAJA";
  const boxSize = manualCostBoxSize(product);
  const costBasis = boxSize === null ? "unit" : manualCostBasis;
  const showManualCost =
    kardexEnabled &&
    type === "ADJUSTMENT" &&
    Number(quantity) > 0 &&
    !(isCaseProduct && caseAdjustmentDirection === "decrease");
  let quantityLabel = "Cantidad";
  if (product.unit_of_measure === "CAJA") {
    quantityLabel = "Cantidad (unidades individuales)";
  } else if (isWeightBased) {
    quantityLabel =
      product.unit_of_measure === "KG" ? "Cantidad (kg)" : "Cantidad (lt)";
  }
  let stockDetailLabel = "Stock";
  if (product.unit_of_measure === "CAJA") {
    stockDetailLabel = "Stock (unidades individuales)";
  } else if (isWeightBased) {
    stockDetailLabel =
      product.unit_of_measure === "KG" ? "Stock (kg)" : "Stock (lt)";
  }

  useEffect(() => {
    setSelectedLotId((current) =>
      warehouseLots.some((lot) => lot.id === current)
        ? current
        : (warehouseLots[0]?.id ?? "")
    );
  }, [warehouseLots]);

  const createsLot = type === "INBOUND" && !product.has_variants;
  const canCreateMovement =
    Boolean(warehouse.warehouseId) && (createsLot || warehouseLots.length > 0);

  const normalizeNumericInput = (value: string) => {
    const cleaned = value.replace(",", ".");
    if (
      cleaned.length > 1 &&
      cleaned.startsWith("0") &&
      !cleaned.startsWith("0.")
    ) {
      const trimmed = cleaned.replace(leadingZerosRegex, "");
      return trimmed === "" ? "0" : trimmed;
    }
    return cleaned;
  };

  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: branching for validation is easier to read inline
  const handleSubmit = () => {
    setError(null);
    if (!warehouse.warehouseId) {
      setError("Seleccioná el depósito del movimiento");
      return;
    }
    const parsedQuantity = Number.parseFloat(quantity);
    const normalizedQuantity =
      Number.isFinite(parsedQuantity) &&
      (type === "ADJUSTMENT" || parsedQuantity >= 0)
        ? parsedQuantity
        : 0;
    const parsedUnitQuantity = Number.parseFloat(unitQuantity);
    const normalizedUnitQuantity =
      Number.isFinite(parsedUnitQuantity) &&
      (type === "ADJUSTMENT" || parsedUnitQuantity >= 0)
        ? parsedUnitQuantity
        : 0;
    const hasUnitQuantityInput = unitQuantity.trim() !== "";
    const digitsOnly = (quantity || "").replace(/\D/g, "");
    const unitDigitsOnly = (unitQuantity || "").replace(/\D/g, "");

    if (digitsOnly.length > 8) {
      setError("La cantidad no puede superar 8 dígitos");
      return;
    }

    if (!(createsLot || selectedLotId)) {
      setError("Selecciona un lote para registrar el movimiento");
      return;
    }

    let expirationToUse: string | null = null;

    if (createsLot) {
      if (!inboundLotNumber.trim()) {
        setError("Ingresa el número de lote");
        return;
      }

      if (noExpiry) {
        expirationToUse = null;
      } else {
        if (!inboundExpiration) {
          setError("Selecciona la fecha de vencimiento o marca sin fecha");
          return;
        }

        const parsedDate = new Date(inboundExpiration);
        const year = parsedDate.getFullYear();
        if (Number.isNaN(parsedDate.getTime()) || year < 1900 || year > 2100) {
          setError("La fecha de vencimiento no es válida");
          return;
        }

        expirationToUse = inboundExpiration;
      }

      if (normalizedQuantity <= 0) {
        setError("La cantidad debe ser mayor a 0 para un ingreso");
        return;
      }

      if (
        tracksUnits &&
        (!hasUnitQuantityInput || normalizedUnitQuantity <= 0)
      ) {
        setError("Las unidades deben ser mayores a 0 para un ingreso");
        return;
      }
    }

    if (tracksUnits && unitDigitsOnly.length > 8) {
      setError("Las unidades no pueden superar 8 dígitos");
      return;
    }

    if (
      type === "ADJUSTMENT" &&
      normalizedQuantity === 0 &&
      (!tracksUnits || normalizedUnitQuantity === 0)
    ) {
      setError("La cantidad del ajuste no puede ser 0");
      return;
    }

    if (
      tracksUnits &&
      type === "OUTBOUND" &&
      (!hasUnitQuantityInput || normalizedUnitQuantity <= 0)
    ) {
      setError("Ingresa las unidades para registrar la salida");
      return;
    }

    let unitQuantityForPayload: number | null | undefined;
    if (tracksUnits) {
      unitQuantityForPayload = hasUnitQuantityInput
        ? normalizedUnitQuantity
        : null;
    }
    const quantityForPayload =
      isCaseProduct &&
      type === "ADJUSTMENT" &&
      caseAdjustmentDirection === "decrease"
        ? -normalizedQuantity
        : normalizedQuantity;
    const cost =
      showManualCost && manualCost.trim()
        ? parseManualAdjustmentCost(manualCost, manualCostReason, costBasis)
        : null;
    if (cost && !cost.success) {
      setError(
        "Ingresá un costo en ARS de hasta cuatro decimales y su motivo o referencia."
      );
      return;
    }

    // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: async branching kept together
    startTransition(async () => {
      if (createsLot) {
        const lotResult = await createProductLotAction({
          orgSlug,
          warehouseId: warehouse.warehouseId,
          productId,
          lotNumber: inboundLotNumber,
          expirationDate: expirationToUse,
          quantity: 0,
          unitQuantity: tracksUnits ? 0 : undefined,
        });

        if (!(lotResult.success && lotResult.lotId)) {
          setError(lotResult.error || "No se pudo crear el lote");
          return;
        }

        const movementResult = await createStockMovementAction({
          orgSlug,
          warehouseId: warehouse.warehouseId,
          productId,
          lotId: lotResult.lotId,
          type,
          quantity: quantityForPayload,
          unitQuantity: unitQuantityForPayload,
          reason,
        });

        if (!movementResult.success) {
          setError(
            movementResult.error || "No se pudo registrar el movimiento"
          );
          return;
        }
      } else {
        const result = await createStockMovementAction({
          orgSlug,
          warehouseId: warehouse.warehouseId,
          productId,
          lotId: selectedLotId,
          manualCost: cost?.data,
          type,
          quantity: quantityForPayload,
          unitQuantity: unitQuantityForPayload,
          reason,
        });

        if (!result.success) {
          setError(result.error || "No se pudo registrar el movimiento");
          return;
        }
      }

      setOpen(false);
      setQuantity("0");
      setCaseAdjustmentDirection("increase");
      setUnitQuantity("");
      setReason("");
      setManualCost("");
      setManualCostReason("");
      setManualCostBasis("box");
      setInboundLotNumber("");
      setInboundExpiration("");
      setNoExpiry(false);
      router.refresh();
    });
  };

  const getLotLabel = useMemo(
    () =>
      lots.reduce<Record<string, string>>((acc, lot) => {
        acc[lot.id] = lot.lot_number;
        return acc;
      }, {}),
    [lots]
  );

  const enrichMovementsWithUnits = useCallback(
    (movementsToEnrich: StockMovementWithLot[]): StockMovementWithLot[] => {
      if (!tracksUnits) {
        return movementsToEnrich;
      }

      const lotUnits = new Map<string, number>();
      for (const lot of lots) {
        lotUnits.set(lot.id, lot.unit_quantity_available ?? 0);
      }

      return movementsToEnrich.map((movement) => {
        const currentUnits = lotUnits.get(movement.lot_id);
        if (currentUnits == null || movement.unit_quantity == null) {
          return {
            ...movement,
            unit_new_stock: null,
            unit_previous_stock: null,
          };
        }

        const unitNewStock = currentUnits;
        const unitPreviousStock = unitNewStock - movement.unit_quantity;
        lotUnits.set(movement.lot_id, unitPreviousStock);

        return {
          ...movement,
          unit_new_stock: unitNewStock,
          unit_previous_stock: unitPreviousStock,
        };
      });
    },
    [lots, tracksUnits]
  );

  const enrichedMovements = useMemo(
    () => enrichMovementsWithUnits(movements),
    [enrichMovementsWithUnits, movements]
  );

  const variantOptions = useMemo(
    () =>
      variants
        .map((variant) => ({
          key: `${variant.talle}__${variant.color}`,
          label: `${variant.color} · ${variant.talle}`,
        }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [variants]
  );

  const getLotDisplay = useCallback(
    (movement: StockMovementWithLot): string => {
      if (movement.talle && movement.color) {
        return `${movement.color} · ${movement.talle}`;
      }
      return getLotLabel[movement.lot_id] || movement.lot_number;
    },
    [getLotLabel]
  );

  const selectedVariant = useMemo(() => {
    if (selectedVariantFilter === "all") {
      return null;
    }
    return (
      variants.find(
        (variant) =>
          `${variant.talle}__${variant.color}` === selectedVariantFilter
      ) ?? null
    );
  }, [selectedVariantFilter, variants]);

  const hasVariantFilter =
    product.has_variants && selectedVariantFilter !== "all";

  const { data: variantMovements, isPending: variantMovementsPending } =
    useStockMovementsByVariant(
      orgSlug,
      productId,
      selectedVariant?.id ?? null,
      hasVariantFilter
    );

  const movementsLoading = hasVariantFilter && variantMovementsPending;

  const filteredMovements = useMemo(() => {
    if (!hasVariantFilter) {
      return enrichedMovements;
    }
    return enrichMovementsWithUnits(variantMovements ?? []);
  }, [
    enrichMovementsWithUnits,
    enrichedMovements,
    hasVariantFilter,
    variantMovements,
  ]);

  const visibleMovements =
    filteredMovements && filteredMovements.length > 10
      ? filteredMovements.slice(0, 10)
      : filteredMovements;

  if (!canManageInventory) {
    return null;
  }

  return (
    <>
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row items-start justify-between gap-4 border-b">
          <div className="space-y-1">
            <CardTitle className="text-base">Movimientos</CardTitle>
            <CardDescription>
              {product.has_variants
                ? "Historial de stock. Ajustá el stock desde la grilla de variantes."
                : "Historial y ajustes de stock"}
            </CardDescription>
            {product.has_variants && variantOptions.length > 1 && (
              <div className="pt-1">
                <Select
                  onValueChange={(value) => setSelectedVariantFilter(value)}
                  value={selectedVariantFilter}
                >
                  <SelectTrigger className="h-7 w-auto min-w-[180px] text-xs">
                    <SelectValue placeholder="Todas las variantes" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas las variantes</SelectItem>
                    {variantOptions.map((opt) => (
                      <SelectItem key={opt.key} value={opt.key}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              onClick={() => setViewAllOpen(true)}
              size="sm"
              variant="ghost"
            >
              Ver todos
            </Button>
            {canManageInventory && !product.has_variants ? (
              <Dialog
                onOpenChange={(value) => {
                  setOpen(value);
                  if (!value) {
                    setError(null);
                    setQuantity("");
                    setUnitQuantity("");
                    setReason("");
                    setInboundLotNumber("");
                    setInboundExpiration("");
                    setNoExpiry(false);
                  }
                }}
                open={open}
              >
                <DialogTrigger asChild>
                  <Button
                    disabled={!canCreateMovement}
                    size="sm"
                    variant="outline"
                  >
                    <ClockClockwise className="mr-2 h-4 w-4" />
                    Registrar movimiento
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-[520px]">
                  <DialogHeader>
                    <DialogTitle>Registrar movimiento</DialogTitle>
                    <DialogDescription>
                      Ajusta el stock del producto seleccionando el lote, tipo y
                      cantidad.
                    </DialogDescription>
                  </DialogHeader>

                  <InventoryWarehouseSelector
                    control={warehouse.form.control}
                    disabled={isPending}
                    error={warehouse.query.isError}
                    isLoading={warehouse.query.isPending}
                    warehouses={warehouse.query.data}
                  />

                  {!createsLot && warehouseLots.length === 0 ? (
                    <div className="rounded-md bg-muted p-4 text-muted-foreground text-sm">
                      No hay lotes en el depósito elegido. Para variantes,
                      ingresá el saldo inicial desde su grilla.
                    </div>
                  ) : (
                    <div className="space-y-4 py-2">
                      <div className="grid gap-2 sm:grid-cols-2 sm:gap-4">
                        {createsLot ? (
                          <div className="grid gap-2">
                            <Label>Lote</Label>
                            <Input
                              autoFocus
                              disabled={isPending}
                              onChange={(event) =>
                                setInboundLotNumber(event.target.value)
                              }
                              placeholder="Ej: LOT-001"
                              value={inboundLotNumber}
                            />
                          </div>
                        ) : (
                          <div className="grid gap-2">
                            <Label>Lote</Label>
                            <Select
                              disabled={isPending}
                              onValueChange={(value) => setSelectedLotId(value)}
                              value={selectedLotId}
                            >
                              <SelectTrigger className="w-full">
                                <SelectValue placeholder="Seleccionar lote" />
                              </SelectTrigger>
                              <SelectContent>
                                {warehouseLots.map((lot) => (
                                  <SelectItem key={lot.id} value={lot.id}>
                                    {getMovementLotLabel(lot, variants)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}

                        <div className="grid gap-2">
                          <Label>Tipo</Label>
                          <Select
                            disabled={isPending}
                            onValueChange={(value) =>
                              setType(value as StockMovementType)
                            }
                            value={type}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="INBOUND">Ingreso</SelectItem>
                              <SelectItem value="OUTBOUND">Salida</SelectItem>
                              <SelectItem value="ADJUSTMENT">Ajuste</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      {createsLot && (
                        <div className="grid gap-2 sm:grid-cols-2 sm:gap-4">
                          <div className="grid gap-2">
                            <Label>Vencimiento</Label>
                            <Input
                              disabled={isPending || noExpiry}
                              onChange={(event) =>
                                setInboundExpiration(event.target.value)
                              }
                              type="date"
                              value={inboundExpiration}
                            />
                          </div>
                          <div className="flex items-center gap-2 pt-6">
                            <Checkbox
                              checked={noExpiry}
                              disabled={isPending}
                              id="no-expiry"
                              onCheckedChange={(checked) => {
                                setNoExpiry(Boolean(checked));
                                if (checked) {
                                  setInboundExpiration("");
                                }
                              }}
                            />
                            <Label
                              className="text-muted-foreground text-sm"
                              htmlFor="no-expiry"
                            >
                              Sin fecha de vencimiento
                            </Label>
                          </div>
                        </div>
                      )}

                      <div className="grid gap-2 sm:grid-cols-2 sm:gap-4">
                        <div
                          className={
                            isCaseProduct
                              ? "grid gap-2 sm:col-span-2"
                              : "grid gap-2"
                          }
                        >
                          {isCaseProduct ? (
                            <>
                              <CaseUnitQuantityFields
                                disabled={isPending}
                                onChange={(total) => setQuantity(String(total))}
                                totalUnits={Number(quantity) || 0}
                                unitsPerBox={product.units_per_box ?? 0}
                              />
                              <p className="text-muted-foreground text-xs">
                                {product.units_per_box} unidades por caja.
                              </p>
                            </>
                          ) : (
                            <>
                              <Label>{quantityLabel}</Label>
                              <Input
                                disabled={isPending}
                                inputMode={
                                  product.unit_of_measure === "CAJA"
                                    ? "numeric"
                                    : "decimal"
                                }
                                maxLength={12}
                                onChange={(event) =>
                                  setQuantity(
                                    normalizeNumericInput(event.target.value)
                                  )
                                }
                                onFocus={(event) => event.target.select()}
                                step={
                                  product.unit_of_measure === "CAJA"
                                    ? "1"
                                    : "0.01"
                                }
                                value={quantity}
                              />
                            </>
                          )}
                        </div>

                        {isCaseProduct && type === "ADJUSTMENT" && (
                          <div className="grid gap-2">
                            <Label>Sentido del ajuste</Label>
                            <Select
                              disabled={isPending}
                              onValueChange={setCaseAdjustmentDirection}
                              value={caseAdjustmentDirection}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="increase">
                                  Agregar al stock
                                </SelectItem>
                                <SelectItem value="decrease">
                                  Quitar del stock
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        )}

                        {tracksUnits ? (
                          <div className="grid gap-2">
                            <Label>Unidades</Label>
                            <Input
                              disabled={isPending}
                              inputMode="decimal"
                              maxLength={12}
                              onChange={(event) =>
                                setUnitQuantity(
                                  normalizeNumericInput(event.target.value)
                                )
                              }
                              onFocus={(event) => event.target.select()}
                              step="1"
                              value={unitQuantity}
                            />
                          </div>
                        ) : (
                          <div className="grid gap-2">
                            <Label>Motivo (opcional)</Label>
                            <Input
                              disabled={isPending}
                              onChange={(event) =>
                                setReason(event.target.value)
                              }
                              placeholder="Ajuste de inventario..."
                              value={reason}
                            />
                          </div>
                        )}
                      </div>

                      {tracksUnits && (
                        <div className="grid gap-2">
                          <Label>Motivo (opcional)</Label>
                          <Input
                            disabled={isPending}
                            onChange={(event) => setReason(event.target.value)}
                            placeholder="Ajuste de inventario..."
                            value={reason}
                          />
                        </div>
                      )}

                      {showManualCost && (
                        <ManualAdjustmentCostFields
                          basis={costBasis}
                          boxSize={boxSize}
                          cost={manualCost}
                          disabled={isPending}
                          onBasisChange={(next) => {
                            setManualCostBasis(next);
                            setManualCost("");
                            setError(null);
                          }}
                          onCostChange={setManualCost}
                          onReasonChange={setManualCostReason}
                          optional
                          reason={manualCostReason}
                          stockUnit={product.unit_of_measure}
                        />
                      )}

                      {error && (
                        <div className="rounded-md bg-destructive/10 px-3 py-2 text-destructive text-sm">
                          {error}
                        </div>
                      )}
                    </div>
                  )}

                  <DialogFooter>
                    <Button
                      disabled={isPending}
                      onClick={() => {
                        setOpen(false);
                        setError(null);
                        setQuantity("");
                        setUnitQuantity("");
                        setReason("");
                        setManualCost("");
                        setManualCostReason("");
                        setManualCostBasis("box");
                        setInboundLotNumber("");
                        setInboundExpiration("");
                        setNoExpiry(false);
                      }}
                      type="button"
                      variant="outline"
                    >
                      Cancelar
                    </Button>
                    <Button
                      disabled={isPending || !canCreateMovement}
                      onClick={handleSubmit}
                      type="button"
                    >
                      {isPending ? "Guardando..." : "Guardar"}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Lote</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="text-right">
                  {isWeightBased ? stockDetailLabel : quantityLabel}
                </TableHead>
                {tracksUnits && (
                  <TableHead className="text-right">Unidades</TableHead>
                )}
                <TableHead>Realizado por</TableHead>
                <TableHead>Motivo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {movementsLoading && (
                <TableRow>
                  <TableCell
                    className="py-10 text-center text-muted-foreground"
                    colSpan={tracksUnits ? 7 : 6}
                  >
                    Cargando movimientos…
                  </TableCell>
                </TableRow>
              )}
              {!movementsLoading && visibleMovements.length === 0 && (
                <TableRow>
                  <TableCell
                    className="py-10 text-center text-muted-foreground"
                    colSpan={tracksUnits ? 7 : 6}
                  >
                    Aún no hay movimientos registrados para este producto.
                  </TableCell>
                </TableRow>
              )}
              {!movementsLoading &&
                visibleMovements.length > 0 &&
                visibleMovements.map((movement) => {
                  const meta = movementLabels[movement.type];
                  const baseChange = formatChange(
                    movement.previous_stock,
                    movement.new_stock
                  );
                  const unitChange = formatChange(
                    movement.unit_previous_stock,
                    movement.unit_new_stock
                  );

                  return (
                    <TableRow
                      className="cursor-pointer hover:bg-muted/50"
                      key={movement.id}
                      onClick={() => {
                        setSelectedMovement(movement);
                        setDetailOpen(true);
                      }}
                    >
                      <TableCell className="text-muted-foreground text-sm">
                        {formatDateTime(movement.created_at)}
                      </TableCell>
                      <TableCell className="font-medium">
                        {getLotDisplay(movement)}
                      </TableCell>
                      <TableCell>
                        <Badge className={meta.className} variant="secondary">
                          {meta.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right text-sm tabular-nums">
                        {baseChange}
                      </TableCell>
                      {tracksUnits && (
                        <TableCell className="text-right text-sm tabular-nums">
                          {unitChange}
                        </TableCell>
                      )}
                      <TableCell className="text-muted-foreground text-sm">
                        {movement.created_by_name ??
                          sourceLabels[movement.source]}
                      </TableCell>
                      <TableCell className="max-w-[280px] truncate text-muted-foreground text-sm">
                        {movement.reason || "—"}
                      </TableCell>
                    </TableRow>
                  );
                })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog onOpenChange={setViewAllOpen} open={viewAllOpen}>
        <DialogContent className="max-h-[80vh] overflow-hidden sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>Movimientos</DialogTitle>
            <DialogDescription>
              Historial completo de movimientos del producto.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Lote</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead className="text-right">
                    {isWeightBased ? stockDetailLabel : quantityLabel}
                  </TableHead>
                  {tracksUnits && (
                    <TableHead className="text-right">Unidades</TableHead>
                  )}
                  <TableHead>Realizado por</TableHead>
                  <TableHead>Motivo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movementsLoading && (
                  <TableRow>
                    <TableCell
                      className="py-10 text-center text-muted-foreground"
                      colSpan={tracksUnits ? 7 : 6}
                    >
                      Cargando movimientos…
                    </TableCell>
                  </TableRow>
                )}
                {!movementsLoading && filteredMovements.length === 0 && (
                  <TableRow>
                    <TableCell
                      className="py-10 text-center text-muted-foreground"
                      colSpan={tracksUnits ? 7 : 6}
                    >
                      Aún no hay movimientos registrados para este producto.
                    </TableCell>
                  </TableRow>
                )}
                {!movementsLoading &&
                  filteredMovements.length > 0 &&
                  filteredMovements.map((movement) => {
                    const meta = movementLabels[movement.type];
                    const baseChange = formatChange(
                      movement.previous_stock,
                      movement.new_stock
                    );
                    const unitChange = formatChange(
                      movement.unit_previous_stock,
                      movement.unit_new_stock
                    );
                    return (
                      <TableRow key={`${movement.id}-full`}>
                        <TableCell className="text-muted-foreground text-sm">
                          {formatDateTime(movement.created_at)}
                        </TableCell>
                        <TableCell className="font-medium">
                          {getLotDisplay(movement)}
                        </TableCell>
                        <TableCell>
                          <Badge className={meta.className} variant="secondary">
                            {meta.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right text-sm tabular-nums">
                          {baseChange}
                        </TableCell>
                        {tracksUnits && (
                          <TableCell className="text-right text-sm tabular-nums">
                            {unitChange}
                          </TableCell>
                        )}
                        <TableCell className="text-muted-foreground text-sm">
                          {movement.created_by_name ??
                            sourceLabels[movement.source]}
                        </TableCell>
                        <TableCell className="max-w-[360px] truncate text-muted-foreground text-sm">
                          {movement.reason || "—"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
              </TableBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog onOpenChange={setDetailOpen} open={detailOpen}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Detalle del movimiento</DialogTitle>
            <DialogDescription>
              Información del movimiento seleccionado.
            </DialogDescription>
          </DialogHeader>

          {selectedMovement ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="space-y-1">
                  <p className="text-muted-foreground">Fecha</p>
                  <p className="font-medium">
                    {formatDateTime(selectedMovement.created_at)}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-muted-foreground">Tipo</p>
                  <Badge
                    className={movementLabels[selectedMovement.type].className}
                    variant="secondary"
                  >
                    {movementLabels[selectedMovement.type].label}
                  </Badge>
                </div>
                <div className="space-y-1">
                  <p className="text-muted-foreground">Lote</p>
                  <p className="font-medium">
                    {getLotDisplay(selectedMovement)}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-muted-foreground">{stockDetailLabel}</p>
                  <p className="font-medium tabular-nums">
                    {formatChange(
                      selectedMovement.previous_stock,
                      selectedMovement.new_stock
                    )}
                  </p>
                </div>
                {tracksUnits ? (
                  <div className="space-y-1">
                    <p className="text-muted-foreground">Unidades</p>
                    <p className="font-medium tabular-nums">
                      {formatChange(
                        selectedMovement.unit_previous_stock,
                        selectedMovement.unit_new_stock
                      )}
                    </p>
                  </div>
                ) : null}
                <div className="space-y-1">
                  <p className="text-muted-foreground">Origen</p>
                  <p className="font-medium">
                    {sourceLabels[selectedMovement.source]}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-muted-foreground">Realizado por</p>
                  <p className="font-medium">
                    {selectedMovement.created_by_name ?? "Sistema"}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-muted-foreground text-sm">Motivo</p>
                <div className="rounded-md border bg-muted/30 p-3 text-sm">
                  {selectedMovement.reason ? (
                    <p className="whitespace-pre-wrap break-words break-all leading-relaxed">
                      {selectedMovement.reason}
                    </p>
                  ) : (
                    <p className="text-muted-foreground">Sin motivo</p>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">
              Selecciona un movimiento para ver el detalle.
            </p>
          )}

          <DialogFooter>
            <Button
              onClick={() => setDetailOpen(false)}
              type="button"
              variant="outline"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
