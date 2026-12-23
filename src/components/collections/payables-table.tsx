"use client";

import {
  BankIcon,
  CheckCircleIcon,
  ClockIcon,
  HourglassIcon,
  MagnifyingGlassIcon,
  ShoppingBagIcon,
  XIcon,
} from "@phosphor-icons/react";
import { parseAsString, useQueryState } from "nuqs";
import {
  type ReactNode,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableSkeleton } from "@/components/data-table/data-table-skeleton";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { BulkSupplierPaymentDialog } from "@/components/purchases/bulk-supplier-payment-dialog";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDataTable } from "@/hooks/use-data-table";
import type { PayableAccount } from "@/modules/collections/types";
import { createPayableColumns } from "./collection-columns";
import { CollectionsExportButton } from "./collections-export-button";

const STATUS_CONFIG: Record<
  string,
  { label: string; icon: ReactNode; color: string }
> = {
  ALL: {
    label: "Todas",
    icon: <ShoppingBagIcon className="h-4 w-4" weight="duotone" />,
    color: "text-slate-500",
  },
  PENDING: {
    label: "Pendientes",
    icon: <ClockIcon className="h-4 w-4" weight="duotone" />,
    color: "text-amber-500",
  },
  PARTIAL: {
    label: "Parciales",
    icon: <HourglassIcon className="h-4 w-4" weight="duotone" />,
    color: "text-orange-500",
  },
  PAID: {
    label: "Pagadas",
    icon: <CheckCircleIcon className="h-4 w-4" weight="duotone" />,
    color: "text-green-500",
  },
};

const STATUS_ENTRIES = Object.entries(STATUS_CONFIG);
const OVERDUE_STATUS_ENTRIES = STATUS_ENTRIES.filter(([key]) => key !== "PAID");

function selectedStatus(status: string, overdueOnly: boolean) {
  return overdueOnly && status === "PAID" ? "ALL" : status || "ALL";
}

type PayablesTableProps = {
  initialData: PayableAccount[];
  orgSlug: string;
  orgId?: string;
  pageCount: number;
  overdueOnly?: boolean;
};

export function PayablesTable({
  initialData,
  orgSlug,
  orgId,
  pageCount,
  overdueOnly = false,
}: PayablesTableProps) {
  const [bulkPaymentDialogOpen, setBulkPaymentDialogOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const [search, setSearch] = useQueryState(
    "search",
    parseAsString.withOptions({ shallow: false }).withDefault("")
  );

  const [status, setStatus] = useQueryState(
    "status",
    parseAsString.withOptions({ shallow: false }).withDefault("")
  );

  const currentStatus = selectedStatus(status, overdueOnly);
  const hasActiveFilters = search || status;

  const handleStatusChange = (value: string) => {
    startTransition(() => {
      setStatus(value === "ALL" ? null : value);
    });
  };

  const handleClearFilters = () => {
    setSearch(null);
    setStatus(null);
  };

  const everHadData = useRef(false);
  if (initialData.length > 0) {
    everHadData.current = true;
  }

  const supplierOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const account of initialData) {
      if (account.supplier.id && account.supplier.name) {
        map.set(account.supplier.id, account.supplier.name);
      }
    }
    return Array.from(map.entries()).map(([value, label]) => ({
      value,
      label,
    }));
  }, [initialData]);

  const columns = useMemo(
    () => createPayableColumns(orgSlug, supplierOptions),
    [orgSlug, supplierOptions]
  );

  const { table } = useDataTable<PayableAccount>({
    data: initialData,
    columns,
    pageCount,
    getRowId: (row) => row.id,
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
    shallow: false,
    clearOnDefault: true,
    initialState: {
      pagination: { pageIndex: 0, pageSize: 20 },
    },
  });

  const isDataEmpty = initialData.length === 0;

  if (isDataEmpty && !hasActiveFilters && !everHadData.current) {
    return (
      <div className="rounded-md border">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BankIcon className="size-6" weight="duotone" />
            </EmptyMedia>
            <EmptyTitle>
              {overdueOnly
                ? "Sin cuentas vencidas por pagar"
                : "Sin cuentas por pagar"}
            </EmptyTitle>
            <EmptyDescription>
              {overdueOnly
                ? "No hay deudas con proveedores vencidas con saldo pendiente."
                : "Aún no registras deudas con proveedores en esta organización."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-4">
      <Tabs
        className="w-full min-w-0"
        onValueChange={handleStatusChange}
        value={currentStatus}
      >
        <TabsList className="h-auto w-full max-w-full flex-wrap justify-start gap-1 sm:w-fit">
          {(overdueOnly ? OVERDUE_STATUS_ENTRIES : STATUS_ENTRIES).map(
            ([key, config]) => (
              <TabsTrigger
                className="h-9 flex-none cursor-pointer transition-colors hover:bg-accent hover:text-accent-foreground"
                key={key}
                value={key}
              >
                <span className={config.color}>{config.icon}</span>
                <span className="ml-1.5">{config.label}</span>
              </TabsTrigger>
            )
          )}
        </TabsList>
      </Tabs>

      {isPending ? (
        <DataTableSkeleton columnCount={7} filterCount={1} rowCount={8} />
      ) : (
        <DataTable
          className="min-w-0 [&_[data-slot=table]]:min-w-[1100px]"
          table={table}
        >
          <DataTableToolbar
            className="max-w-full flex-col flex-wrap items-stretch sm:flex-row sm:items-start [&>div:last-child]:max-w-full [&>div:last-child]:flex-wrap [&>div]:min-w-0 max-sm:[&>div]:w-full max-sm:[&>div]:flex-none"
            searchSlot={
              <>
                <div className="relative w-full sm:w-auto">
                  <MagnifyingGlassIcon className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="h-8 w-full pl-8 sm:w-48 lg:w-72"
                    onChange={(event) => {
                      setSearch(event.target.value || null);
                    }}
                    placeholder="Buscar proveedor..."
                    value={search}
                  />
                </div>
                {hasActiveFilters && (
                  <Button
                    aria-label="Limpiar filtros"
                    className="border-dashed"
                    onClick={handleClearFilters}
                    size="sm"
                    variant="outline"
                  >
                    <XIcon />
                    Limpiar filtros
                  </Button>
                )}
              </>
            }
            table={table}
          >
            {!overdueOnly && (
              <Button onClick={() => setBulkPaymentDialogOpen(true)}>
                Pago Masivo
              </Button>
            )}
            <CollectionsExportButton
              orgSlug={orgSlug}
              overdueOnly={overdueOnly}
              table={table}
              variant="payable"
            />
          </DataTableToolbar>
        </DataTable>
      )}

      {!overdueOnly && (
        <BulkSupplierPaymentDialog
          onOpenChange={setBulkPaymentDialogOpen}
          open={bulkPaymentDialogOpen}
          orgId={orgId}
          orgSlug={orgSlug}
          suppliers={supplierOptions.map((s) => ({
            id: s.value,
            name: s.label,
          }))}
        />
      )}
    </div>
  );
}
