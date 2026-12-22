"use client";

import { CaretUpDownIcon } from "@phosphor-icons/react";
import { Check } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
  type KardexCostSourceSelection,
  KardexInvoiceDialog,
} from "./kardex-invoice-dialog";

type Report = Awaited<ReturnType<typeof getKardexReport>>;
type ProductOption = { id: string; name: string; sku: string | null };
const formatAmount = (value: number | null) =>
  value === null
    ? "Sin costo"
    : new Intl.NumberFormat("es-AR", {
        style: "currency",
        currency: "ARS",
        maximumFractionDigits: 2,
      }).format(value);
const formatQuantity = (value: number) =>
  new Intl.NumberFormat("es-AR", { maximumFractionDigits: 6 }).format(value);
const month = new Date().toISOString().slice(0, 7);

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

export function KardexView({ orgSlug }: { orgSlug: string }) {
  const requestSequence = useRef(0);
  const [selectedProduct, setSelectedProduct] = useState<ProductOption | null>(
    null
  );
  const [productId, setProductId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [from, setFrom] = useState(`${month}-01`);
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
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
      from,
      to,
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
  }, [orgSlug, productId, warehouseId, from, to, page]);

  useEffect(() => {
    load();
  }, [load]);
  const pageCount = report ? Math.max(1, Math.ceil(report.rowCount / 100)) : 1;

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div>
        <h1 className="font-heading text-2xl">Kardex</h1>
        <p className="text-muted-foreground text-sm">
          Movimientos posteriores a la apertura, por producto y depósitos
          accesibles.
        </p>
      </div>
      <div className="grid gap-3 rounded-lg border p-4 md:grid-cols-4">
        <ProductPicker
          fallbackProduct={
            report?.product.id === productId
              ? {
                  id: report.product.id,
                  name: report.product.name,
                  sku: report.product.sku,
                }
              : null
          }
          onSelect={(product) => {
            setProductId(product.id);
            setSelectedProduct(product);
            setWarehouseId("");
            setReport(null);
            setPage(1);
          }}
          orgSlug={orgSlug}
          productId={productId}
          selectedProduct={selectedProduct}
        />
        <label className="space-y-1 text-sm" htmlFor="kardex-from-date">
          Desde
          <Input
            id="kardex-from-date"
            onChange={(event) => {
              setFrom(event.target.value);
              setPage(1);
            }}
            type="date"
            value={from}
          />
        </label>
        <label className="space-y-1 text-sm" htmlFor="kardex-to-date">
          Hasta
          <Input
            id="kardex-to-date"
            onChange={(event) => {
              setTo(event.target.value);
              setPage(1);
            }}
            type="date"
            value={to}
          />
        </label>
      </div>
      {report ? (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <p className="font-medium">
              {report.product.name} · método oficial: {report.method}
            </p>
            <label className="space-y-1 text-sm">
              Depósito
              <select
                className="block h-9 rounded-md border bg-background px-2"
                onChange={(event) => {
                  setWarehouseId(event.target.value);
                  setPage(1);
                }}
                value={warehouseId}
              >
                <option value="">Todos los accesibles</option>
                {report.warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {report.incomplete ? (
            <p className="rounded-lg border border-amber-500 p-3 text-sm">
              Hay movimientos sin costo verificable. Las cantidades se muestran;
              los saldos monetarios no son una valorización completa.
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-4">
            <Metric
              quantity={report.opening.quantity}
              title="Saldo inicial"
              value={report.opening.value}
            />
            <Metric
              quantity={report.totals.quantityIn}
              title="Entradas"
              value={report.incomplete ? null : report.totals.valueIn}
            />
            <Metric
              quantity={report.totals.quantityOut}
              title="Salidas"
              value={report.incomplete ? null : report.totals.valueOut}
            />
            <Metric
              quantity={report.ending.quantity}
              title="Saldo final"
              value={report.ending.value}
            />
          </div>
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
                    "Valor",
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
          <section className="space-y-2">
            <h2 className="font-semibold">Costos de apertura y recepción</h2>
            <p className="text-muted-foreground text-sm">
              Cada renglón recibido conserva su costo; el saldo de apertura se
              concilia manualmente. Si la factura todavía no está registrada,
              cargala primero en{" "}
              <Link
                className="underline"
                href={`/org/${orgSlug}/compras/facturas-proveedor`}
              >
                Facturas de proveedor
              </Link>
              .
            </p>
            <div className="divide-y rounded-lg border">
              {report.lots
                .filter(
                  (lot) => !warehouseId || lot.warehouseId === warehouseId
                )
                .map((lot) => (
                  <div className="space-y-3 p-3 text-sm" key={lot.id}>
                    <p className="font-medium">
                      {lot.name} · {lot.warehouseName} ·{" "}
                      {formatQuantity(lot.quantity)} {report.product.unit}
                    </p>
                    {lot.openingQuantity > 0 ? (
                      <KardexCostEntry
                        canReconcile={report.canReconcile}
                        label={`Apertura · ${formatQuantity(lot.openingQuantity)} ${report.product.unit}`}
                        onReconcile={() =>
                          setSelectedCost({
                            lot,
                            source: {
                              type: "OPENING",
                              receiptItemId: null,
                              quantity: lot.openingQuantity,
                              purchaseOrderId: lot.openingCost.purchaseOrderId,
                              snapshotId: lot.openingCost.snapshotId,
                              confirmedAt: lot.openingCost.confirmedAt,
                              allocations: [],
                            },
                          })
                        }
                        reconciled={lot.openingCost.reconciled}
                        source={lot.openingCost.source}
                        unitCost={lot.openingCost.unitCost}
                      />
                    ) : null}
                    {lot.receipts.map((receipt) => (
                      <KardexCostEntry
                        canReconcile={report.canReconcile}
                        key={receipt.receiptItemId}
                        label={`Recepción ${receipt.purchaseLabel} · ${formatQuantity(receipt.receivedQuantity)} ${report.product.unit}`}
                        onReconcile={() =>
                          setSelectedCost({
                            lot,
                            source: {
                              type: "RECEIPT",
                              receiptItemId: receipt.receiptItemId,
                              quantity: receipt.receivedQuantity,
                              purchaseOrderId: receipt.purchaseOrderId,
                              snapshotId: receipt.snapshotId,
                              confirmedAt: receipt.confirmedAt,
                              allocations: [],
                            },
                          })
                        }
                        reconciled={receipt.reconciled}
                        source={receipt.source}
                        unitCost={receipt.unitCost}
                      />
                    ))}
                  </div>
                ))}
            </div>
          </section>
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
  source: string;
  unitCost: number | null;
  reconciled: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
      <div>
        {label}
        <span className="block text-muted-foreground">
          {reconciled ? "Conciliado" : "Sin conciliar"} · {source} ·{" "}
          {formatAmount(unitCost)}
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
  report,
  row,
  warehouseId,
}: {
  report: Report;
  row: Report["rows"][number];
  warehouseId: string;
}) {
  const quantity = warehouseId
    ? row.warehouseBalanceQuantity
    : row.balanceQuantity;
  const value = warehouseId ? row.warehouseBalanceValue : row.balanceValue;
  const warehouse = report.warehouses.find(
    (item) => item.id === row.warehouseId
  );
  const lot = report.lots.find((item) => item.id === row.lotId);
  return (
    <tr className="border-t">
      <td className="px-3 py-2">
        {new Date(row.date).toLocaleString("es-AR")}
      </td>
      <td className="px-3 py-2">
        {row.kind}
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
        {report.incomplete ? "—" : formatAmount(value)}
      </td>
      <td className="px-3 py-2">
        {row.costSource}
        {row.estimated ? " · estimado" : ""}
      </td>
    </tr>
  );
}

function Metric({
  title,
  quantity,
  value,
}: {
  title: string;
  quantity: number;
  value: number | null;
}) {
  return (
    <div className="rounded-lg border p-3 text-sm">
      <p className="text-muted-foreground">{title}</p>
      <p className="font-semibold tabular-nums">{formatQuantity(quantity)}</p>
      <p className="tabular-nums">{formatAmount(value)}</p>
    </div>
  );
}
