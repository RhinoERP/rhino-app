"use client";

import { ArrowDownIcon, ArrowUpIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  BUYER_STATUS_LABELS,
  BUYER_STATUSES,
  type BuyerAnalysis,
  type BuyerRow,
  type BuyerStatus,
  monthShort,
} from "@/modules/reports/dashboard";
import type { DashboardWidgetKey } from "@/modules/reports/dashboard-layout";
import { fmtUnits } from "./dashboard-parts";
import { DashboardWidget } from "./dashboard-widget";

/* Comprador / no comprador: los 5 estados, los que más crecen y caen, y la
 * lista de clientes con lo que compraron mes a mes. */

const STATUS_STYLE: Record<BuyerStatus, string> = {
  dejo_de_comprar: "bg-destructive text-destructive-foreground",
  no_compro_mes:
    "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200",
  en_baja: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  nuevo: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  en_alza:
    "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
};

const STATUS_HELP: Record<BuyerStatus, string> = {
  dejo_de_comprar: "Sin compras en los últimos 2 meses",
  no_compro_mes: "Compró el mes pasado y este no",
  en_baja: "Este mes compró menos que el pasado",
  nuevo: "Compra este mes y el pasado no",
  en_alza: "Igual o más que el mes pasado",
};

type Filter = BuyerStatus | "volumetricos" | null;

function TopList({
  title,
  rows,
  up,
  onOpen,
}: {
  title: string;
  rows: BuyerRow[];
  up: boolean;
  onOpen: (id: string) => void;
}) {
  const Arrow = up ? ArrowUpIcon : ArrowDownIcon;
  return (
    <div className="rounded-xl border p-3">
      <h4 className="mb-2 font-medium text-sm">{title}</h4>
      {rows.length ? (
        <ol className="space-y-1 text-sm">
          {rows.map((r, i) => (
            <li className="flex items-center justify-between gap-2" key={r.id}>
              <button
                className="truncate text-left hover:underline"
                onClick={() => onOpen(r.id)}
                type="button"
              >
                {i + 1}. {r.name}
              </button>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-0.5 tabular-nums",
                  up
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-rose-700 dark:text-rose-400"
                )}
              >
                <Arrow className="size-3" weight="bold" />
                {fmtUnits(Math.abs(r.delta))} u.
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-muted-foreground text-sm">Nadie por ahora.</p>
      )}
    </div>
  );
}

function LastBuys({ row }: { row: BuyerRow }) {
  if (!row.lastBuys.length) {
    return null;
  }
  return (
    <span className="text-muted-foreground text-xs">
      Últ.:{" "}
      {row.lastBuys
        .map(
          (b) => `${b.product} (${monthShort(b.month)}, ${fmtUnits(b.units)})`
        )
        .join(" · ")}
    </span>
  );
}

function CustomerTable({
  rows,
  months,
  onOpen,
  onVolumetric,
  volumetricPending,
}: {
  rows: BuyerRow[];
  months: string[];
  onOpen: (id: string) => void;
  onVolumetric?: (id: string, value: boolean) => void;
  volumetricPending?: boolean;
}) {
  return (
    <div className="max-h-[480px] overflow-auto rounded-xl border">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="sticky top-0 bg-background">
          <tr className="text-left text-muted-foreground text-xs">
            <th className="p-2 font-normal">Cliente</th>
            <th className="p-2 font-normal">Estado</th>
            {onVolumetric ? (
              <th className="p-2 font-normal">Volumétrico</th>
            ) : null}
            {months.map((m) => (
              <th
                className="whitespace-nowrap p-2 text-right font-normal"
                key={m}
              >
                {monthShort(m)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              className={cn(
                "border-t align-top",
                r.volumetric && "bg-violet-500/5"
              )}
              key={r.id}
            >
              <td className="p-2">
                <button
                  className="text-left font-medium hover:underline"
                  onClick={() => onOpen(r.id)}
                  type="button"
                >
                  {r.name}
                </button>
                <div className="flex flex-col">
                  <span className="text-muted-foreground text-xs">
                    {r.seller}
                  </span>
                  <LastBuys row={r} />
                </div>
              </td>
              <td className="p-2">
                {r.volumetric ? (
                  <Badge className="bg-primary text-primary-foreground">
                    Volumétrico
                  </Badge>
                ) : (
                  <span
                    className={cn(
                      "whitespace-nowrap rounded-full px-2 py-0.5 text-xs",
                      STATUS_STYLE[r.status]
                    )}
                  >
                    {BUYER_STATUS_LABELS[r.status]}
                  </span>
                )}
              </td>
              {onVolumetric ? (
                <td className="p-2">
                  <Switch
                    aria-label={`Volumétrico: ${r.name}`}
                    checked={r.volumetric}
                    disabled={volumetricPending}
                    onCheckedChange={(value) => onVolumetric(r.id, value)}
                  />
                </td>
              ) : null}
              {r.monthly.map((u, i) => (
                <td
                  className={cn(
                    "p-2 text-right tabular-nums",
                    u === 0 && "text-muted-foreground"
                  )}
                  key={months[i]}
                >
                  {fmtUnits(u)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BuyersPanel({
  buyers,
  onOpenCustomer,
  onVolumetric,
  volumetricPending,
  editing = false,
  hiddenWidgets = [],
  onToggle,
}: {
  buyers: BuyerAnalysis;
  onOpenCustomer: (id: string) => void;
  onVolumetric?: (id: string, value: boolean) => void;
  volumetricPending?: boolean;
  editing?: boolean;
  hiddenWidgets?: DashboardWidgetKey[];
  onToggle?: (key: DashboardWidgetKey) => void;
}) {
  const [filter, setFilter] = useState<Filter>(null);
  const rows = buyers.customers.filter((c) => {
    if (filter === "volumetricos") {
      return c.volumetric;
    }
    return filter ? !c.volumetric && c.status === filter : true;
  });
  const toggle = (next: Filter) => setFilter(filter === next ? null : next);
  const toggleWidget = (key: DashboardWidgetKey) => {
    if (
      key === `buyer_${filter}` ||
      (key === "buyer_volumetricos" && filter === "volumetricos")
    ) {
      setFilter(null);
    }
    onToggle?.(key);
  };
  const hidden = (key: DashboardWidgetKey) => hiddenWidgets.includes(key);

  return (
    <div className="space-y-4">
      <div
        className="grid gap-2"
        style={{
          gridTemplateColumns:
            "repeat(auto-fit, minmax(min(100%, 10rem), 1fr))",
        }}
      >
        {BUYER_STATUSES.map((s) => (
          <DashboardWidget
            editing={editing}
            hidden={hidden(`buyer_${s}`)}
            id={`buyer_${s}`}
            key={s}
            label={BUYER_STATUS_LABELS[s]}
            onToggle={toggleWidget}
          >
            <button
              className={cn(
                "h-full w-full rounded-xl border p-3 text-left transition-colors hover:bg-muted/50",
                filter === s && "ring-2 ring-primary"
              )}
              onClick={() => toggle(s)}
              title={STATUS_HELP[s]}
              type="button"
            >
              <span
                className={cn(
                  "inline-block rounded-full px-2 py-0.5 text-xs",
                  STATUS_STYLE[s]
                )}
              >
                {BUYER_STATUS_LABELS[s]}
              </span>
              <p className="mt-1 font-semibold text-2xl tabular-nums">
                {buyers.counts[s]}
              </p>
              <p className="text-[11px] text-muted-foreground leading-tight">
                {STATUS_HELP[s]}
              </p>
            </button>
          </DashboardWidget>
        ))}
        <DashboardWidget
          editing={editing}
          hidden={hidden("buyer_volumetricos")}
          id="buyer_volumetricos"
          label="Volumétricos"
          onToggle={toggleWidget}
        >
          <button
            className={cn(
              "h-full w-full rounded-xl border border-violet-500/30 p-3 text-left transition-colors hover:bg-violet-500/5",
              filter === "volumetricos" && "ring-2 ring-violet-500"
            )}
            onClick={() => toggle("volumetricos")}
            type="button"
          >
            <span className="inline-block rounded-full bg-primary px-2 py-0.5 text-primary-foreground text-xs">
              Volumétricos
            </span>
            <p className="mt-1 font-semibold text-2xl tabular-nums">
              {buyers.volumetric}
            </p>
            <p className="text-[11px] text-muted-foreground leading-tight">
              No cuentan en unidades ni puntos de venta
            </p>
          </button>
        </DashboardWidget>
      </div>

      <div
        className="grid gap-3"
        style={{
          gridTemplateColumns:
            "repeat(auto-fit, minmax(min(100%, 22rem), 1fr))",
        }}
      >
        <DashboardWidget
          editing={editing}
          hidden={hidden("buyer_top_up")}
          id="buyer_top_up"
          label="Clientes que más crecieron"
          onToggle={toggleWidget}
        >
          <TopList
            onOpen={onOpenCustomer}
            rows={buyers.topUp}
            title="Los que más crecieron vs. el mes pasado"
            up
          />
        </DashboardWidget>
        <DashboardWidget
          editing={editing}
          hidden={hidden("buyer_top_down")}
          id="buyer_top_down"
          label="Clientes que más cayeron"
          onToggle={toggleWidget}
        >
          <TopList
            onOpen={onOpenCustomer}
            rows={buyers.topDown}
            title="Los que más cayeron vs. el mes pasado"
            up={false}
          />
        </DashboardWidget>
      </div>

      <DashboardWidget
        editing={editing}
        hidden={hidden("buyer_customers")}
        id="buyer_customers"
        label="Detalle de clientes por mes"
        onToggle={toggleWidget}
      >
        <section aria-label="Detalle de clientes por mes" className="space-y-2">
          <h4 className="font-medium text-sm">
            Detalle de clientes por mes · {rows.length}
          </h4>
          {rows.length ? (
            <CustomerTable
              months={buyers.months}
              onOpen={onOpenCustomer}
              onVolumetric={onVolumetric}
              rows={rows}
              volumetricPending={volumetricPending}
            />
          ) : (
            <p className="rounded-xl border p-4 text-muted-foreground text-sm">
              No hay clientes en este estado.
            </p>
          )}
        </section>
      </DashboardWidget>
    </div>
  );
}
