"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { WEEKDAY_LABELS } from "@/modules/pos-reports/pos-reports";
import type { PosReport } from "@/modules/pos-reports/pos-reports.service";
import {
  AlertCard,
  DailyBars,
  Heatmap,
  KpiTile,
  marginTone,
  money,
  moneyShort,
  num,
  pct,
  ShareList,
} from "./pos-report-parts";

const count = (n: number, one: string, many: string) =>
  `${num(n)} ${n === 1 ? one : many}`;

function Section({
  title,
  note,
  children,
  className,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-xl border bg-card p-4", className)}>
      <h3 className="font-semibold">{title}</h3>
      {note ? (
        <p className="mb-3 text-muted-foreground text-xs">{note}</p>
      ) : (
        <div className="mb-3" />
      )}
      {children}
    </section>
  );
}

function timeNote(report: PosReport): string {
  const t = report.time;
  const parts: string[] = [];
  if (t.peakHour !== null) {
    parts.push(`Pico a las ${t.peakHour} h`);
  }
  if (t.bestWindow) {
    parts.push(
      `de ${t.bestWindow.from} a ${t.bestWindow.to} h se vende el ${pct(t.bestWindow.share)}`
    );
  }
  if (t.bestWeekday !== null) {
    parts.push(`el día más fuerte es el ${WEEKDAY_LABELS[t.bestWeekday]}`);
  }
  return parts.length ? `${parts.join("; ")}.` : "Sin ventas en el período.";
}

export function SummaryTab({ report }: { report: PosReport }) {
  const k = report.kpis;
  const p = report.previousKpis;
  const y = report.lastYearKpis;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <KpiTile
          current={k.total}
          label="Vendido"
          lastYear={y.total}
          note={`Neto sin impuestos ${moneyShort(k.net)}`}
          previous={p.total}
          value={money(k.total)}
        />
        <KpiTile
          current={k.tickets}
          label="Tickets"
          lastYear={y.tickets}
          previous={p.tickets}
          value={num(k.tickets)}
        />
        <KpiTile
          current={k.avgTicket}
          label="Ticket promedio"
          lastYear={y.avgTicket}
          note={`${num(k.itemsPerTicket)} ítems por ticket`}
          previous={p.avgTicket}
          value={money(k.avgTicket)}
        />
        <KpiTile
          current={k.units}
          label="Unidades vendidas"
          lastYear={y.units}
          note={count(
            k.distinctProducts,
            "producto distinto",
            "productos distintos"
          )}
          previous={p.units}
          value={num(k.units)}
        />
        <KpiTile
          label="Margen bruto"
          note={
            k.marginAmount === null
              ? "Falta cargar costos"
              : `${moneyShort(k.marginAmount)} · costo actual, ${pct(k.costCoverage)} con costo`
          }
          value={pct(k.marginPct)}
        />
        <KpiTile
          label="Descuentos y promos"
          note={`${pct(k.discountPct)} de lo vendido`}
          value={money(k.discounts)}
        />
        <KpiTile
          label="Devoluciones"
          note={count(k.returnsCount, "devolución", "devoluciones")}
          value={money(k.returnsAmount)}
        />
        <KpiTile
          label="Anulados"
          note={count(k.voidedCount, "ticket", "tickets")}
          value={money(k.voidedAmount)}
        />
        <KpiTile
          label="Cobrado"
          note={
            k.total - k.collected > 1
              ? `${money(k.total - k.collected)} sin cobro registrado`
              : "Todo cobrado"
          }
          value={money(k.collected)}
        />
        <KpiTile
          label="Faltantes de caja"
          note={`Sobrantes ${money(report.cash.surplus)}`}
          value={money(report.cash.shortage)}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section
          note="Barra llena: este período. Clara: el período anterior, día por día."
          title="Venta por día"
        >
          <DailyBars days={report.time.byDay} previous={report.previousByDay} />
        </Section>
        <Section note={timeNote(report)} title="Cuándo se vende (día y hora)">
          <Heatmap heat={report.time.heat} />
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="Cómo pagaron">
          <ShareList countLabel="cobros" rows={report.payments} />
        </Section>
        <Section title="Por cajero">
          <ShareList countLabel="tickets" rows={report.cashiers} />
        </Section>
        <Section title="Por caja">
          <ShareList countLabel="tickets" rows={report.registers} />
        </Section>
      </div>
    </div>
  );
}

const SHOWN = 100;

export function ProductsTab({ report }: { report: PosReport }) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const rows = report.products.products.filter(
    (p) =>
      !term ||
      p.name.toLowerCase().includes(term) ||
      p.category.toLowerCase().includes(term)
  );
  const { pareto } = report.products;
  return (
    <div className="space-y-4">
      <p className="rounded-xl border bg-primary/5 p-3 text-sm">
        <strong>{num(pareto.count)}</strong> de {num(pareto.of)} productos hacen
        el 80% de la venta. Son los que nunca pueden faltar en la góndola.
      </p>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Section
          note="Neto sin impuestos. Margen con el costo actual."
          title="Productos"
        >
          <Input
            className="mb-3"
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar producto o familia"
            value={query}
          />
          <div className="max-h-[520px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card text-left text-muted-foreground text-xs">
                <tr>
                  <th className="py-1 font-normal">Producto</th>
                  <th className="py-1 text-right font-normal">Cantidad</th>
                  <th className="py-1 text-right font-normal">Vendido</th>
                  <th className="py-1 text-right font-normal">% venta</th>
                  <th className="py-1 text-right font-normal">Margen</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, SHOWN).map((p) => (
                  <tr className="border-t" key={p.id}>
                    <td className="py-1.5 pr-2">
                      {p.name}
                      <span className="block text-muted-foreground text-xs">
                        {p.category}
                      </span>
                    </td>
                    <td className="py-1.5 text-right tabular-nums">
                      {num(p.quantity)}
                    </td>
                    <td className="py-1.5 text-right tabular-nums">
                      {money(p.net)}
                    </td>
                    <td className="py-1.5 text-right tabular-nums">
                      {pct(p.share)}
                    </td>
                    <td
                      className={cn(
                        "py-1.5 text-right tabular-nums",
                        marginTone(p.marginPct)
                      )}
                    >
                      {pct(p.marginPct)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > SHOWN ? (
              <p className="pt-2 text-muted-foreground text-xs">
                Se ven los primeros {SHOWN}. Descargá el Excel para ver todos.
              </p>
            ) : null}
          </div>
        </Section>
        <Section
          note="Neto, unidades y margen por familia."
          title="Por familia"
        >
          <ul className="space-y-2 text-sm">
            {report.products.categories.map((c) => (
              <li key={c.name}>
                <div className="flex justify-between gap-2">
                  <span className="truncate font-medium">{c.name}</span>
                  <span className="tabular-nums">{money(c.net)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground text-xs">
                  <span>
                    {num(c.quantity)} u. · {pct(c.share)} de la venta
                  </span>
                  <span className={marginTone(c.marginPct)}>
                    margen {pct(c.marginPct)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}

const DATE_TIME = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Argentina/Buenos_Aires",
});

function diffTone(value: number | null): string {
  if (value === null || Math.abs(value) < 1) {
    return "";
  }
  return value < 0
    ? "text-rose-700 dark:text-rose-400 font-medium"
    : "text-amber-700 dark:text-amber-400";
}

export function CashTab({ report }: { report: PosReport }) {
  const { cash } = report;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiTile label="Faltantes" value={money(cash.shortage)} />
        <KpiTile label="Sobrantes" value={money(cash.surplus)} />
        <KpiTile
          label="Cierres"
          value={num(cash.closings.length - cash.open)}
        />
        <KpiTile label="Cajas abiertas" value={num(cash.open)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <Section
          note="Suma de diferencias al cerrar la caja."
          title="Por cajero"
        >
          {cash.byCashier.length ? (
            <ul className="space-y-2 text-sm">
              {cash.byCashier.map((c) => (
                <li className="flex justify-between gap-2" key={c.cashier}>
                  <span>
                    {c.cashier}
                    <span className="block text-muted-foreground text-xs">
                      {count(c.closings, "cierre", "cierres")}
                    </span>
                  </span>
                  <span className="text-right tabular-nums">
                    <span className={diffTone(-c.shortage)}>
                      −{money(c.shortage)}
                    </span>
                    <span className="block text-muted-foreground text-xs">
                      +{money(c.surplus)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">
              Sin cierres en el período.
            </p>
          )}
        </Section>
        <Section title="Cierres de caja">
          <div className="max-h-[480px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card text-left text-muted-foreground text-xs">
                <tr>
                  <th className="py-1 font-normal">Apertura</th>
                  <th className="py-1 font-normal">Caja · cajero</th>
                  <th className="py-1 text-right font-normal">Esperado</th>
                  <th className="py-1 text-right font-normal">Contado</th>
                  <th className="py-1 text-right font-normal">Diferencia</th>
                </tr>
              </thead>
              <tbody>
                {cash.closings.map((c) => (
                  <tr className="border-t" key={c.id}>
                    <td className="py-1.5 pr-2">
                      {DATE_TIME.format(new Date(c.openedAt))}
                      {c.closedAt ? null : (
                        <span className="block text-amber-700 text-xs dark:text-amber-400">
                          Abierta
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 pr-2">
                      {c.register}
                      <span className="block text-muted-foreground text-xs">
                        {c.cashier}
                      </span>
                    </td>
                    <td className="py-1.5 text-right tabular-nums">
                      {c.expected === null ? "—" : money(c.expected)}
                    </td>
                    <td className="py-1.5 text-right tabular-nums">
                      {c.real === null ? "—" : money(c.real)}
                    </td>
                    <td
                      className={cn(
                        "py-1.5 text-right tabular-nums",
                        diffTone(c.difference)
                      )}
                    >
                      {c.difference === null ? "—" : money(c.difference)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {cash.closings.length ? null : (
              <p className="py-4 text-muted-foreground text-sm">
                No hubo aperturas de caja en el período.
              </p>
            )}
          </div>
        </Section>
      </div>
    </div>
  );
}

export function AlertsTab({ report }: { report: PosReport }) {
  if (!report.alerts.length) {
    return (
      <p className="rounded-xl border p-6 text-muted-foreground text-sm">
        Todo en orden: no encontramos nada para revisar en este período.
      </p>
    );
  }
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {report.alerts.map((a) => (
        <AlertCard alert={a} key={a.id} />
      ))}
    </div>
  );
}
