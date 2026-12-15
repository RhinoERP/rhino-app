"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type {
  BreakdownRow,
  CategoryView,
  MonthPoint,
  Progress,
  SupplierView,
  ZoneRow,
} from "@/modules/reports/dashboard";
import { formatShort, formatValue } from "./report-format";

/* Piezas del tablero comercial: avance, evolución, categorías, proveedores
 * clave y resumen por zona. */

export const fmtUnits = (n: number) => formatValue(n, "number");
export const fmtMoney = (n: number) => formatShort(n, "money");
const EXACT_MONEY = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
});
const LONG_MONTH = new Intl.DateTimeFormat("es-AR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const EVOLUTION_LABELS = {
  units: "Unidades vendidas",
  outlets: "Puntos de venta con compra",
  revenue: "Facturación neta",
  kilos: "Kilogramos vendidos",
} as const;
function chartValue(
  value: number,
  measure: "units" | "revenue" | "outlets" | "kilos"
) {
  if (measure === "revenue") {
    return fmtMoney(value);
  }
  return measure === "kilos" ? formatValue(value, "decimal") : fmtUnits(value);
}
function exactChartValue(
  value: number,
  measure: "units" | "revenue" | "outlets" | "kilos"
) {
  if (measure === "revenue") {
    return EXACT_MONEY.format(value);
  }
  return formatValue(value, measure === "kilos" ? "decimal" : "number");
}
const pct = (n: number | null) => (n === null ? "—" : `${Math.round(n)}%`);

/** Verde si llega, ámbar si está cerca, rojo si no. */
export function toneOf(value: number | null): string {
  if (value === null) {
    return "bg-muted-foreground/40";
  }
  if (value >= 100) {
    return "bg-emerald-500";
  }
  return value >= 85 ? "bg-amber-500" : "bg-rose-500";
}

function textToneOf(value: number | null): string {
  if (value === null) {
    return "text-muted-foreground";
  }
  if (value >= 100) {
    return "text-emerald-700 dark:text-emerald-400";
  }
  return value >= 85
    ? "text-amber-700 dark:text-amber-400"
    : "text-rose-700 dark:text-rose-400";
}

/** Barra de avance con la marca de dónde debería estar a esta altura. */
export function ProgressBar({
  value,
  expected,
  tone,
  className,
}: {
  value: number | null;
  expected?: number | null;
  tone: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative h-2 overflow-hidden rounded-full bg-muted",
        className
      )}
    >
      <div
        className={cn("h-full rounded-full transition-all", tone)}
        style={{ width: `${Math.min(100, Math.max(0, value ?? 0))}%` }}
      />
      {expected ? (
        <div
          className="absolute inset-y-0 w-0.5 bg-foreground/60"
          style={{ left: `${Math.min(100, expected)}%` }}
          title="Dónde deberías estar hoy"
        />
      ) : null}
    </div>
  );
}

export function KpiCard({
  title,
  progress,
  format,
  expected,
  unit,
  hint,
}: {
  title: string;
  progress: Progress;
  format: (n: number) => string;
  /** % del mes transcurrido (días hábiles). */
  expected: number;
  unit?: string;
  hint?: string;
}) {
  const judge = progress.trendPct ?? progress.pct;
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-muted-foreground text-sm">{title}</h3>
        {progress.target ? (
          <span className={cn("font-semibold text-sm", textToneOf(judge))}>
            {pct(progress.pct)}
          </span>
        ) : null}
      </div>
      <p className="mt-1 font-semibold text-2xl tabular-nums">
        {format(progress.actual)}
        {progress.target ? (
          <span className="font-normal text-base text-muted-foreground">
            {" "}
            / {format(progress.target)}
          </span>
        ) : null}
      </p>
      {progress.target ? (
        <>
          <ProgressBar
            className="mt-3"
            expected={expected}
            tone={toneOf(judge)}
            value={progress.pct}
          />
          <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
            {progress.trend === null ? null : (
              <div>
                <dt className="text-muted-foreground">Tendencia al cierre</dt>
                <dd className={cn("font-medium", textToneOf(judge))}>
                  {format(progress.trend)} ({pct(progress.trendPct)})
                </dd>
              </div>
            )}
            {progress.dailyPace === null ? null : (
              <div>
                <dt className="text-muted-foreground">Para llegar</dt>
                <dd className="font-medium">
                  {format(progress.dailyPace)}
                  {unit ? ` ${unit}` : ""} por día
                </dd>
              </div>
            )}
          </dl>
        </>
      ) : (
        <p className="mt-3 text-muted-foreground text-xs">
          {hint ?? "Sin objetivo cargado para este mes."}
        </p>
      )}
    </div>
  );
}

/** Evolución de los últimos meses, con el número arriba de cada barra. */
export function EvolutionChart({
  points,
  measure,
  fillHeight = false,
}: {
  points: MonthPoint[];
  measure: "units" | "revenue" | "outlets" | "kilos";
  fillHeight?: boolean;
}) {
  const format = (value: number) => chartValue(value, measure);
  const max = Math.max(1, ...points.map((p) => p[measure] ?? 0));
  return (
    <div
      className={cn(
        "flex h-44 w-full items-end gap-3 px-1",
        fillHeight && "h-full min-h-72 flex-1"
      )}
    >
      {points.map((p, i) => {
        const current = i === points.length - 1;
        const month = LONG_MONTH.format(new Date(`${p.month}-01T12:00:00Z`));
        const value = exactChartValue(p[measure] ?? 0, measure);
        const label = EVOLUTION_LABELS[measure];
        return (
          <Tooltip key={p.month}>
            <TooltipTrigger asChild>
              <button
                aria-label={`${month}: ${label}: ${value}${current ? ". Mes en curso." : ""}`}
                className="flex h-full min-w-0 flex-1 cursor-help flex-col items-center justify-end gap-1 rounded-sm focus-visible:outline-2 focus-visible:outline-primary"
                type="button"
              >
                <span className="font-medium text-xs tabular-nums">
                  {format(p[measure] ?? 0)}
                </span>
                <span
                  className={cn(
                    "w-full max-w-16 rounded-t-md",
                    current ? "bg-primary" : "bg-primary/30"
                  )}
                  style={{
                    height: `${Math.max(2, ((p[measure] ?? 0) / max) * 100)}%`,
                  }}
                />
                <span
                  className={cn(
                    "text-xs",
                    current ? "font-medium" : "text-muted-foreground"
                  )}
                >
                  {p.label}
                  {current ? " (en curso)" : ""}
                </span>
              </button>
            </TooltipTrigger>
            <TooltipContent side="top">
              <p className="font-medium capitalize">{month}</p>
              <p>
                {label}: {value}
              </p>
              {current ? <p>Mes en curso</p> : null}
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}

function CategoryRow({
  category,
  expected,
}: {
  category: CategoryView;
  expected: number;
}) {
  return (
    <details className="group border-b py-2 last:border-b-0">
      <summary className="flex cursor-pointer list-none items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate font-medium text-sm">
              {category.name}
            </span>
            <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
              {fmtUnits(category.units)} u. · {fmtMoney(category.revenue)}
            </span>
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            <div title="Peso en unidades">
              <ProgressBar tone="bg-sky-500" value={category.unitsShare} />
              <span className="text-[11px] text-muted-foreground">
                {pct(category.unitsShare)} de las unidades
              </span>
            </div>
            <div title="Peso en facturación">
              <ProgressBar tone="bg-violet-500" value={category.revenueShare} />
              <span className="text-[11px] text-muted-foreground">
                {pct(category.revenueShare)} de la facturación
              </span>
            </div>
          </div>
          {category.goal ? (
            <div className="mt-1.5">
              <ProgressBar
                expected={expected}
                tone={toneOf(category.goal.trendPct)}
                value={category.goal.pct}
              />
              <span className="text-[11px] text-muted-foreground">
                Objetivo {fmtUnits(category.goal.target ?? 0)} u. ·{" "}
                {pct(category.goal.pct)} · tendencia{" "}
                {pct(category.goal.trendPct)}
              </span>
            </div>
          ) : null}
        </div>
      </summary>
      {category.top.length ? (
        <ol className="mt-2 ml-1 space-y-0.5 text-sm">
          {category.top.map((p, i) => (
            <li className="flex justify-between gap-2" key={p.name}>
              <span className="truncate">
                {i + 1}. {p.name}
              </span>
              <span className="text-muted-foreground tabular-nums">
                {fmtUnits(p.units)} u.
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </details>
  );
}

export function CategoryList({
  categories,
  expected,
}: {
  categories: CategoryView[];
  expected: number;
}) {
  if (!categories.length) {
    return (
      <p className="py-4 text-muted-foreground text-sm">
        No hay ventas este mes.
      </p>
    );
  }
  return (
    <div>
      {categories.map((c) => (
        <CategoryRow category={c} expected={expected} key={c.name} />
      ))}
      <p className="pt-2 text-muted-foreground text-xs">
        Tocá una categoría para ver su top 5 de productos.
      </p>
    </div>
  );
}

type BreakdownMeasure = "units" | "outlets" | "revenue" | "kilos";
const MONTH_OPACITY = [0.3, 0.5, 0.7, 1];

function BreakdownBars({
  row,
  months,
  measure,
  max,
}: {
  row: BreakdownRow;
  months: MonthPoint[];
  measure: BreakdownMeasure;
  max: number;
}) {
  const format = (value: number) => chartValue(value, measure);
  return (
    <div className="rounded-lg border p-3">
      <h4 className="truncate font-medium text-sm" title={row.name}>
        {row.name}
      </h4>
      <ul className="mt-2 space-y-1.5">
        {row.months.map((month, index) => {
          const value = month[measure] ?? 0;
          return (
            <li
              className="flex items-center gap-2"
              key={months[index]?.month}
              title={`${row.name} · ${months[index]?.label}: ${fmtUnits(month.units)} u. · ${fmtUnits(month.kilos ?? 0)} KG · ${fmtUnits(month.outlets)} PDV · ${EXACT_MONEY.format(month.revenue)} netos`}
            >
              <span className="w-12 shrink-0 text-muted-foreground text-xs">
                {months[index]?.label}
              </span>
              <div className="h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{
                    width: `${(value / max) * 100}%`,
                    opacity: MONTH_OPACITY[index] ?? 1,
                  }}
                />
              </div>
              <span className="w-16 shrink-0 text-right font-medium text-xs tabular-nums">
                {format(value)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Barras con escala compartida para comparar los cuatro meses sin leer una tabla. */
export function MonthlyBreakdownChart({
  months,
  rows,
  measure,
}: {
  months: MonthPoint[];
  rows: BreakdownRow[];
  measure: BreakdownMeasure;
}) {
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  if (!rows.length) {
    return (
      <p className="py-4 text-muted-foreground text-sm">
        No hay ventas en estos meses.
      </p>
    );
  }
  const filtered = rows
    .filter((row) =>
      row.name
        .toLocaleLowerCase("es")
        .includes(query.trim().toLocaleLowerCase("es"))
    )
    .sort(
      (a, b) =>
        b.months.reduce((sum, month) => sum + (month[measure] ?? 0), 0) -
          a.months.reduce((sum, month) => sum + (month[measure] ?? 0), 0) ||
        a.name.localeCompare(b.name, "es")
    );
  const visible = showAll ? filtered : filtered.slice(0, 10);
  const max = Math.max(
    1,
    ...visible.flatMap((row) => row.months.map((month) => month[measure] ?? 0))
  );
  return (
    <div className="space-y-3">
      {rows.length > 10 ? (
        <Input
          aria-label="Buscar en el desglose"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar..."
          value={query}
        />
      ) : null}
      <div className="max-h-[440px] space-y-3 overflow-y-auto pr-1">
        {visible.map((row) => (
          <BreakdownBars
            key={row.key}
            max={max}
            measure={measure}
            months={months}
            row={row}
          />
        ))}
      </div>
      {visible.length ? null : (
        <p className="text-muted-foreground text-sm">No hay coincidencias.</p>
      )}
      {!showAll && filtered.length > visible.length ? (
        <Button onClick={() => setShowAll(true)} size="sm" variant="outline">
          Ver los {filtered.length - visible.length} restantes
        </Button>
      ) : null}
    </div>
  );
}

function GoalCell({
  progress,
  expected,
}: {
  progress: Progress;
  expected: number;
}) {
  return (
    <div className="min-w-28">
      <span className="tabular-nums">
        {fmtUnits(progress.actual)}
        {progress.target ? (
          <span className="text-muted-foreground">
            {" "}
            / {fmtUnits(progress.target)}
          </span>
        ) : null}
      </span>
      {progress.target ? (
        <ProgressBar
          className="mt-1 h-1.5"
          expected={progress.trend === null ? null : expected}
          tone={toneOf(progress.trendPct ?? progress.pct)}
          value={progress.pct}
        />
      ) : null}
    </div>
  );
}

export function SupplierCard({
  supplier,
  expected,
}: {
  supplier: SupplierView;
  expected: number;
}) {
  return (
    <div className="rounded-xl border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">{supplier.name}</h3>
        <span className="text-muted-foreground text-sm">
          {fmtUnits(supplier.units)} u. este mes
        </span>
      </div>
      <div className="mt-2 text-sm">
        <span className="text-muted-foreground">
          Clientes que le compran algo:{" "}
        </span>
        <GoalCell expected={expected} progress={supplier.customers} />
      </div>
      {supplier.brands.length ? (
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="text-left text-muted-foreground text-xs">
              <th className="pb-1 font-normal">Marca</th>
              <th className="pb-1 font-normal">Clientes compradores</th>
              <th className="pb-1 font-normal">Unidades</th>
            </tr>
          </thead>
          <tbody>
            {supplier.brands.map((b) => (
              <tr className="border-t align-top" key={b.ref}>
                <td className="py-1.5 pr-2">{b.ref}</td>
                <td className="py-1.5 pr-2">
                  <GoalCell expected={expected} progress={b.customers} />
                </td>
                <td className="py-1.5">
                  <GoalCell expected={expected} progress={b.units} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}

export function ZonesTable({
  zones,
  expected,
  onOpen,
}: {
  zones: ZoneRow[];
  expected: number;
  onOpen: (sellerId: string) => void;
}) {
  const suppliers = zones[0]?.suppliers.map((s) => s.name) ?? [];
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="text-left text-muted-foreground text-xs">
            <th className="pb-2 font-normal">Zona</th>
            <th className="pb-2 font-normal">Unidades</th>
            <th className="pb-2 font-normal">Puntos de venta</th>
            <th className="pb-2 font-normal">Facturación neta</th>
            {suppliers.map((s) => (
              <th className="pb-2 font-normal" key={s}>
                {s} (cl. / u.)
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {zones.map((z) => (
            <tr className="border-t align-top" key={z.sellerId}>
              <td className="py-2 pr-3">
                <button
                  className="text-left font-medium underline-offset-2 hover:underline"
                  onClick={() => onOpen(z.sellerId)}
                  type="button"
                >
                  {z.name}
                </button>
              </td>
              <td className="py-2 pr-3">
                <GoalCell expected={expected} progress={z.units} />
              </td>
              <td className="py-2 pr-3">
                <GoalCell expected={expected} progress={z.outlets} />
              </td>
              <td className="py-2 pr-3 tabular-nums">
                {fmtMoney(z.revenue.actual)}
                {z.revenue.target ? (
                  <span className="text-muted-foreground">
                    {" "}
                    / {fmtMoney(z.revenue.target)}
                  </span>
                ) : null}
              </td>
              {z.suppliers.map((s) => (
                <td className="py-2 pr-3 tabular-nums" key={s.name}>
                  {fmtUnits(s.customers)} / {fmtUnits(s.units)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
