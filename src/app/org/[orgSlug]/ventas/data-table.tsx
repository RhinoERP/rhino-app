"use client";

import {
  CalendarBlankIcon,
  CheckCircleIcon,
  CheckSquareIcon,
  ClipboardTextIcon,
  MagnifyingGlassIcon,
  ShoppingBagIcon,
  TruckIcon,
  XCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import type { ColumnDef, RowSelectionState } from "@tanstack/react-table";
import Link from "next/link";
import { parseAsString, useQueryState } from "nuqs";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableToolbar } from "@/components/data-table/data-table-toolbar";
import { BulkActionBar } from "@/components/sales/bulk-actions/bulk-action-bar";
import { createSalesColumns } from "@/components/sales/columns/sale-columns-all";
import { SalesExportButton } from "@/components/sales/sales-export-button";
import { SalesMobileList } from "@/components/sales/sales-mobile-list";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDataTable } from "@/hooks/use-data-table";
import { useIsMobile } from "@/hooks/use-mobile";
import type { SalesOrderWithCustomer } from "@/modules/sales/service/sales.service";

const MAX_SELECTION = 20;

const STATUS_CONFIG: Record<
  string,
  { label: string; icon: ReactNode; color: string }
> = {
  ALL: {
    label: "Todas",
    icon: <ShoppingBagIcon className="h-4 w-4" weight="duotone" />,
    color: "text-slate-500",
  },
  DRAFT: {
    label: "Preventas",
    icon: <ClipboardTextIcon className="h-4 w-4" weight="duotone" />,
    color: "text-amber-500",
  },
  CONFIRMED: {
    label: "Confirmadas",
    icon: <CheckCircleIcon className="h-4 w-4" weight="duotone" />,
    color: "text-blue-500",
  },
  DISPATCH: {
    label: "Despachadas",
    icon: <TruckIcon className="h-4 w-4" weight="duotone" />,
    color: "text-orange-500",
  },
  DELIVERED: {
    label: "Entregadas",
    icon: <CheckCircleIcon className="h-4 w-4" weight="duotone" />,
    color: "text-green-500",
  },
  CANCELLED: {
    label: "Canceladas",
    icon: <XCircleIcon className="h-4 w-4" weight="duotone" />,
    color: "text-red-500",
  },
};

const DATE_CONFIG: Record<string, string> = {
  ALL_DATES: "Todas las fechas",
  hoy: "Hoy",
  ayer: "Ayer",
  "7dias": "Últimos 7 días",
  mes: "Este mes",
};

function getAvailableActions(
  selectedSales: SalesOrderWithCustomer[]
): Array<"confirm" | "dispatch" | "deliver" | "invoice" | "cancel"> {
  const statuses = new Set(selectedSales.map((s) => s.status));
  if (statuses.size === 0) {
    return [];
  }
  if (statuses.size === 1) {
    const status = [...statuses][0];
    if (status === "DISPATCH") {
      return ["invoice", "deliver", "cancel"];
    }
    if (status === "CONFIRMED") {
      return ["invoice", "dispatch", "cancel"];
    }
    if (status === "DRAFT") {
      return selectedSales.every((sale) => sale.access?.canConfirm === true)
        ? ["confirm", "cancel"]
        : ["cancel"];
    }
    if (status === "DELIVERED") {
      return ["invoice"];
    }
  }
  return ["invoice"];
}

type SalesDataTableProps = {
  orgSlug: string;
  initialData: SalesOrderWithCustomer[];
  pageCount: number;
  customerOptions?: { value: string; label: string }[];
  sellerOptions?: { value: string; label: string }[];
  carrierOptions?: { value: string; label: string }[];
  supplierOptions?: { value: string; label: string }[];
  isProductionEnabled?: boolean;
};

function MobileSalesFilters({
  currentTab,
  currentDateFilter,
  currentAdvanceFilter,
  activeFiltersCount,
  filtersOpen,
  onTabChange,
  onDateFilterChange,
  onAdvanceFilterChange,
  onClearFilters,
  onOpenChange,
}: {
  currentTab: string;
  currentDateFilter: string;
  currentAdvanceFilter: string;
  activeFiltersCount: number;
  filtersOpen: boolean;
  onTabChange: (value: string) => void;
  onDateFilterChange: (value: string) => void;
  onAdvanceFilterChange: (value: string) => void;
  onClearFilters: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet onOpenChange={onOpenChange} open={filtersOpen}>
      <SheetTrigger asChild>
        <Button className="w-full" variant="outline">
          {STATUS_CONFIG[currentTab]?.icon}
          <span className="ml-2 min-w-0 flex-1 truncate text-left">
            {STATUS_CONFIG[currentTab]?.label}
            {currentDateFilter !== "ALL_DATES" &&
              ` · ${DATE_CONFIG[currentDateFilter]}`}
          </span>
          {activeFiltersCount > 0 && (
            <span className="ml-auto rounded-full bg-primary px-2 py-0.5 text-primary-foreground text-xs">
              {activeFiltersCount}
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent className="h-[80vh] overflow-y-auto" side="bottom">
        <SheetHeader>
          <SheetTitle>Filtros de ventas</SheetTitle>
          <SheetDescription>
            Filtra las ventas por estado y fecha.
          </SheetDescription>
        </SheetHeader>
        {activeFiltersCount > 0 && (
          <div className="px-4">
            <Button
              className="w-full"
              onClick={onClearFilters}
              variant="outline"
            >
              Limpiar filtros
            </Button>
          </div>
        )}
        <div className="space-y-3 px-4">
          <div className="font-medium text-muted-foreground text-xs uppercase">
            Estado
          </div>
          {Object.entries(STATUS_CONFIG).map(([status, config]) => (
            <Button
              className={`w-full justify-start ${currentTab === status ? "bg-primary/10" : ""}`}
              key={status}
              onClick={() => {
                onTabChange(status);
                onOpenChange(false);
              }}
              variant={currentTab === status ? "secondary" : "ghost"}
            >
              <span className={config.color}>{config.icon}</span>
              <span className="ml-2">{config.label}</span>
            </Button>
          ))}
        </div>
        <div className="space-y-3 px-4 pb-4">
          <div className="font-medium text-muted-foreground text-xs uppercase">
            Fecha
          </div>
          {Object.entries(DATE_CONFIG).map(([filter, label]) => (
            <Button
              className={`w-full justify-start ${currentDateFilter === filter ? "bg-primary/10" : ""}`}
              key={filter}
              onClick={() => {
                onDateFilterChange(filter);
                onOpenChange(false);
              }}
              variant={currentDateFilter === filter ? "secondary" : "ghost"}
            >
              <CalendarBlankIcon
                className="h-4 w-4 text-slate-500"
                weight="duotone"
              />
              <span className="ml-2">{label}</span>
            </Button>
          ))}
        </div>
        <div className="space-y-3 px-4 pb-4">
          <div className="font-medium text-muted-foreground text-xs uppercase">
            Anticipo
          </div>
          <Select
            onValueChange={(value) => {
              onAdvanceFilterChange(value);
              onOpenChange(false);
            }}
            value={currentAdvanceFilter || "all"}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Todos los anticipos" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos los anticipos</SelectItem>
              <SelectItem value="none">Sin anticipo</SelectItem>
              <SelectItem value="active">Con anticipo activo</SelectItem>
              <SelectItem value="settled">Con anticipo liquidado</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: the existing table coordinates desktop and mobile filters in one component.
export function SalesDataTable({
  orgSlug,
  initialData,
  pageCount,
  customerOptions = [],
  sellerOptions = [],
  carrierOptions = [],
  supplierOptions = [],
  isProductionEnabled = false,
}: SalesDataTableProps) {
  const isMobile = useIsMobile();
  const [_rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [selectionMode, setSelectionMode] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [search, setSearch] = useQueryState(
    "search",
    parseAsString.withOptions({ shallow: false }).withDefault("")
  );

  const [estado, setEstado] = useQueryState(
    "estado",
    parseAsString.withOptions({ shallow: false }).withDefault("")
  );
  const [fecha, setFecha] = useQueryState(
    "fecha",
    parseAsString.withOptions({ shallow: false }).withDefault("")
  );
  const [anticipo, setAnticipo] = useQueryState(
    "anticipo",
    parseAsString.withOptions({ shallow: false }).withDefault("")
  );

  const columns = useMemo(() => {
    const base = createSalesColumns({
      orgSlug,
      customerOptions,
      sellerOptions,
      carrierOptions,
      supplierOptions,
      includeStatusFilter: false,
    });
    if (!selectionMode) {
      return base;
    }
    const selectColumn: ColumnDef<SalesOrderWithCustomer> = {
      id: "select",
      header: ({ table: t }) => (
        <Checkbox
          aria-label="Seleccionar todo"
          checked={t.getIsAllPageRowsSelected()}
          onCheckedChange={(value) => t.toggleAllPageRowsSelected(!!value)}
        />
      ),
      cell: ({ row: r, table: t }) => {
        const selectedCount = Object.keys(t.getState().rowSelection).length;
        const disabled = !r.getIsSelected() && selectedCount >= MAX_SELECTION;
        return (
          <Checkbox
            aria-label="Seleccionar fila"
            checked={r.getIsSelected()}
            disabled={disabled}
            onCheckedChange={(value) => r.toggleSelected(!!value)}
            onClick={(event) => event.stopPropagation()}
          />
        );
      },
      enableSorting: false,
      enableHiding: false,
    };
    return [selectColumn, ...base];
  }, [
    orgSlug,
    selectionMode,
    customerOptions,
    sellerOptions,
    carrierOptions,
    supplierOptions,
  ]);

  const { table } = useDataTable<SalesOrderWithCustomer>({
    data: initialData,
    columns,
    pageCount,
    getRowId: (row) => row.id,
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
    shallow: false,
    initialState: {
      pagination: { pageIndex: 0, pageSize: 20 },
      columnVisibility: {
        locality: false,
        remittance_number: false,
        carrier: false,
        confirmed_at: false,
        dispatched_at: false,
        delivered_at: false,
        cancelled_at: false,
      },
    },
  });

  const [inputValue, setInputValue] = useState(search);
  const searchDebounceTimer = useRef<number | null>(null);

  useEffect(() => {
    setInputValue(search);
  }, [search]);

  useEffect(
    () => () => {
      if (searchDebounceTimer.current !== null) {
        window.clearTimeout(searchDebounceTimer.current);
      }
    },
    []
  );

  const handleSearchChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setInputValue(value);

    if (searchDebounceTimer.current !== null) {
      window.clearTimeout(searchDebounceTimer.current);
      searchDebounceTimer.current = null;
    }

    if (value.length >= 2) {
      searchDebounceTimer.current = window.setTimeout(() => {
        setSearch(value);
        table.setPageIndex(0);
      }, 300);
    } else if (value.length === 0) {
      setSearch(null);
      table.setPageIndex(0);
    }
  };

  const selectedSales = table
    .getSelectedRowModel()
    .rows.map((row) => row.original);

  const availableActions = useMemo(
    () => getAvailableActions(selectedSales),
    [selectedSales]
  );

  const handleTabChange = (value: string) => {
    setEstado(value === "ALL" ? null : value);
    table.setPageIndex(0);
  };

  const handleDateFilterChange = (value: string) => {
    setFecha(value === "ALL_DATES" ? null : value);
    table.setPageIndex(0);
  };

  const handleAdvanceFilterChange = (value: string) => {
    setAnticipo(value === "all" ? null : value);
    table.setPageIndex(0);
  };

  const handleClearFilters = () => {
    setSearch(null);
    setInputValue("");
    setFecha(null);
    setEstado(null);
    setAnticipo(null);
    table.setPageIndex(0);
  };

  const currentTab = estado || "ALL";
  const currentDateFilter = fecha || "ALL_DATES";
  const activeFiltersCount =
    (currentTab === "ALL" ? 0 : 1) +
    (currentDateFilter === "ALL_DATES" ? 0 : 1) +
    (anticipo ? 1 : 0);

  const rows = table.getRowModel().rows;
  const hasData = rows.length > 0;

  const everHadData = useRef(false);
  if (hasData) {
    everHadData.current = true;
  }

  const isDataEmpty = initialData.length === 0;
  const hasActiveFilters =
    search || estado !== "ALL" || fecha !== "ALL_DATES" || anticipo;

  if (isDataEmpty && !hasActiveFilters && !everHadData.current) {
    return (
      <div className="rounded-md border">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShoppingBagIcon className="size-6" weight="duotone" />
            </EmptyMedia>
            <EmptyTitle>No hay ventas</EmptyTitle>
            <EmptyDescription>
              Aún no has registrado ninguna venta en esta organización.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            {isProductionEnabled ? (
              <EmptyDescription>
                Con el módulo de producción activado, las ventas se crean a
                través de un pedido.
              </EmptyDescription>
            ) : (
              <Button asChild>
                <Link href={`/org/${orgSlug}/preventa/nueva`}>
                  Nueva preventa
                </Link>
              </Button>
            )}
          </EmptyContent>
        </Empty>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {isMobile ? (
        <MobileSalesFilters
          activeFiltersCount={activeFiltersCount}
          currentAdvanceFilter={anticipo}
          currentDateFilter={currentDateFilter}
          currentTab={currentTab}
          filtersOpen={filtersOpen}
          onAdvanceFilterChange={handleAdvanceFilterChange}
          onClearFilters={handleClearFilters}
          onDateFilterChange={handleDateFilterChange}
          onOpenChange={setFiltersOpen}
          onTabChange={handleTabChange}
        />
      ) : (
        <Tabs
          className="w-full"
          onValueChange={handleTabChange}
          value={currentTab}
        >
          <TabsList>
            {Object.entries(STATUS_CONFIG).map(([status, config]) => (
              <TabsTrigger key={status} value={status}>
                <span className={config.color}>{config.icon}</span>
                <span className="ml-1.5">{config.label}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}

      {hasData && isMobile && (
        <SalesMobileList
          orgSlug={orgSlug}
          sales={rows.map((r) => r.original)}
        />
      )}

      {!isMobile && (
        <div className="space-y-4">
          <DataTable table={table}>
            <DataTableToolbar
              searchSlot={
                <>
                  <div className="relative">
                    <MagnifyingGlassIcon className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      className="h-8 w-48 pl-8 lg:w-72"
                      onChange={handleSearchChange}
                      placeholder="Buscar por N° de venta, cliente..."
                      value={inputValue}
                    />
                  </div>
                  {search && (
                    <Button
                      aria-label="Limpiar busqueda"
                      className="border-dashed"
                      onClick={() => {
                        setSearch(null);
                        setInputValue("");
                        table.setPageIndex(0);
                      }}
                      size="sm"
                      variant="outline"
                    >
                      <XIcon />
                      Limpiar
                    </Button>
                  )}
                </>
              }
              table={table}
            >
              <SalesExportButton orgSlug={orgSlug} table={table} />
              <Select
                onValueChange={(value) => {
                  setAnticipo(value === "all" ? null : value);
                  table.setPageIndex(0);
                }}
                value={anticipo || "all"}
              >
                <SelectTrigger className="h-8 w-48">
                  <SelectValue placeholder="Anticipos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los anticipos</SelectItem>
                  <SelectItem value="none">Sin anticipo</SelectItem>
                  <SelectItem value="active">Con anticipo activo</SelectItem>
                  <SelectItem value="settled">
                    Con anticipo liquidado
                  </SelectItem>
                </SelectContent>
              </Select>
              <Button
                onClick={() => {
                  if (selectionMode) {
                    setRowSelection({});
                  }
                  setSelectionMode((v) => !v);
                }}
                size="sm"
                variant={selectionMode ? "secondary" : "outline"}
              >
                <CheckSquareIcon
                  className="mr-1.5 size-4"
                  weight={selectionMode ? "fill" : "regular"}
                />
                Acciones masivas
              </Button>
            </DataTableToolbar>
          </DataTable>
          <BulkActionBar
            availableActions={
              availableActions as Array<
                "confirm" | "dispatch" | "deliver" | "invoice" | "cancel"
              >
            }
            onClearSelection={() => setRowSelection({})}
            orgSlug={orgSlug}
            selectedSales={selectedSales}
          />
        </div>
      )}
    </div>
  );
}
