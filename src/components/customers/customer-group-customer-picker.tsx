"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ALL_CUSTOMERS,
  filterGroupCustomers,
  type GroupCustomerFilters,
  type GroupPickerCustomer,
  getLocationOptions,
  UNASSIGNED_SELLER,
} from "@/modules/customers/utils/customer-group-customer-filters";
import { useOrgSellers } from "@/modules/organizations/hooks/use-org-sellers";

type SharedProps = {
  customers: GroupPickerCustomer[];
  orgSlug: string;
};

type Props = SharedProps &
  (
    | {
        mode: "create";
        selection: string[];
        onSelectionChange: (selection: string[]) => void;
      }
    | {
        mode: "add";
        pending: boolean;
        onAdd: (customerId: string) => void;
      }
  );

const initialFilters: GroupCustomerFilters = {
  search: "",
  sellerId: ALL_CUSTOMERS,
  city: ALL_CUSTOMERS,
  province: ALL_CUSTOMERS,
  status: "all",
};

export function CustomerGroupCustomerPicker(props: Props) {
  const { customers, orgSlug } = props;
  const [filters, setFilters] = useState<GroupCustomerFilters>(initialFilters);
  const { data: sellers = [] } = useOrgSellers(orgSlug);
  const sellerNames = new Map(
    sellers.map((seller) => [seller.id, seller.name])
  );
  const sellerIds = [
    ...new Set(
      customers.flatMap((customer) =>
        customer.sellerId ? [customer.sellerId] : []
      )
    ),
  ].sort((a, b) =>
    (sellerNames.get(a) ?? a).localeCompare(sellerNames.get(b) ?? b, "es")
  );
  const provinceCustomers = useMemo(
    () =>
      filters.province === ALL_CUSTOMERS
        ? customers
        : filterGroupCustomers(customers, {
            ...initialFilters,
            province: filters.province,
          }),
    [customers, filters.province]
  );
  const cities = useMemo(
    () => getLocationOptions(provinceCustomers, "city"),
    [provinceCustomers]
  );
  const provinces = useMemo(
    () => getLocationOptions(customers, "province"),
    [customers]
  );
  const filtered = filterGroupCustomers(customers, filters);
  const hasFilters =
    filters.search.trim() ||
    filters.sellerId !== ALL_CUSTOMERS ||
    filters.city !== ALL_CUSTOMERS ||
    filters.province !== ALL_CUSTOMERS ||
    filters.status !== "all";

  function updateFilter<Key extends keyof GroupCustomerFilters>(
    key: Key,
    value: GroupCustomerFilters[Key]
  ) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  return (
    <div className="space-y-3">
      <Input
        aria-label="Buscar cliente"
        onChange={(event) => updateFilter("search", event.target.value)}
        placeholder="Buscar cliente, CUIT o N°..."
        value={filters.search}
      />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Select
          onValueChange={(value) => updateFilter("sellerId", value)}
          value={filters.sellerId}
        >
          <SelectTrigger aria-label="Filtrar por vendedor" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_CUSTOMERS}>Todos los vendedores</SelectItem>
            {customers.some((customer) => !customer.sellerId) && (
              <SelectItem value={UNASSIGNED_SELLER}>Sin vendedor</SelectItem>
            )}
            {sellerIds.map((id) => (
              <SelectItem key={id} value={id}>
                {sellerNames.get(id) ?? id}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          onValueChange={(value) =>
            setFilters((current) => ({
              ...current,
              province: value,
              city: ALL_CUSTOMERS,
            }))
          }
          value={filters.province}
        >
          <SelectTrigger aria-label="Filtrar por provincia" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_CUSTOMERS}>Todas las provincias</SelectItem>
            {provinces.map((province) => (
              <SelectItem key={province} value={province}>
                {province}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          onValueChange={(value) => updateFilter("city", value)}
          value={filters.city}
        >
          <SelectTrigger aria-label="Filtrar por localidad" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_CUSTOMERS}>Todas las localidades</SelectItem>
            {cities.map((city) => (
              <SelectItem key={city} value={city}>
                {city}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          onValueChange={(value: GroupCustomerFilters["status"]) =>
            updateFilter("status", value)
          }
          value={filters.status}
        >
          <SelectTrigger aria-label="Filtrar por estado" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los estados</SelectItem>
            <SelectItem value="active">Activos</SelectItem>
            <SelectItem value="inactive">Inactivos</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center justify-between gap-2 text-muted-foreground text-xs">
        <span>{filtered.length} clientes encontrados</span>
        {hasFilters && (
          <Button
            onClick={() => setFilters(initialFilters)}
            size="sm"
            type="button"
            variant="ghost"
          >
            Limpiar filtros
          </Button>
        )}
      </div>
      <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border p-2">
        {filtered.map((customer) => (
          <div
            className="flex items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-muted"
            key={customer.id}
          >
            {props.mode === "create" ? (
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                <input
                  checked={props.selection.includes(customer.id)}
                  className="size-4 shrink-0 accent-primary"
                  onChange={(event) =>
                    props.onSelectionChange(
                      event.target.checked
                        ? [...props.selection, customer.id]
                        : props.selection.filter((id) => id !== customer.id)
                    )
                  }
                  type="checkbox"
                />
                <span className="min-w-0">
                  <span className="block truncate">
                    {customer.fantasyName || customer.name}
                  </span>
                  {customer.fantasyName && (
                    <span className="block truncate text-muted-foreground text-xs">
                      {customer.name}
                    </span>
                  )}
                  {(customer.city || customer.province) && (
                    <span className="block truncate text-muted-foreground text-xs">
                      {[customer.city, customer.province]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  )}
                </span>
              </label>
            ) : (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">
                    {customer.fantasyName || customer.name}
                  </span>
                  {customer.fantasyName && (
                    <span className="block truncate text-muted-foreground text-xs">
                      {customer.name}
                    </span>
                  )}
                  {(customer.city || customer.province) && (
                    <span className="block truncate text-muted-foreground text-xs">
                      {[customer.city, customer.province]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  )}
                </span>
                <Button
                  disabled={props.pending}
                  onClick={() => props.onAdd(customer.id)}
                  size="sm"
                  type="button"
                >
                  Agregar
                </Button>
              </>
            )}
          </div>
        ))}
        {!filtered.length && (
          <p className="p-3 text-muted-foreground text-sm">
            No hay clientes disponibles con estos filtros.
          </p>
        )}
      </div>
      {props.mode === "create" && (
        <p className="text-muted-foreground text-xs">
          {props.selection.length}{" "}
          {props.selection.length === 1 ? "seleccionado" : "seleccionados"}
        </p>
      )}
    </div>
  );
}
