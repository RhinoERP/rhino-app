"use client";

import { parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import { useEffect, useState, useTransition } from "react";
import { PurchaseSettlementFilter } from "@/components/purchases/purchase-settlement-filter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  HistoryGroupFilters,
  HistoryGroupPage,
  HistoryKind,
} from "@/modules/history/grouped-history";
import { GroupedHistoryExportButton } from "./grouped-history-export-button";
import { HistoryPartyGroupPanel } from "./history-party-group";

const TYPES = {
  sales: {
    FCVTA: "Factura",
    PRVTA: "Remito / Nota de venta",
    DVVTA: "Nota de crédito",
    PRDVO: "Crédito de nota de venta",
    NDCON: "Nota de débito",
  },
  purchases: {
    FC: "Factura",
    NC: "Nota de crédito",
    ND: "Nota de débito",
    ME: "Minuta de egreso",
    MI: "Minuta de ingreso",
  },
};

export function GroupedHistoryList({
  orgSlug,
  kind,
  result,
  filters,
  page,
  pageSize,
}: {
  orgSlug: string;
  kind: HistoryKind;
  result: HistoryGroupPage;
  filters: HistoryGroupFilters;
  page: number;
  pageSize: number;
}) {
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useQueryStates(
    {
      search: parseAsString.withDefault(""),
      tipo: parseAsString,
      desde: parseAsString,
      hasta: parseAsString,
      estado: parseAsString,
      page: parseAsInteger.withDefault(1),
    },
    { shallow: false, startTransition }
  );
  const [input, setInput] = useState(query.search);
  useEffect(() => setInput(query.search), [query.search]);
  useEffect(() => {
    if (input === query.search) {
      return;
    }
    const timer = window.setTimeout(
      () => setQuery({ search: input || null, page: 1 }),
      300
    );
    return () => window.clearTimeout(timer);
  }, [input, query.search, setQuery]);
  const pageCount = Math.max(1, Math.ceil(result.totalCount / pageSize));
  const hasFilters = Boolean(
    query.search ||
      query.tipo ||
      query.desde ||
      query.hasta ||
      (kind === "purchases" && query.estado)
  );
  const signature = JSON.stringify(filters);
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label={
            kind === "sales"
              ? "Buscar comprobante o cliente"
              : "Buscar comprobante o proveedor"
          }
          className="h-8 w-72"
          maxLength={100}
          onChange={(event) => setInput(event.target.value)}
          placeholder={
            kind === "sales"
              ? "Buscar por comprobante o cliente..."
              : "Buscar por comprobante o proveedor..."
          }
          value={input}
        />
        <Select
          onValueChange={(value) =>
            setQuery({ tipo: value === "all" ? null : value, page: 1 })
          }
          value={query.tipo ?? "all"}
        >
          <SelectTrigger className="h-8 w-52">
            <SelectValue placeholder="Todos los tipos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los tipos</SelectItem>
            {Object.entries(TYPES[kind]).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {kind === "purchases" ? (
          <PurchaseSettlementFilter
            onChange={(value) =>
              setQuery({ estado: value === "all" ? null : value, page: 1 })
            }
            value={query.estado}
          />
        ) : null}
        <Input
          aria-label="Fecha desde"
          className="h-8 w-36"
          onChange={(event) =>
            setQuery({ desde: event.target.value || null, page: 1 })
          }
          type="date"
          value={query.desde ?? ""}
        />
        <Input
          aria-label="Fecha hasta"
          className="h-8 w-36"
          onChange={(event) =>
            setQuery({ hasta: event.target.value || null, page: 1 })
          }
          type="date"
          value={query.hasta ?? ""}
        />
        {hasFilters ? (
          <Button
            onClick={() => {
              setInput("");
              setQuery({
                search: null,
                tipo: null,
                desde: null,
                hasta: null,
                estado: null,
                page: 1,
              });
            }}
            size="sm"
            variant="outline"
          >
            Limpiar
          </Button>
        ) : null}
        <GroupedHistoryExportButton
          disabled={pending || input !== (filters.search ?? "")}
          filters={filters}
          kind={kind}
          orgSlug={orgSlug}
          partyKeys={result.data.map((group) => group.party_key)}
        />
      </div>
      <p className="text-muted-foreground text-sm">
        {Number(result.totalCount).toLocaleString("es-AR")}{" "}
        {kind === "sales" ? "clientes" : "proveedores"} ·{" "}
        {Number(result.documentCount).toLocaleString("es-AR")} comprobantes
      </p>
      {result.data.map((group) => (
        <HistoryPartyGroupPanel
          filters={filters}
          group={group}
          key={`${group.party_key}:${signature}`}
          kind={kind}
          orgSlug={orgSlug}
        />
      ))}
      {result.data.length === 0 ? (
        <p className="rounded-lg border p-6 text-muted-foreground text-sm">
          No hay comprobantes para estos filtros.
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-3">
        <span className="text-sm">
          Página {page} de {pageCount}
        </span>
        <Button
          disabled={pending || page <= 1}
          onClick={() => setQuery({ page: page - 1 })}
          size="sm"
          variant="outline"
        >
          Anterior
        </Button>
        <Button
          disabled={pending || page >= pageCount}
          onClick={() => setQuery({ page: page + 1 })}
          size="sm"
          variant="outline"
        >
          Siguiente
        </Button>
      </div>
    </section>
  );
}
