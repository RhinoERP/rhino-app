"use client";

import { cn } from "@/lib/utils";
import {
  change,
  type HeatCell,
  type PosAlert,
  type ShareRow,
  WEEKDAY_LABELS,
} from "@/modules/pos-reports/pos-reports";

/** "cobros" → "cobro", "tickets" → "ticket". */
const SINGULAR_S = /s$/;

/* Piezas de los reportes del local. */

const MONEY = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});
const NUMBER = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

export const money = (n: number) => MONEY.format(n);
export const num = (n: number) => NUMBER.format(n);
export const pct = (n: number | null) =>
  n === null ? "—" : `${NUMBER.format(n)}%`;

export function moneyShort(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) {
    return `$${NUMBER.format(n / 1_000_000)}M`;
  }
  if (abs >= 10_000) {
    return `$${NUMBER.format(n / 1000)}k`;
  }
  return money(n);
}

function Delta({ value, label }: { value: number | null; label: string }) {
  if (value === null) {
    return <span className="text-muted-foreground">{label}: sin datos</span>;
  }
  const up = value >= 0;
  return (
    <span
      className={cn(
        up
          ? "text-emerald-700 dark:text-emerald-400"
          : "text-rose-700 dark:text-rose-400"
      )}
    >
      {up ? "▲" : "▼"} {NUMBER.format(Math.abs(value))}% {label}
    </span>
  );
}

export function KpiTile({
  label,
  value,
  note,
  current,
  previous,
  lastYear,
  inverse = false,
}: {
  label: string;
  value: string;
  note?: string;
  current?: number;
  previous?: number;
  lastYear?: number;
  /** Bajar es bueno (anulados, faltantes). */
  inverse?: boolean;
}) {
  const vsPrev =
    current === undefined ? null : change(current, previous ?? null);
  const vsYear =
    current === undefined ? null : change(current, lastYear ?? null);
  const flip = (v: number | null) => (inverse && v !== null ? -v : v);
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="mt-1 font-semibold text-xl tabular-nums">{value}</p>
      {note ? <p className="text-muted-foreground text-xs">{note}</p> : null}
      {current === undefined ? null : (
        <div className="mt-2 flex flex-col text-[11px]">
          <Delta label="vs. anterior" value={flip(vsPrev)} />
          <Delta label="vs. año pasado" value={flip(vsYear)} />
        </div>
      )}
    </div>
  );
}

/** Venta por día: el período contra el anterior, alineados por posición. */
export function DailyBars({
  days,
  previous,
}: {
  days: { day: string; total: number }[];
  previous: { day: string; total: number }[];
}) {
  const max = Math.max(
    1,
    ...days.map((d) => d.total),
    ...previous.map((d) => d.total)
  );
  if (!days.length) {
    return (
      <p className="py-6 text-muted-foreground text-sm">
        Sin ventas en el período.
      </p>
    );
  }
  return (
    <div className="flex h-44 items-end gap-1 overflow-x-auto">
      {days.map((d, i) => {
        const prev = previous[i]?.total ?? 0;
        return (
          <div
            className="flex h-full min-w-4 max-w-14 flex-1 flex-col items-center justify-end gap-1"
            key={d.day}
            title={`${d.day}: ${money(d.total)} (anterior ${money(prev)})`}
          >
            <div className="flex h-full w-full items-end gap-px">
              <div
                className="w-1/2 rounded-t-sm bg-primary/25"
                style={{ height: `${(prev / max) * 100}%` }}
              />
              <div
                className="w-1/2 rounded-t-sm bg-primary"
                style={{ height: `${Math.max(1, (d.total / max) * 100)}%` }}
              />
            </div>
            <span className="text-[10px] text-muted-foreground">
              {d.day.slice(8, 10)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Mapa de calor: día de la semana × hora, por importe vendido. */
export function Heatmap({ heat }: { heat: HeatCell[][] }) {
  const hours = Array.from({ length: 24 }, (_, h) => h).filter((h) =>
    heat.some((row) => row[h]?.tickets)
  );
  const max = Math.max(1, ...heat.flat().map((c) => c.total));
  if (!hours.length) {
    return (
      <p className="py-6 text-muted-foreground text-sm">
        Sin ventas en el período.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="text-[11px]">
        <thead>
          <tr>
            <th />
            {hours.map((h) => (
              <th className="px-0.5 font-normal text-muted-foreground" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {heat.map((row, d) => (
            <tr key={WEEKDAY_LABELS[d]}>
              <td className="pr-2 text-muted-foreground">
                {WEEKDAY_LABELS[d]}
              </td>
              {hours.map((h) => {
                const cell = row[h] ?? { total: 0, tickets: 0 };
                const intensity = cell.total / max;
                return (
                  <td className="p-0.5" key={h}>
                    <div
                      className="size-6 rounded-sm"
                      style={{
                        background:
                          cell.total > 0
                            ? `color-mix(in oklab, var(--primary) ${Math.round(15 + intensity * 85)}%, transparent)`
                            : "var(--muted)",
                      }}
                      title={`${WEEKDAY_LABELS[d]} ${h} h: ${money(cell.total)} · ${cell.tickets} ${cell.tickets === 1 ? "ticket" : "tickets"}`}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ShareList({
  rows,
  countLabel,
}: {
  rows: ShareRow[];
  countLabel: string;
}) {
  if (!rows.length) {
    return <p className="text-muted-foreground text-sm">Sin datos.</p>;
  }
  return (
    <ul className="space-y-2 text-sm">
      {rows.map((r) => (
        <li key={r.name}>
          <div className="flex justify-between gap-2">
            <span className="truncate">{r.name}</span>
            <span className="shrink-0 tabular-nums">
              {money(r.amount)}{" "}
              <span className="text-muted-foreground text-xs">
                {pct(r.share)} · {num(r.count)}{" "}
                {r.count === 1
                  ? countLabel.replace(SINGULAR_S, "")
                  : countLabel}
              </span>
            </span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${Math.min(100, r.share)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

const LEVEL_STYLE: Record<PosAlert["level"], string> = {
  alta: "border-rose-500/40 bg-rose-500/5",
  media: "border-amber-500/40 bg-amber-500/5",
  info: "border-sky-500/30 bg-sky-500/5",
};

const LEVEL_LABEL: Record<PosAlert["level"], string> = {
  alta: "Urgente",
  media: "Revisar",
  info: "Para mirar",
};

export function AlertCard({ alert }: { alert: PosAlert }) {
  return (
    <div className={cn("rounded-xl border p-4", LEVEL_STYLE[alert.level])}>
      <p className="font-medium text-muted-foreground text-xs">
        {LEVEL_LABEL[alert.level]}
      </p>
      <p className="font-semibold">{alert.title}</p>
      <p className="mt-1 text-muted-foreground text-sm">{alert.detail}</p>
      {alert.items.length ? (
        <ul className="mt-2 list-disc pl-5 text-sm">
          {alert.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function marginTone(value: number | null): string {
  if (value === null) {
    return "text-muted-foreground";
  }
  if (value < 0) {
    return "text-rose-700 dark:text-rose-400 font-medium";
  }
  return value < 15 ? "text-amber-700 dark:text-amber-400" : "";
}
