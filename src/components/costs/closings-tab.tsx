"use client";

import { FileXlsIcon, LockSimpleIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import {
  type ClosingDetail,
  type ClosingSummary,
  closeMonthAction,
  getClosingAction,
  listClosingsAction,
  reopenMonthAction,
} from "@/modules/costs/costs.actions";
import { downloadExcel, MONEY_FMT, MONEY2_FMT, NUM_FMT } from "./costs-export";
import { dateTime, money, moneyCents, num, share } from "./costs-format";
import { Tile } from "./costs-parts";

/* Cierre de mes: foto fija del stock valuado al último día de cada mes. */

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

export function monthName(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return `${MONTHS.at(m - 1) ?? ""} ${y}`;
}

/** "noviembre 2026" → "Noviembre 2026" (solo la primera letra). */
const titleMonth = (period: string) => {
  const name = monthName(period);
  return name.charAt(0).toUpperCase() + name.slice(1);
};

function change(current: number, previous: number | undefined): string | null {
  if (!previous) {
    return null;
  }
  const v = (current - previous) / Math.abs(previous);
  return `${v >= 0 ? "▲" : "▼"} ${share(Math.abs(v))} vs. mes anterior`;
}

function exportClosing(d: ClosingDetail, orgName: string) {
  const c = d.closing;
  return downloadExcel({
    title: `Cierre de ${monthName(c.period)}`,
    subtitle: `Stock valuado al ${c.asOf} · ${c.method === "PPP" ? "promedio ponderado" : "PEPS"}`,
    orgName,
    file: `cierre-stock-${c.period}`,
    tiles: [],
    tables: [
      {
        name: "Stock al cierre",
        head: [
          "Producto",
          "Categoría",
          "Proveedor",
          "Cantidad",
          "Costo unit.",
          "Valor",
          "Costo reposición",
          "Valor a reposición",
        ],
        formats: {
          3: NUM_FMT,
          4: MONEY2_FMT,
          5: MONEY_FMT,
          6: MONEY2_FMT,
          7: MONEY_FMT,
        },
        rows: d.items.map((i) => [
          i.product,
          i.category,
          i.supplier,
          i.qty,
          i.unitCost,
          Math.round(i.value),
          i.replacementCost,
          Math.round(i.qty * (i.replacementCost ?? i.unitCost)),
        ]),
      },
    ],
  });
}

function ClosingDetailView({
  detail,
  orgName,
  canManage,
  onReopen,
}: {
  detail: ClosingDetail;
  orgName: string;
  canManage: boolean;
  onReopen: () => void;
}) {
  const c = detail.closing;
  const diff = detail.recalculatedValue - c.totalValue;
  return (
    <div className="space-y-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-lg">{titleMonth(c.period)}</p>
          <p className="text-muted-foreground text-sm">
            Cerrado el {dateTime(c.closedAt)} · stock al {c.asOf}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={() => exportClosing(detail, orgName)}
            variant="outline"
          >
            <FileXlsIcon /> Excel
          </Button>
          {canManage ? (
            <Button onClick={onReopen} variant="ghost">
              Reabrir mes
            </Button>
          ) : null}
        </div>
      </div>
      {Math.abs(diff) >= 1 ? (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
          Desde el cierre se cargaron movimientos con fecha de ese mes: hoy ese
          stock valdría {money(detail.recalculatedValue)} ({diff > 0 ? "+" : ""}
          {money(diff)}). El cierre no cambia; si querés que tome esos
          movimientos, reabrilo y volvé a cerrarlo.
        </p>
      ) : null}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-muted-foreground text-xs">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Producto</th>
              <th className="px-3 py-2 text-right font-medium">Cantidad</th>
              <th className="px-3 py-2 text-right font-medium">Costo unit.</th>
              <th className="px-3 py-2 text-right font-medium">Valor</th>
              <th className="px-3 py-2 text-right font-medium">Reposición</th>
            </tr>
          </thead>
          <tbody>
            {detail.items.slice(0, 100).map((i) => (
              <tr className="border-t" key={i.productId}>
                <td className="px-3 py-2">
                  {i.product}
                  <span className="block text-muted-foreground text-xs">
                    {i.category}
                  </span>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {num(i.qty)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {moneyCents(i.unitCost)}
                </td>
                <td className="px-3 py-2 text-right font-medium tabular-nums">
                  {money(i.value)}
                </td>
                <td className="px-3 py-2 text-right text-muted-foreground tabular-nums">
                  {i.replacementCost === null
                    ? "—"
                    : moneyCents(i.replacementCost)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {detail.items.length > 100 ? (
        <p className="text-muted-foreground text-xs">
          Se muestran los 100 de mayor valor; el Excel trae los{" "}
          {num(detail.items.length)}.
        </p>
      ) : null}
    </div>
  );
}

export function ClosingsTab({
  orgSlug,
  orgName,
}: {
  orgSlug: string;
  orgName: string;
}) {
  const [closings, setClosings] = useState<ClosingSummary[] | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<ClosingDetail | null>(null);

  const load = useCallback(async () => {
    const res = await listClosingsAction(orgSlug);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    setClosings(res.closings);
    setPending(res.pending);
    setCanManage(res.canManage);
  }, [orgSlug]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!open) {
      setDetail(null);
      return;
    }
    let alive = true;
    getClosingAction(orgSlug, open).then((res) => {
      if (!alive) {
        return;
      }
      if (res.success) {
        setDetail(res.detail);
      } else {
        toast.error(res.error);
      }
    });
    return () => {
      alive = false;
    };
  }, [orgSlug, open]);

  const close = async (period: string) => {
    setBusy(true);
    const res = await closeMonthAction(orgSlug, period);
    setBusy(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success(
      `Cerraste ${monthName(period)}: stock valuado en ${money(res.closing.totalValue)}.`
    );
    await load();
    setOpen(period);
  };

  const reopen = async (period: string) => {
    const res = await reopenMonthAction(orgSlug, period);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success(`Reabriste ${monthName(period)}.`);
    setOpen(null);
    await load();
  };

  if (!closings) {
    return <Skeleton className="h-64 w-full" />;
  }

  const last = closings[0];
  return (
    <div className="space-y-4">
      {pending && canManage ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
          <div>
            <p className="font-semibold">
              {titleMonth(pending)} todavía no está cerrado
            </p>
            <p className="text-muted-foreground text-sm">
              Cerrarlo guarda el stock valuado al último día del mes. Después no
              cambia aunque se carguen movimientos atrasados.
            </p>
          </div>
          <Button disabled={busy} onClick={() => close(pending)}>
            {busy ? <Spinner /> : <LockSimpleIcon />} Cerrar{" "}
            {monthName(pending)}
          </Button>
        </div>
      ) : null}

      {last ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile
            label={`Stock al cierre de ${monthName(last.period)}`}
            note={change(last.totalValue, closings[1]?.totalValue) ?? undefined}
            value={money(last.totalValue)}
          />
          <Tile
            label="A costo de reposición"
            note={`diferencia ${money(last.totalReplacement - last.totalValue)}`}
            value={money(last.totalReplacement)}
          />
          <Tile
            label="Costo de lo vendido del mes"
            note={
              last.netSales > 0
                ? `margen ${share((last.netSales - last.cogs) / last.netSales)}`
                : undefined
            }
            value={money(last.cogs)}
          />
          <Tile
            label="Merma del mes"
            tone={last.shrinkage > 0 ? "text-rose-700 dark:text-rose-400" : ""}
            value={money(last.shrinkage)}
          />
        </div>
      ) : (
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground text-sm">
          Todavía no hay meses cerrados.
        </p>
      )}

      {closings.length ? (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-muted-foreground text-xs">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Mes</th>
                <th className="px-3 py-2 text-right font-medium">
                  Stock valuado
                </th>
                <th className="px-3 py-2 text-right font-medium">
                  A reposición
                </th>
                <th className="px-3 py-2 text-right font-medium">Venta neta</th>
                <th className="px-3 py-2 text-right font-medium">
                  Costo vendido
                </th>
                <th className="px-3 py-2 text-right font-medium">Margen</th>
                <th className="px-3 py-2 text-right font-medium">Merma</th>
              </tr>
            </thead>
            <tbody>
              {closings.map((c, i) => (
                <tr
                  className={cn(
                    "cursor-pointer border-t hover:bg-muted/40",
                    open === c.period ? "bg-primary/5" : ""
                  )}
                  key={c.id}
                  onClick={() => setOpen(open === c.period ? null : c.period)}
                >
                  <td className="px-3 py-2 font-medium">
                    {titleMonth(c.period)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {money(c.totalValue)}
                    <span className="block text-muted-foreground text-xs">
                      {change(c.totalValue, closings[i + 1]?.totalValue) ?? ""}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {money(c.totalReplacement)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {money(c.netSales)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {money(c.cogs)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {c.netSales > 0
                      ? share((c.netSales - c.cogs) / c.netSales)
                      : "—"}
                  </td>
                  <td className="px-3 py-2 text-right text-rose-700 tabular-nums dark:text-rose-400">
                    {c.shrinkage ? money(c.shrinkage) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {open && !detail ? <Skeleton className="h-48 w-full" /> : null}
      {detail ? (
        <ClosingDetailView
          canManage={canManage}
          detail={detail}
          onReopen={() => reopen(detail.closing.period)}
          orgName={orgName}
        />
      ) : null}
    </div>
  );
}
