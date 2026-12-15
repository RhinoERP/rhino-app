"use client";

import { MagnifyingGlassIcon, PlusIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCurrency } from "@/lib/format";
import { useCarriers } from "@/modules/carriers/hooks/use-carriers";
import { generateRemittanceNumber } from "@/modules/organizations/actions/generate-remittance-number.action";
import { getRemittanceSettings } from "@/modules/organizations/actions/get-remittance-settings.action";
import { useRouteSheetPdf } from "@/modules/route-sheets/hooks/use-route-sheet-pdf";
import { useRouteSheets } from "@/modules/route-sheets/hooks/use-route-sheets";
import { useRouteSheetMutations } from "@/modules/route-sheets/hooks/use-route-sheets-mutations";
import { routeSheetsQueryKey } from "@/modules/route-sheets/queries/query-keys";
import { needsRouteSheetInvoice } from "@/modules/route-sheets/route-sheet-invoicing";
import type {
  RouteSheetSale,
  RouteSheetWithSales,
} from "@/modules/route-sheets/types";
import { dispatchSaleAction } from "@/modules/sales/actions/dispatch-sale.action";
import { RouteSheetHeader } from "./route-sheet-header";
import { RouteSheetInvoiceDialog } from "./route-sheet-invoice-dialog";
import { RouteSheetInvoicePrint } from "./route-sheet-invoice-print";
import { RouteSheetSaleRow } from "./route-sheet-sale-row";

type RouteSheetCarrierGroupProps = {
  canIssueInvoices?: boolean;
  canManage: boolean;
  canRead: boolean;
  orgSlug: string;
  routeSheet: RouteSheetWithSales;
};

type AddSalesDialogProps = {
  orgSlug: string;
  routeSheet: RouteSheetWithSales;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRequestDispatchConfirm: (payload: {
    saleIds: string[];
    remittances: Record<string, string>;
    siteIds: Record<string, string>;
  }) => void;
};

function uniqueFilterOptions(values: (string | null | undefined)[]): {
  value: string;
  label: string;
}[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))]
    .sort((a, b) => a.localeCompare(b))
    .map((value) => ({ value, label: value }));
}

type SaleFilter = {
  search: string;
  city: string;
  deliveryCity: string;
  province: string;
  carrierId: string;
  dateFrom: string;
  dateTo: string;
};

function makeSaleFilter(filter: SaleFilter) {
  const normSearch = filter.search.trim().toLowerCase();
  return (sale: RouteSheetSale): boolean => {
    const matchesSearch =
      !normSearch ||
      sale.customer_name.toLowerCase().includes(normSearch) ||
      String(sale.sale_number ?? "").includes(normSearch);
    const matchesCity = !filter.city || sale.customer_city === filter.city;
    const matchesDeliveryCity =
      !filter.deliveryCity ||
      sale.customer_delivery_city === filter.deliveryCity;
    const matchesProvince =
      !filter.province || sale.customer_province === filter.province;
    const matchesCarrier =
      !filter.carrierId || sale.preferred_carrier_id === filter.carrierId;
    const matchesFrom =
      !filter.dateFrom ||
      Boolean(sale.sale_date && sale.sale_date >= filter.dateFrom);
    const matchesTo =
      !filter.dateTo ||
      Boolean(sale.sale_date && sale.sale_date <= filter.dateTo);
    return (
      matchesSearch &&
      matchesCity &&
      matchesDeliveryCity &&
      matchesProvince &&
      matchesCarrier &&
      matchesFrom &&
      matchesTo
    );
  };
}

function makeRemittanceMap(
  selected: RouteSheetSale[],
  remittances: Record<string, string>
): Record<string, string> {
  const remitMap: Record<string, string> = {};
  for (const sale of selected) {
    if (sale.status === "CONFIRMED" && remittances[sale.id]?.trim()) {
      remitMap[sale.id] = remittances[sale.id].trim();
    }
  }
  return remitMap;
}

function validateSelection(
  selected: RouteSheetSale[],
  remittances: Record<string, string>,
  siteIds: Record<string, string>
): string | null {
  if (selected.length === 0) {
    return "Seleccioná al menos una venta";
  }
  const missing = selected.find(
    (sale) => sale.status === "CONFIRMED" && !remittances[sale.id]?.trim()
  );
  if (missing) {
    return "Completá el número de remito de las ventas seleccionadas";
  }
  if (selected.some((sale) => !siteIds[sale.id])) {
    return "Elegí una sucursal para cada entrega";
  }
  return null;
}

function AddSalesDialog({
  orgSlug,
  routeSheet,
  open,
  onOpenChange,
  onRequestDispatchConfirm,
}: AddSalesDialogProps) {
  const { data } = useRouteSheets(orgSlug);
  const { addSales } = useRouteSheetMutations(orgSlug);
  const { data: carriers = [] } = useCarriers(orgSlug);
  const availableSales = data?.availableSales ?? [];

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [remittances, setRemittances] = useState<Record<string, string>>({});
  const [siteIds, setSiteIds] = useState<Record<string, string>>({});
  const [autoEnabled, setAutoEnabled] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [city, setCity] = useState<string>("");
  const [deliveryCity, setDeliveryCity] = useState<string>("");
  const [province, setProvince] = useState<string>("");
  const [carrierId, setCarrierId] = useState<string>("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const hasActiveFilters =
    Boolean(search.trim()) ||
    Boolean(city) ||
    Boolean(deliveryCity) ||
    Boolean(province) ||
    Boolean(carrierId) ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const clearFilters = useCallback(() => {
    setSearch("");
    setCity("");
    setDeliveryCity("");
    setProvince("");
    setCarrierId("");
    setDateFrom("");
    setDateTo("");
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }
    setSelectedIds(new Set());
    setRemittances({});
    setSiteIds({});
    setErrorMessage(null);
    clearFilters();
    getRemittanceSettings(orgSlug).then((settings) => {
      setAutoEnabled(Boolean(settings.success && settings.data?.autoEnabled));
    });
  }, [open, orgSlug, clearFilters]);

  const cityOptions = useMemo(
    () => uniqueFilterOptions(availableSales.map((s) => s.customer_city)),
    [availableSales]
  );

  const deliveryCityOptions = useMemo(
    () =>
      uniqueFilterOptions(availableSales.map((s) => s.customer_delivery_city)),
    [availableSales]
  );

  const provinceOptions = useMemo(
    () => uniqueFilterOptions(availableSales.map((s) => s.customer_province)),
    [availableSales]
  );

  const filteredSales = useMemo(
    () =>
      availableSales.filter(
        makeSaleFilter({
          search,
          city,
          deliveryCity,
          province,
          carrierId,
          dateFrom,
          dateTo,
        })
      ),
    [
      availableSales,
      search,
      city,
      deliveryCity,
      province,
      carrierId,
      dateFrom,
      dateTo,
    ]
  );

  const toggleSale = (sale: RouteSheetSale) => {
    const isAdding = !selectedIds.has(sale.id);

    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(sale.id)) {
        next.delete(sale.id);
      } else {
        next.add(sale.id);
      }
      return next;
    });

    if (
      isAdding &&
      sale.status === "CONFIRMED" &&
      autoEnabled &&
      !remittances[sale.id]?.trim()
    ) {
      generateRemittanceNumber(orgSlug).then((result) => {
        const number = result.number;
        if (result.success && number) {
          setRemittances((current) => ({ ...current, [sale.id]: number }));
        }
      });
    }
  };

  const updateRemittance = (saleId: string, value: string) => {
    setRemittances((prev) => ({ ...prev, [saleId]: value }));
  };

  const handleSubmit = async () => {
    setErrorMessage(null);
    const selected = availableSales.filter((sale) => selectedIds.has(sale.id));
    const selectionError = validateSelection(selected, remittances, siteIds);
    if (selectionError) {
      setErrorMessage(selectionError);
      return;
    }

    const remitMap = makeRemittanceMap(selected, remittances);

    if (routeSheet.status === "IN_PROGRESS") {
      onRequestDispatchConfirm({
        saleIds: selected.map((sale) => sale.id),
        remittances: remitMap,
        siteIds: Object.fromEntries(
          selected.map((sale) => [sale.id, siteIds[sale.id]])
        ),
      });
      return;
    }

    setIsPending(true);
    try {
      await addSales.mutateAsync({
        routeSheetId: routeSheet.id,
        saleIds: selected.map((sale) => sale.id),
        remittances: remitMap,
        siteIds: Object.fromEntries(
          selected.map((sale) => [sale.id, siteIds[sale.id]])
        ),
      });
      onOpenChange(false);
    } catch (error) {
      // Some sales may have been assigned; clear the stale selection after the
      // mutation refetches the sheet instead of submitting the same batch again.
      onOpenChange(false);
      toast.error(
        error instanceof Error
          ? error.message
          : "Error al agregar las ventas a la hoja de ruta",
        { duration: 10_000 }
      );
    } finally {
      setIsPending(false);
    }
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-3xl overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Agregar ventas a la hoja de ruta</DialogTitle>
          <DialogDescription>
            Seleccioná las ventas confirmadas que viajan con{" "}
            {routeSheet.carrier?.name ?? "el transporte"}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {routeSheet.status === "IN_PROGRESS" && (
            <div className="rounded-md bg-amber-100/70 p-3 text-amber-800 text-sm">
              Esta hoja ya fue comenzada. Las ventas que agregues se despacharán
              inmediatamente al confirmar.
            </div>
          )}

          <div className="space-y-3 rounded-md border p-3">
            <div className="relative">
              <MagnifyingGlassIcon className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9"
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por cliente o número de venta..."
                value={search}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <label
                  className="font-medium text-muted-foreground text-xs"
                  htmlFor="rs-filter-city"
                >
                  Ciudad
                </label>
                <Select
                  onValueChange={(value) =>
                    setCity(value === "__all__" ? "" : value)
                  }
                  value={city}
                >
                  <SelectTrigger className="w-full min-w-0" id="rs-filter-city">
                    <SelectValue
                      className="min-w-0 truncate"
                      placeholder="Todas"
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Todas</SelectItem>
                    {cityOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label
                  className="font-medium text-muted-foreground text-xs"
                  htmlFor="rs-filter-delivery-city"
                >
                  Ciudad de entrega
                </label>
                <Select
                  onValueChange={(value) =>
                    setDeliveryCity(value === "__all__" ? "" : value)
                  }
                  value={deliveryCity}
                >
                  <SelectTrigger
                    className="w-full min-w-0"
                    id="rs-filter-delivery-city"
                  >
                    <SelectValue
                      className="min-w-0 truncate"
                      placeholder="Todas"
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Todas</SelectItem>
                    {deliveryCityOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label
                  className="font-medium text-muted-foreground text-xs"
                  htmlFor="rs-filter-province"
                >
                  Provincia
                </label>
                <Select
                  onValueChange={(value) =>
                    setProvince(value === "__all__" ? "" : value)
                  }
                  value={province}
                >
                  <SelectTrigger
                    className="w-full min-w-0"
                    id="rs-filter-province"
                  >
                    <SelectValue
                      className="min-w-0 truncate"
                      placeholder="Todas"
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Todas</SelectItem>
                    {provinceOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label
                  className="font-medium text-muted-foreground text-xs"
                  htmlFor="rs-filter-carrier"
                >
                  Transporte
                </label>
                <Select
                  onValueChange={(value) =>
                    setCarrierId(value === "__all__" ? "" : value)
                  }
                  value={carrierId}
                >
                  <SelectTrigger
                    className="w-full min-w-0"
                    id="rs-filter-carrier"
                  >
                    <SelectValue
                      className="min-w-0 truncate"
                      placeholder="Todos"
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Todos</SelectItem>
                    {carriers.map((carrier) => (
                      <SelectItem key={carrier.id} value={carrier.id}>
                        {carrier.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label
                  className="font-medium text-muted-foreground text-xs"
                  htmlFor="rs-filter-date-from"
                >
                  Desde
                </label>
                <Input
                  id="rs-filter-date-from"
                  onChange={(e) => setDateFrom(e.target.value)}
                  type="date"
                  value={dateFrom}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  className="font-medium text-muted-foreground text-xs"
                  htmlFor="rs-filter-date-to"
                >
                  Hasta
                </label>
                <Input
                  id="rs-filter-date-to"
                  onChange={(e) => setDateTo(e.target.value)}
                  type="date"
                  value={dateTo}
                />
              </div>
            </div>

            {hasActiveFilters && (
              <div className="flex items-center justify-end">
                <Button
                  onClick={clearFilters}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Limpiar filtros
                </Button>
              </div>
            )}
          </div>

          {filteredSales.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No hay ventas que coincidan con los filtros.
            </p>
          ) : (
            <div className="max-h-[46dvh] space-y-2 overflow-y-auto pr-1 sm:max-h-72">
              {filteredSales.map((sale) => (
                <div
                  className="flex flex-wrap items-center gap-3 rounded-md border px-3 py-2"
                  key={sale.id}
                >
                  <Checkbox
                    checked={selectedIds.has(sale.id)}
                    onCheckedChange={() => toggleSale(sale)}
                  />
                  <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-sm">
                        #{sale.sale_number ?? "—"}
                      </span>
                      <Badge variant="secondary">Confirmada</Badge>
                    </div>
                    <p className="truncate text-muted-foreground text-sm">
                      {sale.customer_name}
                    </p>
                    {selectedIds.has(sale.id) && (
                      <select
                        aria-label={`Sucursal de entrega para venta ${sale.sale_number ?? sale.id}`}
                        className="mt-2 w-full rounded-md border bg-background p-2 text-sm"
                        onChange={(event) =>
                          setSiteIds((current) => ({
                            ...current,
                            [sale.id]: event.target.value,
                          }))
                        }
                        value={siteIds[sale.id] ?? ""}
                      >
                        <option value="">Elegí dónde entregar</option>
                        {(data?.sites ?? [])
                          .filter(
                            (site) =>
                              site.customerId === sale.customer_id &&
                              Boolean(site.address.trim() && site.city.trim())
                          )
                          .map((site) => (
                            <option key={site.id} value={site.id}>
                              {site.name} · {site.address}, {site.city}
                            </option>
                          ))}
                      </select>
                    )}
                  </div>

                  <span className="shrink-0 font-medium text-sm tabular-nums">
                    {formatCurrency(sale.total_amount)}
                  </span>

                  <div className="w-full shrink-0 sm:w-36">
                    <Input
                      onChange={(ev) =>
                        updateRemittance(sale.id, ev.target.value)
                      }
                      placeholder="N° de remito"
                      value={remittances[sale.id] ?? ""}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {errorMessage && (
            <div className="rounded-md bg-destructive/10 p-3 text-destructive text-sm">
              {errorMessage}
            </div>
          )}
        </div>

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            className="w-full sm:w-auto"
            disabled={isPending}
            onClick={() => onOpenChange(false)}
            variant="outline"
          >
            Cancelar
          </Button>
          <Button
            className="w-full sm:w-auto"
            disabled={isPending || filteredSales.length === 0}
            onClick={handleSubmit}
          >
            {isPending ? "Agregando..." : "Agregar ventas"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RouteSheetCarrierGroup({
  canIssueInvoices = false,
  canManage,
  canRead,
  orgSlug,
  routeSheet,
}: RouteSheetCarrierGroupProps) {
  const { updateStatus, addSales, removeSale, deleteRouteSheet } =
    useRouteSheetMutations(orgSlug);
  const queryClient = useQueryClient();
  const { downloadRouteSheet, isDownloading } = useRouteSheetPdf({ orgSlug });
  const [expanded, setExpanded] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [dispatchConfirmOpen, setDispatchConfirmOpen] = useState(false);
  const [dispatchPayload, setDispatchPayload] = useState<{
    saleIds: string[];
    remittances: Record<string, string>;
    siteIds: Record<string, string>;
  } | null>(null);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [includeAmounts, setIncludeAmounts] = useState(true);
  const [retryingSaleId, setRetryingSaleId] = useState<string | null>(null);

  const handleDownload = () => {
    setDownloadOpen(true);
  };

  const handleConfirmDownload = async () => {
    setDownloadOpen(false);
    await downloadRouteSheet(routeSheet.id, { includeAmounts });
  };

  const handleRequestDispatchConfirm = (payload: {
    saleIds: string[];
    remittances: Record<string, string>;
    siteIds: Record<string, string>;
  }) => {
    setDispatchPayload(payload);
    setDispatchConfirmOpen(true);
  };

  const handleConfirmDispatch = async () => {
    if (!dispatchPayload) {
      return;
    }
    try {
      await addSales.mutateAsync({
        routeSheetId: routeSheet.id,
        ...dispatchPayload,
      });
      setAddOpen(false);
      setDispatchConfirmOpen(false);
      setDispatchPayload(null);
    } catch (error) {
      setAddOpen(false);
      setDispatchConfirmOpen(false);
      setDispatchPayload(null);
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudieron agregar las ventas a la hoja de ruta"
      );
    }
  };

  const handleRetryDispatch = async (sale: RouteSheetSale) => {
    if (!(sale.remittance_number && sale.delivery_site_name)) {
      return;
    }
    setRetryingSaleId(sale.id);
    try {
      const result = await dispatchSaleAction({
        orgSlug,
        saleId: sale.id,
        remittanceNumber: sale.remittance_number,
        carrierId: routeSheet.carrier_id,
        routeSheetId: routeSheet.id,
      });
      if (!result.success) {
        throw new Error(result.error ?? "No se pudo despachar la venta");
      }
      toast.success("Venta despachada");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "No se pudo despachar la venta"
      );
    } finally {
      await queryClient.invalidateQueries({
        queryKey: routeSheetsQueryKey(orgSlug),
      });
      setRetryingSaleId(null);
    }
  };

  const handleUpdateStatus = async (status: RouteSheetWithSales["status"]) => {
    try {
      await updateStatus.mutateAsync({
        routeSheetId: routeSheet.id,
        status,
      });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo actualizar la hoja de ruta"
      );
    }
  };

  const handleRemoveSale = async (saleId: string) => {
    try {
      await removeSale.mutateAsync({
        routeSheetId: routeSheet.id,
        saleId,
      });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo quitar la venta de la hoja de ruta"
      );
    }
  };

  const handleDelete = async () => {
    try {
      await deleteRouteSheet.mutateAsync({ routeSheetId: routeSheet.id });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo eliminar la hoja de ruta"
      );
    }
  };

  return (
    <Card>
      <CardContent className="p-4">
        <RouteSheetHeader
          canManage={canManage}
          canRead={canRead}
          expanded={expanded}
          invoiceActions={
            <>
              {canIssueInvoices &&
                routeSheet.status === "PENDING" &&
                routeSheet.sales.some(needsRouteSheetInvoice) && (
                  <Button
                    onClick={() => setInvoiceOpen(true)}
                    size="sm"
                    type="button"
                  >
                    Facturar pedidos
                  </Button>
                )}
              {canRead &&
                routeSheet.sales.some(
                  (sale) => sale.arca_status === "authorized"
                ) && (
                  <RouteSheetInvoicePrint
                    orgSlug={orgSlug}
                    routeSheetId={routeSheet.id}
                  />
                )}
            </>
          }
          isDeleting={deleteRouteSheet.isPending}
          isDownloading={isDownloading}
          isUpdatingStatus={updateStatus.isPending}
          onDelete={handleDelete}
          onDownload={handleDownload}
          onToggleExpand={() => setExpanded((prev) => !prev)}
          onUpdateStatus={handleUpdateStatus}
          routeSheet={routeSheet}
        />

        {expanded && (
          <div className="mt-4 space-y-2 border-t pt-4">
            {routeSheet.sales.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                Esta hoja de ruta no tiene ventas asignadas.
              </p>
            ) : (
              routeSheet.sales.map((sale) => (
                <RouteSheetSaleRow
                  canIssueInvoices={canIssueInvoices}
                  canManage={canManage}
                  canRetryDispatch={
                    routeSheet.status === "IN_PROGRESS" &&
                    sale.status === "CONFIRMED" &&
                    Boolean(sale.delivery_site_name)
                  }
                  isPending={routeSheet.status === "PENDING"}
                  isRemoving={removeSale.isPending}
                  isRetryingDispatch={retryingSaleId === sale.id}
                  key={sale.id}
                  onRemove={() => handleRemoveSale(sale.id)}
                  onRetryDispatch={() => handleRetryDispatch(sale)}
                  orgSlug={orgSlug}
                  routeSheetId={routeSheet.id}
                  sale={sale}
                />
              ))
            )}

            {canManage &&
              (routeSheet.status === "PENDING" ||
                routeSheet.status === "IN_PROGRESS") && (
                <Button
                  onClick={() => setAddOpen(true)}
                  size="sm"
                  variant="outline"
                >
                  <PlusIcon className="mr-1 h-4 w-4" weight="bold" />
                  Agregar ventas
                </Button>
              )}
          </div>
        )}
      </CardContent>

      {invoiceOpen && (
        <RouteSheetInvoiceDialog
          onClose={() => setInvoiceOpen(false)}
          orgSlug={orgSlug}
          routeSheet={routeSheet}
        />
      )}

      <AddSalesDialog
        onOpenChange={setAddOpen}
        onRequestDispatchConfirm={handleRequestDispatchConfirm}
        open={addOpen}
        orgSlug={orgSlug}
        routeSheet={routeSheet}
      />

      <Dialog
        onOpenChange={(open) => {
          if (!(open || isDownloading)) {
            setDownloadOpen(open);
          }
        }}
        open={downloadOpen}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Descargar hoja de ruta</DialogTitle>
            <DialogDescription>
              Elegí qué información incluir en el PDF.
            </DialogDescription>
          </DialogHeader>

          <label
            className="flex items-center gap-2 text-sm"
            htmlFor="rs-download-importes"
          >
            <Checkbox
              checked={includeAmounts}
              id="rs-download-importes"
              onCheckedChange={(checked) => setIncludeAmounts(checked === true)}
            />
            Incluir importes
          </label>

          <DialogFooter>
            <Button
              disabled={isDownloading}
              onClick={() => setDownloadOpen(false)}
              type="button"
              variant="outline"
            >
              Cancelar
            </Button>
            <Button
              disabled={isDownloading}
              onClick={handleConfirmDownload}
              type="button"
            >
              {isDownloading ? "Descargando..." : "Descargar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        onOpenChange={(open) => {
          if (!open) {
            setDispatchPayload(null);
          }
          setDispatchConfirmOpen(open);
        }}
        open={dispatchConfirmOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Agregar y despachar ventas?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta hoja de ruta ya fue comenzada. Las ventas seleccionadas se
              despacharán inmediatamente al agregarlas, usando el transporte de
              la hoja. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={addSales.isPending}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={addSales.isPending}
              onClick={handleConfirmDispatch}
            >
              {addSales.isPending ? "Agregando..." : "Agregar y despachar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
