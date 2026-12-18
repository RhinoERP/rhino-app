"use client";

import { cn } from "@/lib/utils";
import type { CostAlert, GroupTotal } from "@/modules/costs/costs";
import { money, num, share } from "./costs-format";

/* Piezas de la pantalla de Costos. */

export function Tile({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: string;
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className={cn("mt-1 font-semibold text-xl tabular-nums", tone)}>
        {value}
      </p>
      {note ? <p className="text-muted-foreground text-xs">{note}</p> : null}
    </div>
  );
}

export function GroupBars({
  title,
  rows,
  limit = 8,
}: {
  title: string;
  rows: GroupTotal[];
  limit?: number;
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="mb-3 font-medium text-sm">{title}</p>
      {rows.length ? (
        <ul className="space-y-2 text-sm">
          {rows.slice(0, limit).map((r) => (
            <li key={r.key}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words">{r.key}</span>
                <span className="shrink-0 font-medium tabular-nums">
                  {money(r.value)}
                </span>
              </div>
              <p className="text-muted-foreground text-xs tabular-nums">
                {share(r.share)} del total · {num(r.qty)} en stock
              </p>
              <div className="mt-1 h-1.5 rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{
                    width: `${Math.max(0, Math.min(100, r.share * 100))}%`,
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">Sin datos.</p>
      )}
    </div>
  );
}

const LEVEL_STYLE: Record<CostAlert["level"], string> = {
  urgente: "border-rose-500/40 bg-rose-500/5",
  revisar: "border-amber-500/40 bg-amber-500/5",
  info: "border-sky-500/30 bg-sky-500/5",
};

const LEVEL_LABEL: Record<CostAlert["level"], string> = {
  urgente: "Urgente",
  revisar: "Revisar",
  info: "Para mirar",
};

export function AlertCard({ alert }: { alert: CostAlert }) {
  return (
    <div className={cn("rounded-xl border p-4", LEVEL_STYLE[alert.level])}>
      <p className="font-medium text-muted-foreground text-xs">
        {LEVEL_LABEL[alert.level]}
      </p>
      <p className="font-semibold">{alert.title}</p>
      <p className="mt-1 text-muted-foreground text-sm">{alert.detail}</p>
      {alert.items.length ? (
        <ul className="mt-2 space-y-1 text-sm">
          {alert.items.map((item) => (
            <li className="flex justify-between gap-3" key={item.label}>
              <span className="truncate">{item.label}</span>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {item.value}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
