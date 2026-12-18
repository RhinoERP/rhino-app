"use client";

import { FilePdfIcon, FileXlsIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ShrinkageGroup, ShrinkageRow } from "@/modules/costs/costs";
import type { CostsOverview } from "@/modules/costs/costs.actions";
import { monthName } from "./closings-tab";
import {
  downloadExcel,
  downloadPdf,
  type ExportDoc,
  MONEY_FMT,
  NUM_FMT,
} from "./costs-export";
import { dateTime, money, num, type Range, share } from "./costs-format";
import { Tile } from "./costs-parts";

/* Merma y ajustes: lo que se perdió (o sobró) en plata, valuado al Kardex. */

const kindName = (k: ShrinkageRow["kind"]) => {
  if (k === "normal") {
    return "Normal";
  }
  return k === "anormal" ? "Evitable" : "";
};

const exits = (n: number) => `${num(n)} ${n === 1 ? "salida" : "salidas"}`;

function LossBars({
  title,
  rows,
  limit = 8,
}: {
  title: string;
  rows: ShrinkageGroup[];
  limit?: number;
}) {
  const max = Math.max(1, ...rows.map((r) => r.loss));
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="mb-3 font-medium text-sm">{title}</p>
      {rows.length ? (
        <ul className="space-y-2 text-sm">
          {rows.slice(0, limit).map((r) => (
            <li key={r.key}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words">{r.key}</span>
                <span className="shrink-0 font-medium text-rose-700 tabular-nums dark:text-rose-400">
                  {r.loss ? `−${money(r.loss)}` : "—"}
                </span>
              </div>
              <p className="text-muted-foreground text-xs">
                {num(r.count)} {r.count === 1 ? "ajuste" : "ajustes"}
                {r.gain ? ` · sobrante ${money(r.gain)}` : ""}
              </p>
              <div className="mt-1 h-1.5 rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-rose-500"
                  style={{ width: `${(r.loss / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">Sin ajustes.</p>
      )}
    </div>
  );
}

const groupTable = (name: string, rows: ShrinkageGroup[]) => ({
  name,
  head: [name, "Ajustes", "Pérdida", "Sobrante", "Neto"],
  formats: { 1: NUM_FMT, 2: MONEY_FMT, 3: MONEY_FMT, 4: MONEY_FMT },
  rows: rows.map((r) => [
    r.key,
    r.count,
    Math.round(r.loss),
    Math.round(r.gain),
    Math.round(r.gain - r.loss),
  ]),
});

export function ShrinkageTab({
  overview,
  orgName,
  range,
}: {
  overview: CostsOverview;
  orgName: string;
  range: Range;
}) {
  const v = overview.shrinkage;
  const [showAll, setShowAll] = useState(false);
  const cogs = overview.margin.total.cost;
  const sales = overview.margin.total.amount;
  const target = overview.shrinkageTargetPct;
  const ratio = sales > 0 ? v.totals.loss / sales : null;
  const over = ratio !== null && target > 0 && ratio * 100 > target;
  const avoidable = v.byKind.find((g) => g.key === "Evitable")?.loss ?? 0;
  const months = v.byMonth.map((g) => ({ ...g, key: monthName(g.key) }));
  const rows = showAll ? v.rows : v.rows.slice(0, 50);

  const build = (): ExportDoc => ({
    title: "Merma y ajustes de stock",
    subtitle: `Del ${range.from} al ${range.to} · valuado al costo del Kardex`,
    orgName,
    file: `merma-${range.from}-${range.to}`,
    tiles: [
      ["Pérdida por merma", money(v.totals.loss)],
      ["Sobrantes", money(v.totals.gain)],
      ["Neto", money(v.totals.net)],
      [
        "Sobre el costo de lo vendido",
        share(cogs > 0 ? v.totals.loss / cogs : null),
      ],
      ["Sobre las ventas", `${share(ratio)} (objetivo ${num(target)}%)`],
      ["Evitable", money(avoidable)],
    ],
    tables: [
      groupTable("Motivo", v.byMotive),
      groupTable("Tipo", v.byKind),
      groupTable("Usuario", v.byUser),
      groupTable("Producto", v.byProduct),
      groupTable("Depósito", v.byWarehouse),
      groupTable("Mes", v.byMonth),
      {
        name: "Detalle",
        head: [
          "Fecha",
          "Producto",
          "Motivo",
          "Tipo",
          "Detalle",
          "Usuario",
          "Cantidad",
          "Importe",
        ],
        widths: [1.3, 2.4, 1.5, 0.9, 2.2, 1.3, 0.9, 1.1],
        formats: { 6: NUM_FMT, 7: MONEY_FMT },
        rows: v.rows.map((r) => [
          dateTime(r.date),
          r.product,
          r.motive,
          kindName(r.kind),
          r.detail ?? "",
          r.user ?? "",
          r.qty,
          Math.round(r.value),
        ]),
      },
    ],
  });

  if (!v.rows.length) {
    return (
      <p className="rounded-xl border p-8 text-center text-muted-foreground text-sm">
        No hubo mermas ni ajustes de stock en el período. Cargalas con
        “Registrar merma” (también está en la ficha de cada producto).
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end gap-2">
        <Button onClick={() => downloadExcel(build())} variant="outline">
          <FileXlsIcon /> Excel
        </Button>
        <Button
          onClick={() =>
            downloadPdf(build()).catch(() =>
              toast.error("No pude armar el PDF.")
            )
          }
          variant="outline"
        >
          <FilePdfIcon /> PDF
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile
          label="Pérdida por merma"
          note={exits(v.rows.filter((r) => r.value < 0).length)}
          tone="text-rose-700 dark:text-rose-400"
          value={money(v.totals.loss)}
        />
        <Tile
          label="Sobrantes"
          note="ajustes que sumaron stock"
          value={money(v.totals.gain)}
        />
        <Tile
          label="Neto"
          tone={v.totals.net < 0 ? "text-rose-700 dark:text-rose-400" : ""}
          value={money(v.totals.net)}
        />
        <Tile
          label="Merma sobre las ventas"
          note={
            target > 0
              ? `objetivo: menos de ${num(target)}%${over ? " · pasado" : ""}`
              : "pérdida ÷ venta neta"
          }
          tone={over ? "text-rose-700 dark:text-rose-400" : "text-emerald-700"}
          value={share(ratio)}
        />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile
          label="Evitable"
          note="rotura, faltante, inventario"
          tone="text-rose-700 dark:text-rose-400"
          value={money(avoidable)}
        />
        <Tile
          label="Normal"
          note="vencido, peso, degustación"
          value={money(v.byKind.find((g) => g.key === "Normal")?.loss ?? 0)}
        />
        <Tile
          label="Cantidad perdida"
          note="unidades o kilos"
          value={num(v.qtyLost)}
        />
        <Tile
          label="Sobre el costo de lo vendido"
          note="pérdida ÷ costo de lo vendido"
          value={share(cogs > 0 ? v.totals.loss / cogs : null)}
        />
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <LossBars rows={v.byMotive} title="Por motivo" />
        <LossBars rows={v.byProduct} title="Productos con más merma" />
        <LossBars limit={12} rows={months} title="Mes a mes" />
        <LossBars rows={v.byKind} title="Normal o evitable" />
        <LossBars rows={v.byUser} title="Quién la cargó" />
        <LossBars rows={v.byWarehouse} title="Por depósito" />
      </div>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-muted-foreground text-xs">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Fecha</th>
              <th className="px-3 py-2 text-left font-medium">Producto</th>
              <th className="px-3 py-2 text-left font-medium">Motivo</th>
              <th className="px-3 py-2 text-right font-medium">Cantidad</th>
              <th className="px-3 py-2 text-right font-medium">Importe</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr className="border-t" key={r.id}>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                  {dateTime(r.date)}
                </td>
                <td className="px-3 py-2">
                  {r.product}
                  <span className="block text-muted-foreground text-xs">
                    {r.warehouse}
                    {r.user ? ` · ${r.user}` : ""}
                  </span>
                </td>
                <td className="px-3 py-2">
                  {r.motive}
                  {r.kind ? (
                    <span className="ml-1 text-muted-foreground text-xs">
                      ({kindName(r.kind).toLowerCase()})
                    </span>
                  ) : null}
                  {r.detail ? (
                    <span
                      className="block max-w-72 truncate text-muted-foreground text-xs"
                      title={r.detail}
                    >
                      {r.detail}
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {num(r.qty)}
                </td>
                <td
                  className={cn(
                    "px-3 py-2 text-right font-medium tabular-nums",
                    r.value < 0
                      ? "text-rose-700 dark:text-rose-400"
                      : "text-emerald-700"
                  )}
                >
                  {money(r.value)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {v.rows.length > 50 && !showAll ? (
        <Button onClick={() => setShowAll(true)} variant="ghost">
          Ver los {num(v.rows.length)} ajustes
        </Button>
      ) : null}
    </div>
  );
}
