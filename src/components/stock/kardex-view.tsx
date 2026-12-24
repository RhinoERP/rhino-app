"use client";

import {
  CaretDownIcon,
  CaretUpDownIcon,
  FilePdfIcon,
  FileXlsIcon,
} from "@phosphor-icons/react";
import { Check } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  getKardexAction,
  searchKardexProductsAction,
} from "@/modules/inventory/kardex/kardex.actions";
import type { getKardexReport } from "@/modules/inventory/kardex/kardex.service";
import {
  formatKardexAmount as formatAmount,
  formatKardexSubtotal,
  KARDEX_METHOD_LABELS,
  KARDEX_SOURCE_LABELS,
  kardexMovementLabel,
  PENDING_VALUATION,
} from "@/modules/inventory/kardex/kardex-labels";
import { KardexAdjustmentCostDialog } from "./kardex-adjustment-cost-dialog";
import {
  type KardexCostSourceSelection,
  KardexInvoiceDialog,
} from "./kardex-invoice-dialog";

type Report = Awaited<ReturnType<typeof getKardexReport>>;
type ProductOption = { id: string; name: string; sku: string | null };
type DateRange = { from: string; to: string };

const AR_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires",
});
const DAY_MS = 86_400_000;

function todayInArgentina(): string {
  return AR_DAY.format(new Date());
}

function shiftDay(day: string, amount: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + amount * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

function rangeForPreset(key: string): DateRange {
  const today = todayInArgentina();
  if (key === "mes") {
    return { from: `${today.slice(0, 7)}-01`, to: today };
  }
  if (key === "mes-pasado") {
    const last = shiftDay(`${today.slice(0, 7)}-01`, -1);
    return { from: `${last.slice(0, 7)}-01`, to: last };
  }
  if (key === "90-dias") {
    return { from: shiftDay(today, -89), to: today };
  }
  return { from: `${today.slice(0, 4)}-01-01`, to: today };
}

const DATE_PRESETS = [
  { key: "mes", label: "Este mes" },
  { key: "mes-pasado", label: "Mes pasado" },
  { key: "90-dias", label: "90 días" },
  { key: "anio", label: "Este año" },
] as const;

const formatQuantity = (value: number) =>
  new Intl.NumberFormat("es-AR", { maximumFractionDigits: 6 }).format(value);

async function fetchKardexProductOptions(
  orgSlug: string,
  search: string
): Promise<ProductOption[]> {
  const result = await searchKardexProductsAction(orgSlug, search);
  if (!result.success) {
    throw new Error(result.error);
  }
  return result.products;
}

function KardexToolbar({
  orgSlug,
  range,
  activePreset,
  productId,
  selectedProduct,
  warehouseId,
  report,
  loading,
  onPreset,
  onRangeChange,
  onProductSelect,
  onWarehouseSelect,
  onExport,
}: {
  orgSlug: string;
  range: DateRange;
  activePreset: string;
  productId: string;
  selectedProduct: ProductOption | null;
  warehouseId: string;
  report: Report | null;
  loading: boolean;
  onPreset: (key: string) => void;
  onRangeChange: (range: DateRange) => void;
  onProductSelect: (product: ProductOption) => void;
  onWarehouseSelect: (warehouseId: string) => void;
  onExport: (format: "xlsx" | "pdf") => void;
}) {
  const fallbackProduct =
    report?.product.id === productId
      ? {
          id: report.product.id,
          name: report.product.name,
          sku: report.product.sku,
        }
      : null;
  return (
    <div className="space-y-3 rounded-xl border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1">
          {DATE_PRESETS.map((preset) => (
            <Button
              className={
                activePreset === preset.key ? "border-primary bg-primary/5" : ""
              }
              key={preset.key}
              onClick={() => onPreset(preset.key)}
              size="sm"
              variant="outline"
            >
              {preset.label}
            </Button>
          ))}
        </div>
        <Input
          aria-label="Desde"
          className="w-40"
          max={range.to}
          onChange={(event) =>
            onRangeChange({ ...range, from: event.target.value })
          }
          type="date"
          value={range.from}
        />
        <span className="text-muted-foreground text-sm">a</span>
        <Input
          aria-label="Hasta"
          className="w-40"
          min={range.from}
          onChange={(event) =>
            onRangeChange({ ...range, to: event.target.value })
          }
          type="date"
          value={range.to}
        />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <ProductPicker
          fallbackProduct={fallbackProduct}
          onSelect={onProductSelect}
          orgSlug={orgSlug}
          productId={productId}
          selectedProduct={selectedProduct}
        />
        {report && report.warehouses.length > 1 ? (
          <label className="space-y-1 text-sm" htmlFor="kardex-warehouse">
            <span className="sr-only">Depósito</span>
            <select
              className="h-10 rounded-md border bg-background px-3 text-sm"
              id="kardex-warehouse"
              onChange={(event) => onWarehouseSelect(event.target.value)}
              value={warehouseId}
            >
              <option value="">Todos los depósitos</option>
              {report.warehouses.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {report ? (
          <span className="flex h-10 items-center rounded-md border px-3 text-muted-foreground text-sm">
            {KARDEX_METHOD_LABELS[report.method]}
          </span>
        ) : null}
        <div className="ml-auto flex gap-2">
          <Button
            disabled={!report || loading}
            onClick={() => onExport("xlsx")}
            size="sm"
            variant="outline"
          >
            <FileXlsIcon /> Excel
          </Button>
          <Button
            disabled={!report || loading}
            onClick={() => onExport("pdf")}
            size="sm"
            variant="outline"
          >
            <FilePdfIcon /> PDF
          </Button>
        </div>
      </div>
    </div>
  );
}

function KardexReconciliationPanel({
  orgSlug,
  report,
  warehouseId,
  onSelectSource,
}: {
  orgSlug: string;
  report: Report;
  warehouseId: string;
  onSelectSource: (
    lot: Report["lots"][number],
    source: KardexCostSourceSelection
  ) => void;
}) {
  const lots = report.lots.filter(
    (lot) =>
      (!warehouseId || lot.warehouseId === warehouseId) &&
      (lot.openingQuantity > 0 || lot.receipts.length > 0)
  );
  if (!lots.length) {
    return null;
  }
  const pending = lots.reduce(
    (count, lot) =>
      count +
      (lot.openingQuantity > 0 &&
      !lot.historicalOpening &&
      !lot.openingCost.reconciled
        ? 1
        : 0) +
      lot.receipts.filter((receipt) => !receipt.reconciled).length,
    0
  );
  return (
    <Collapsible className="rounded-xl border">
      <CollapsibleTrigger asChild>
        <Button
          className="h-auto w-full justify-between rounded-xl px-4 py-3"
          variant="ghost"
        >
          <span className="text-left">
            <span className="block font-semibold">Conciliaciones de costo</span>
            <span className="block text-muted-foreground text-xs">
              {pending
                ? `Facturas por revisar: ${pending}`
                : "Detalle de apertura y recepciones"}
            </span>
          </span>
          <CaretDownIcon className="size-4 shrink-0" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-2 border-t p-3">
        <p className="text-muted-foreground text-sm">
          Conciliá cada recepción con su factura de proveedor. Si todavía no
          está registrada, cargala en{" "}
          <Link
            className="underline"
            href={`/org/${orgSlug}/compras/facturas-proveedor`}
          >
            Facturas de proveedor
          </Link>
          .
        </p>
        {lots.map((lot) => (
          <KardexLotCosts
            canReconcile={report.canReconcile}
            key={lot.id}
            lot={lot}
            onSelectSource={(source) => onSelectSource(lot, source)}
            unit={report.product.unit}
          />
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function KardexView({ orgSlug }: { orgSlug: string }) {
  const requestSequence = useRef(0);
  const [selectedProduct, setSelectedProduct] = useState<ProductOption | null>(
    null
  );
  const [productId, setProductId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [range, setRange] = useState<DateRange>(() => rangeForPreset("mes"));
  const [activePreset, setActivePreset] = useState("mes");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [selectedCost, setSelectedCost] = useState<{
    lot: Report["lots"][number];
    source: KardexCostSourceSelection;
  } | null>(null);

  const load = useCallback(async () => {
    if (!productId) {
      return;
    }
    requestSequence.current += 1;
    const sequence = requestSequence.current;
    setLoading(true);
    const result = await getKardexAction(orgSlug, {
      productId,
      warehouseId: warehouseId || null,
      from: range.from,
      to: range.to,
      page,
    });
    if (sequence !== requestSequence.current) {
      return;
    }
    setLoading(false);
    if (result.success) {
      setReport(result.report);
    } else {
      setReport(null);
      toast.error(result.error);
    }
  }, [orgSlug, productId, warehouseId, range, page]);

  useEffect(() => {
    load();
  }, [load]);
  const pageCount = report ? Math.max(1, Math.ceil(report.rowCount / 100)) : 1;
  const downloadKardex = (format: "xlsx" | "pdf") => {
    const params = new URLSearchParams({
      productId,
      from: range.from,
      to: range.to,
      format,
    });
    if (warehouseId) {
      params.set("warehouseId", warehouseId);
    }
    window.location.assign(`/org/${orgSlug}/stock/kardex/export?${params}`);
  };

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div>
        <h1 className="font-heading text-2xl">Kardex</h1>
        <p className="text-muted-foreground text-sm">
          Historial de stock y costos por producto y depósito.
        </p>
      </div>
      <KardexToolbar
        activePreset={activePreset}
        loading={loading}
        onExport={downloadKardex}
        onPreset={(key) => {
          setRange(rangeForPreset(key));
          setActivePreset(key);
          setPage(1);
          setReport(null);
        }}
        onProductSelect={(product) => {
          setProductId(product.id);
          setSelectedProduct(product);
          setWarehouseId("");
          setReport(null);
          setPage(1);
        }}
        onRangeChange={(nextRange) => {
          setRange(nextRange);
          setActivePreset("");
          setPage(1);
          setReport(null);
        }}
        onWarehouseSelect={(id) => {
          setWarehouseId(id);
          setPage(1);
        }}
        orgSlug={orgSlug}
        productId={productId}
        range={range}
        report={report}
        selectedProduct={selectedProduct}
        warehouseId={warehouseId}
      />
      {report ? (
        <>
          <KardexSummary report={report} />
          {report.rowCount === 0 ? (
            <p className="rounded-xl border p-6 text-center text-muted-foreground text-sm">
              Sin movimientos en el período. Saldo:{" "}
              {formatQuantity(report.ending.quantity)} {report.product.unit}
              {report.ending.value === null
                ? ` · ${PENDING_VALUATION.toLocaleLowerCase("es-AR")}`
                : ` por ${formatAmount(report.ending.value)}`}
              .
            </p>
          ) : (
            <>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full whitespace-nowrap text-sm">
                  <thead className="bg-muted text-left">
                    <tr>
                      {[
                        "Fecha",
                        "Movimiento",
                        "Depósito",
                        "Lote",
                        "Entrada",
                        "Salida",
                        "Costo/u",
                        "Saldo",
                        "Valor del saldo",
                        "Fuente",
                      ].map((heading) => (
                        <th className="px-3 py-2" key={heading}>
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map((row) => (
                      <KardexTableRow
                        key={row.id}
                        onCostSaved={load}
                        orgSlug={orgSlug}
                        report={report}
                        row={row}
                        warehouseId={warehouseId}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center gap-3 text-sm">
                <Button
                  disabled={loading || page <= 1}
                  onClick={() => setPage(page - 1)}
                  variant="outline"
                >
                  Anterior
                </Button>
                Página {page} de {pageCount} · {report.rowCount} movimientos
                <Button
                  disabled={loading || page >= pageCount}
                  onClick={() => setPage(page + 1)}
                  variant="outline"
                >
                  Siguiente
                </Button>
              </div>
            </>
          )}
          <KardexReconciliationPanel
            onSelectSource={(lot, source) => setSelectedCost({ lot, source })}
            orgSlug={orgSlug}
            report={report}
            warehouseId={warehouseId}
          />
        </>
      ) : (
        <p className="text-muted-foreground text-sm">
          {loading
            ? "Consultando Kardex…"
            : "Elegí un producto para consultar sus movimientos."}
        </p>
      )}
      {selectedCost ? (
        <KardexInvoiceDialog
          lot={{
            id: selectedCost.lot.id,
            name: selectedCost.lot.name,
            quantity: selectedCost.source.quantity,
          }}
          onClose={() => setSelectedCost(null)}
          onSaved={() => {
            setSelectedCost(null);
            load();
          }}
          orgSlug={orgSlug}
          source={selectedCost.source}
        />
      ) : null}
    </div>
  );
}

function ProductPicker({
  orgSlug,
  productId,
  selectedProduct,
  fallbackProduct,
  onSelect,
}: {
  orgSlug: string;
  productId: string;
  selectedProduct: ProductOption | null;
  fallbackProduct: ProductOption | null;
  onSelect: (product: ProductOption) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open) {
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    setProducts([]);
    const timer = setTimeout(() => {
      const request = fetchKardexProductOptions(orgSlug, search);
      request
        .then((options) => {
          if (active) {
            setProducts(options);
          }
        })
        .catch((error: unknown) => {
          if (active) {
            toast.error(
              error instanceof Error
                ? error.message
                : "No se pudo buscar el producto"
            );
          }
        })
        .finally(() => {
          if (active) {
            setSearching(false);
          }
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, orgSlug, search]);

  const currentProduct = selectedProduct ?? fallbackProduct;
  const triggerLabel = currentProduct
    ? [currentProduct.name, currentProduct.sku].filter(Boolean).join(" · ")
    : "Buscar producto por nombre o SKU…";
  let commandContent = (
    <CommandEmpty>No se encontraron productos.</CommandEmpty>
  );
  if (searching) {
    commandContent = <CommandEmpty>Buscando productos…</CommandEmpty>;
  } else if (products.length > 0) {
    commandContent = (
      <CommandGroup>
        {products.map((product) => (
          <CommandItem
            key={product.id}
            keywords={[product.name, product.sku ?? ""]}
            onSelect={() => {
              onSelect(product);
              setSearch("");
              setOpen(false);
            }}
            value={product.id}
          >
            <Check
              className={cn(
                "size-4 shrink-0",
                productId === product.id ? "opacity-100" : "opacity-0"
              )}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{product.name}</span>
              {product.sku ? (
                <span className="block truncate text-muted-foreground text-xs">
                  SKU {product.sku}
                </span>
              ) : null}
            </span>
          </CommandItem>
        ))}
      </CommandGroup>
    );
  }

  return (
    <div className="space-y-1 text-sm">
      <label className="font-medium" htmlFor="kardex-product-picker">
        Producto
      </label>
      <Popover onOpenChange={setOpen} open={open}>
        <PopoverTrigger asChild>
          <Button
            aria-expanded={open}
            className="w-full justify-between"
            id="kardex-product-picker"
            role="combobox"
            variant="outline"
          >
            <span className="truncate">{triggerLabel}</span>
            <CaretUpDownIcon className="ml-2 size-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-(--radix-popover-trigger-width) p-0"
        >
          <Command shouldFilter={false}>
            <CommandInput
              onValueChange={setSearch}
              placeholder="Buscar producto por nombre o SKU…"
              value={search}
            />
            <CommandList>{commandContent}</CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

function KardexLotCosts({
  canReconcile,
  lot,
  onSelectSource,
  unit,
}: {
  canReconcile: boolean;
  lot: Report["lots"][number];
  onSelectSource: (source: KardexCostSourceSelection) => void;
  unit: string;
}) {
  const openingCount = lot.openingQuantity > 0 ? 1 : 0;
  const sourceCount = openingCount + lot.receipts.length;
  const pendingCount =
    (lot.openingQuantity > 0 &&
    !lot.historicalOpening &&
    !lot.openingCost.reconciled
      ? 1
      : 0) + lot.receipts.filter((receipt) => !receipt.reconciled).length;
  return (
    <Collapsible className="rounded-lg border">
      <CollapsibleTrigger asChild>
        <Button
          className="h-auto w-full justify-between px-3 py-2"
          variant="ghost"
        >
          <span className="min-w-0 text-left">
            <span className="block truncate font-medium">
              {lot.name} · {lot.warehouseName} · {formatQuantity(lot.quantity)}{" "}
              {unit}
            </span>
            <span className="block text-muted-foreground text-xs">
              {sourceCount} {sourceCount === 1 ? "fuente" : "fuentes"}
              {pendingCount ? ` · Facturas por revisar: ${pendingCount}` : ""}
            </span>
          </span>
          <CaretDownIcon className="size-4 shrink-0" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="divide-y border-t px-3">
        {lot.openingQuantity > 0 ? (
          <KardexCostEntry
            canReconcile={canReconcile && !lot.historicalOpening}
            label={`${lot.historicalOpening ? "Saldo anterior al primer movimiento" : "Apertura"} · ${formatQuantity(lot.openingQuantity)} ${unit}`}
            onReconcile={() =>
              onSelectSource({
                type: "OPENING",
                receiptItemId: null,
                quantity: lot.openingQuantity,
                purchaseOrderId: lot.openingCost.purchaseOrderId,
                snapshotId: lot.openingCost.snapshotId,
                confirmedAt: lot.openingCost.confirmedAt,
                allocations: [],
              })
            }
            reconciled={lot.openingCost.reconciled}
            source={lot.openingCost.source}
            unitCost={lot.openingCost.unitCost}
          />
        ) : null}
        {lot.receipts.map((receipt) => (
          <KardexCostEntry
            canReconcile={canReconcile}
            key={receipt.receiptItemId}
            label={`Recepción ${receipt.purchaseLabel} · ${formatQuantity(receipt.receivedQuantity)} ${unit}`}
            onReconcile={() =>
              onSelectSource({
                type: "RECEIPT",
                receiptItemId: receipt.receiptItemId,
                quantity: receipt.receivedQuantity,
                purchaseOrderId: receipt.purchaseOrderId,
                snapshotId: receipt.snapshotId,
                confirmedAt: receipt.confirmedAt,
                allocations: [],
              })
            }
            reconciled={receipt.reconciled}
            source={receipt.source}
            unitCost={receipt.unitCost}
          />
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

function KardexCostEntry({
  canReconcile,
  label,
  onReconcile,
  source,
  unitCost,
  reconciled,
}: {
  canReconcile: boolean;
  label: string;
  onReconcile: () => void;
  source: keyof typeof KARDEX_SOURCE_LABELS;
  unitCost: number | null;
  reconciled: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
      <div>
        {label}
        <span className="block text-muted-foreground">
          {unitCost === null
            ? formatAmount(null)
            : `${KARDEX_SOURCE_LABELS[source]} · ${formatAmount(unitCost)}`}
        </span>
      </div>
      {canReconcile ? (
        <Button onClick={onReconcile} size="sm" variant="outline">
          {reconciled ? "Corregir factura" : "Conciliar factura"}
        </Button>
      ) : null}
    </div>
  );
}

function KardexTableRow({
  onCostSaved,
  orgSlug,
  report,
  row,
  warehouseId,
}: {
  onCostSaved: () => void;
  orgSlug: string;
  report: Report;
  row: Report["rows"][number];
  warehouseId: string;
}) {
  const quantity = warehouseId
    ? row.warehouseBalanceQuantity
    : row.balanceQuantity;
  const warehouse = report.warehouses.find(
    (item) => item.id === row.warehouseId
  );
  const lot = report.lots.find((item) => item.id === row.lotId);
  return (
    <tr className="border-t">
      <td className="px-3 py-2">
        {new Date(row.date).toLocaleString("es-AR", {
          timeZone: "America/Argentina/Buenos_Aires",
        })}
      </td>
      <td className="px-3 py-2">
        {kardexMovementLabel(row.kind)}
        <span
          className="block max-w-48 truncate text-muted-foreground text-xs"
          title={row.document ?? ""}
        >
          {row.document}
        </span>
      </td>
      <td className="px-3 py-2">{warehouse?.name ?? "Depósito"}</td>
      <td className="px-3 py-2">{lot?.name ?? row.lotId}</td>
      <td className="px-3 py-2">{formatQuantity(row.quantityIn)}</td>
      <td className="px-3 py-2">{formatQuantity(row.quantityOut)}</td>
      <td className="px-3 py-2">
        {row.costSource === "SIN_COSTO" ? "—" : formatAmount(row.unitCost)}
      </td>
      <td className="px-3 py-2">{formatQuantity(quantity)}</td>
      <td className="px-3 py-2">
        {row.visibleBalanceValue === null
          ? "—"
          : formatAmount(row.visibleBalanceValue)}
      </td>
      <td className="px-3 py-2">
        {row.costSource === "SIN_COSTO" ? (
          <span title={PENDING_VALUATION}>
            <span aria-hidden="true">—</span>
            <span className="sr-only">{PENDING_VALUATION}</span>
          </span>
        ) : (
          KARDEX_SOURCE_LABELS[row.costSource]
        )}
        {row.manualAdjustment && (
          <div>
            <KardexAdjustmentCostDialog
              current={row.manualAdjustment.current}
              lot={lot?.name ?? row.lotId}
              movementId={row.id}
              onSaved={onCostSaved}
              orgSlug={orgSlug}
              stockUnit={report.product.unit}
            />
          </div>
        )}
      </td>
    </tr>
  );
}

function KardexSummary({ report }: { report: Report }) {
  const { product, opening, totals, ending, incomplete } = report;
  const details = [product.sku, product.category, product.supplier]
    .filter(Boolean)
    .join(" · ");
  const metrics = [
    {
      title: "Saldo inicial",
      quantity: opening.quantity,
      note: formatAmount(opening.value),
    },
    {
      title: "Entradas",
      quantity: totals.quantityIn,
      note: formatKardexSubtotal(totals.valueIn, totals.pendingIn),
    },
    {
      title: "Salidas (costo)",
      quantity: totals.quantityOut,
      note: formatKardexSubtotal(totals.valueOut, totals.pendingOut),
    },
    {
      title: "Saldo final",
      quantity: ending.quantity,
      note: formatAmount(ending.value),
    },
  ];
  let averageLabel = formatAmount(report.averageUnitCost);
  if (ending.quantity <= 0) {
    averageLabel = "—";
  }
  return (
    <>
      <div>
        <p className="font-semibold text-lg">{product.name}</p>
        {details && <p className="text-muted-foreground text-sm">{details}</p>}
      </div>
      {incomplete && (
        <p className="rounded-lg border border-amber-500 p-3 text-sm">
          {report.historyDiscrepancy
            ? "Los movimientos registrados no coinciden con la foto de stock de activación. Las cantidades provienen del historial y la valorización queda incompleta."
            : "Parte del saldo o de los movimientos no tiene un costo verificable. Los importes marcados como parciales suman solo los movimientos valorizados."}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {metrics.map(({ title, quantity, note }) => (
          <Metric
            key={title}
            note={note}
            primary={`${formatQuantity(quantity)} ${product.unit}`}
            title={title}
          />
        ))}
        <Metric
          note={`Por ${product.unit.toLocaleLowerCase("es-AR")} del saldo final`}
          primary={averageLabel}
          title="Costo unitario promedio"
        />
      </div>
    </>
  );
}

function Metric({
  title,
  primary,
  note,
}: {
  title: string;
  primary: string;
  note: string;
}) {
  return (
    <div className="rounded-xl border bg-card p-4 text-sm">
      <p className="text-muted-foreground">{title}</p>
      <p className="mt-1 font-semibold text-lg tabular-nums">{primary}</p>
      <p className="text-muted-foreground tabular-nums">{note}</p>
    </div>
  );
}
