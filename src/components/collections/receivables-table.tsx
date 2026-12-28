"use client";

import {
  CheckCircleIcon,
  ClockIcon,
  HandCoinsIcon,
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
import type { ReceivableAccount } from "@/modules/collections/types";
import { BulkPaymentDialog } from "./bulk-payment-dialog";
import { createReceivableColumns } from "./collection-columns";
import { CollectionsExportButton } from "./collections-export-button";
import { DownloadPaymentsReportButton } from "./download-payments-report-button";
import { RegisterPaymentDialog } from "./register-payment-dialog";

type Option = { value: string; label: string };

function mergeStableOptions(
  stable: React.MutableRefObject<Option[]>,
  incoming: Option[]
) {
  for (const opt of incoming) {
    if (!stable.current.some((o) => o.value === opt.value)) {
      stable.current.push(opt);
    }
  }
}

function buildCustomerOptions(data: ReceivableAccount[]): Option[] {
  const map = new Map<string, string>();
  for (const account of data) {
    if (account.customer.id) {
      const fantasy = account.customer.fantasy_name?.trim();
      const business = account.customer.business_name?.trim();
      const displayName =
        fantasy && business && fantasy !== business
          ? `${fantasy} (${business})`
          : fantasy || business;
      if (displayName) {
        map.set(account.customer.id, displayName);
      }
    }
  }
  return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
}

function buildSellerOptions(data: ReceivableAccount[]): Option[] {
  const map = new Map<string, string>();
  for (const account of data) {
    if (account.seller?.id) {
      const name =
        account.seller.name || account.seller.email || account.seller.id;
      if (name && !map.has(account.seller.id)) {
        map.set(account.seller.id, name);
      }
    }
  }
  return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
}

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

type ReceivablesTableProps = {
  initialData: ReceivableAccount[];
  orgSlug: string;
  pageCount: number;
  paymentAccountId?: string;
  supplierOptions: Option[];
  overdueOnly?: boolean;
};

export function ReceivablesTable({
  initialData,
  orgSlug,
  pageCount,
  paymentAccountId,
  supplierOptions,
  overdueOnly = false,
}: ReceivablesTableProps) {
  const [bulkPaymentOpen, setBulkPaymentOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const [search, setSearch] = useQueryState(
    "search",
    parseAsString.withOptions({ shallow: false }).withDefault("")
  );

  const [status, setStatus] = useQueryState(
    "status",
    parseAsString.withOptions({ shallow: false }).withDefault("")
  );
  const [supplier] = useQueryState(
    "supplier",
    parseAsString.withOptions({ shallow: false }).withDefault("")
  );
  const [directPaymentAccountId, setDirectPaymentAccountId] = useQueryState(
    "cobrar",
    parseAsString.withOptions({ shallow: false })
  );
  const directPaymentAccount = initialData.find(
    (account) => account.id === (paymentAccountId ?? directPaymentAccountId)
  );

  const currentStatus = selectedStatus(status, overdueOnly);
  const hasActiveFilters = search || status || supplier;

  const handleStatusChange = (value: string) => {
    startTransition(() => {
      setStatus(value === "ALL" ? null : value);
    });
  };

  const everHadData = useRef(false);
  if (initialData.length > 0) {
    everHadData.current = true;
  }

  const stableCustomerOptions = useRef<{ value: string; label: string }[]>([]);
  const stableSellerOptions = useRef<{ value: string; label: string }[]>([]);

  const customerOptions = useMemo(() => {
    const opts = buildCustomerOptions(initialData);
    mergeStableOptions(stableCustomerOptions, opts);
    return stableCustomerOptions.current;
  }, [initialData]);

  const sellerOptions = useMemo(() => {
    const opts = buildSellerOptions(initialData);
    mergeStableOptions(stableSellerOptions, opts);
    return stableSellerOptions.current;
  }, [initialData]);

  const columns = useMemo(
    () =>
      createReceivableColumns(
        orgSlug,
        customerOptions,
        sellerOptions,
        supplierOptions
      ),
    [orgSlug, customerOptions, sellerOptions, supplierOptions]
  );

  const { table } = useDataTable<ReceivableAccount>({
    data: initialData,
    columns,
    pageCount,
    getRowId: (row) => row.id,
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
    shallow: false,
    clearOnDefault: true,
    debounceMs: 0,
    initialState: {
      pagination: { pageIndex: 0, pageSize: 20 },
      columnVisibility: {
        city: false,
        remittance_number: false,
      },
    },
  });

  const handleClearFilters = () => {
    setSearch(null);
    setStatus(null);
    table.resetColumnFilters();
  };

  const isDataEmpty = initialData.length === 0;

  if (isDataEmpty && !hasActiveFilters && !everHadData.current) {
    return (
      <div className="rounded-md border">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <HandCoinsIcon className="size-6" weight="duotone" />
            </EmptyMedia>
            <EmptyTitle>
              {overdueOnly
                ? "Sin cuentas vencidas por cobrar"
                : "Sin cuentas por cobrar"}
            </EmptyTitle>
            <EmptyDescription>
              {overdueOnly
                ? "No hay deudas de clientes vencidas con saldo pendiente."
                : "Aún no registras deudas de clientes en esta organización."}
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
          className="min-w-0 max-w-full overflow-x-hidden [&_[data-slot=frame]]:min-w-0 [&_[data-slot=table-container]]:max-w-full [&_[data-slot=table]]:min-w-full"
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
                    placeholder="Buscar cliente..."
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
              <Button onClick={() => setBulkPaymentOpen(true)}>
                Pago Masivo
              </Button>
            )}
            <CollectionsExportButton
              orgSlug={orgSlug}
              overdueOnly={overdueOnly}
              table={table}
              variant="receivable"
            />
            <DownloadPaymentsReportButton
              customerOptions={customerOptions}
              orgSlug={orgSlug}
            />
          </DataTableToolbar>
        </DataTable>
      )}

      {!overdueOnly && (
        <BulkPaymentDialog
          onOpenChange={setBulkPaymentOpen}
          open={bulkPaymentOpen}
          orgSlug={orgSlug}
        />
      )}
      {directPaymentAccount ? (
        <RegisterPaymentDialog
          accountId={directPaymentAccount.id}
          counterpartyId={directPaymentAccount.customer.id}
          counterpartyName={directPaymentAccount.customer.business_name}
          currency={directPaymentAccount.currency}
          dueDate={directPaymentAccount.due_date}
          onOpenChange={(open) => {
            if (!open) {
              setDirectPaymentAccountId(null);
            }
          }}
          open={Boolean(directPaymentAccountId)}
          orgSlug={orgSlug}
          pendingBalance={directPaymentAccount.pending_balance}
          supplierId={directPaymentAccount.supplier?.id ?? null}
          totalAmount={directPaymentAccount.total_amount}
          trigger={<span className="hidden" />}
          type="receivable"
        />
      ) : null}
    </div>
  );
}
