"use client";

import { HandshakeIcon, TrashIcon } from "@phosphor-icons/react";
import { useState, useTransition } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  addPaymentPromiseAction,
  cancelPaymentPromiseAction,
  saveCollectionSettingsAction,
} from "@/modules/commercial-ai/actions/collections.actions";
import type {
  CollectionStage,
  GroupRow,
  MonthRow,
  PromiseRow,
  StageCustomer,
} from "@/modules/commercial-ai/reports/collections";
import type { CollectionSettings } from "@/modules/commercial-ai/reports/collections.service";
import { formatDate } from "../shared";
import { fmtMoney } from "./dashboard-parts";
import { formatValue } from "./report-format";

/* Piezas del tablero de cobranzas. */

export const money = (n: number) => formatValue(n, "money");
export const pct = (n: number | null) =>
  n === null
    ? "—"
    : `${(n * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 })}%`;
export const days = (n: number | null) =>
  n === null ? "—" : `${Math.round(n)} días`;

const MONTH_SHORT = new Intl.DateTimeFormat("es-AR", {
  month: "short",
  timeZone: "UTC",
});
const monthLabel = (m: string) =>
  MONTH_SHORT.format(new Date(`${m}-15T00:00:00Z`)).replace(".", "");

export function Stat({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: "good" | "bad" | null;
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-muted-foreground text-sm">{label}</p>
      <p
        className={cn(
          "mt-1 font-semibold text-2xl tabular-nums",
          tone === "bad" && "text-rose-700 dark:text-rose-400",
          tone === "good" && "text-emerald-700 dark:text-emerald-400"
        )}
      >
        {value}
      </p>
      {note ? (
        <p className="mt-1 text-muted-foreground text-xs">{note}</p>
      ) : null}
    </div>
  );
}

/** Proyectado vs cobrado (barras) y % vencido (línea), mes a mes. */
export function CollectionsChart({ months }: { months: MonthRow[] }) {
  const data = months.map((m) => ({
    mes: monthLabel(m.month),
    proyectado: Math.round(m.proyectado),
    cobrado: Math.round(m.cobradoProyectado),
    vencido:
      m.pctVencido === null ? null : Math.round(m.pctVencido * 1000) / 10,
  }));
  return (
    <div className="h-72 px-2 pb-3">
      <ResponsiveContainer height="100%" width="100%">
        <ComposedChart data={data} margin={{ top: 10, right: 10, left: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="mes" fontSize={12} tickLine={false} />
          <YAxis
            fontSize={11}
            tickFormatter={(v) => fmtMoney(Number(v))}
            tickLine={false}
            width={64}
            yAxisId="m"
          />
          <YAxis
            fontSize={11}
            orientation="right"
            tickFormatter={(v) => `${v}%`}
            tickLine={false}
            width={40}
            yAxisId="p"
          />
          <Tooltip
            formatter={(value, name) =>
              name === "% vencido"
                ? [`${value}%`, name]
                : [money(Number(value)), name]
            }
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar
            dataKey="proyectado"
            fill="var(--muted-foreground)"
            fillOpacity={0.35}
            name="A cobrar en el mes"
            radius={[3, 3, 0, 0]}
            yAxisId="m"
          />
          <Bar
            dataKey="cobrado"
            fill="var(--chart-2, #0ea5a4)"
            name="Cobrado de eso"
            radius={[3, 3, 0, 0]}
            yAxisId="m"
          />
          <Line
            dataKey="vencido"
            dot={{ r: 3 }}
            name="% vencido"
            stroke="#e11d48"
            strokeWidth={2}
            type="monotone"
            yAxisId="p"
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MonthsTable({ months }: { months: MonthRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-muted-foreground text-xs">
          <tr>
            <th className="px-3 py-2 text-left font-medium">Mes</th>
            <th className="px-3 py-2 text-right font-medium">Facturado</th>
            <th className="px-3 py-2 text-right font-medium">Cobrado</th>
            <th className="px-3 py-2 text-right font-medium">A cobrar</th>
            <th className="px-3 py-2 text-right font-medium">Efectividad</th>
            <th className="px-3 py-2 text-right font-medium">
              Vencido al cierre
            </th>
            <th className="px-3 py-2 text-right font-medium">% vencido</th>
            <th className="px-3 py-2 text-right font-medium">DSO</th>
          </tr>
        </thead>
        <tbody>
          {[...months].reverse().map((m) => (
            <tr className="border-t" key={m.month}>
              <td className="px-3 py-2 capitalize">
                {monthLabel(m.month)} {m.month.slice(0, 4)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {money(m.facturado)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {money(m.cobrado)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {money(m.proyectado)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {pct(m.efectividad)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {money(m.vencido)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {pct(m.pctVencido)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {days(m.dso)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function GroupTable({
  rows,
  label,
}: {
  rows: GroupRow[];
  label: string;
}) {
  if (!rows.length) {
    return (
      <p className="px-4 pb-4 text-muted-foreground text-sm">Sin datos.</p>
    );
  }
  return (
    <div className="max-h-[420px] overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-muted text-muted-foreground text-xs">
          <tr>
            <th className="px-3 py-2 text-left font-medium">{label}</th>
            <th className="px-3 py-2 text-right font-medium">Saldo</th>
            <th className="px-3 py-2 text-right font-medium">Vencido</th>
            <th className="px-3 py-2 text-right font-medium">% vencido</th>
            <th className="px-3 py-2 text-right font-medium">DSO</th>
            <th className="px-3 py-2 text-right font-medium">
              Días reales de cobro
            </th>
            <th className="px-3 py-2 text-right font-medium">
              Cobrado 90 días
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr className="border-t" key={r.key}>
              <td className="px-3 py-2">
                {r.key}
                {r.clientes > 1 ? (
                  <span className="ml-1 text-muted-foreground text-xs">
                    ({r.clientes} clientes)
                  </span>
                ) : null}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {money(r.saldo)}
              </td>
              <td
                className={cn(
                  "px-3 py-2 text-right tabular-nums",
                  r.vencido > 0 && "text-rose-700 dark:text-rose-400"
                )}
              >
                {money(r.vencido)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {pct(r.pctVencido)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {days(r.dso)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {days(r.diasCobro)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {money(r.cobrado90)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const STATUS_TONE: Record<PromiseRow["status"], string> = {
  pendiente:
    "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  cumplido:
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  incumplido: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300",
};

/** Clientes vencidos agrupados por etapa de gestión. */
export function StagesPanel({
  customers,
  stages,
  onPromise,
  onOpenCustomer,
}: {
  customers: StageCustomer[];
  stages: CollectionStage[];
  onPromise: (c: StageCustomer) => void;
  onOpenCustomer: (id: string) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  if (!customers.length) {
    return (
      <p className="px-4 pb-4 text-muted-foreground text-sm">
        No hay clientes con deuda vencida. 🎉
      </p>
    );
  }
  return (
    <div className="space-y-2 px-4 pb-4">
      {[...stages].reverse().map((stage) => {
        const list = customers.filter((c) => c.stage.label === stage.label);
        if (!list.length) {
          return null;
        }
        const total = list.reduce((s, c) => s + c.vencido, 0);
        const expanded = open === stage.label;
        return (
          <div className="rounded-lg border" key={stage.label}>
            <button
              className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left"
              onClick={() => setOpen(expanded ? null : stage.label)}
              type="button"
            >
              <span>
                <span className="font-medium">{stage.label}</span>
                <span className="ml-2 text-muted-foreground text-xs">
                  desde {stage.days} {stage.days === 1 ? "día" : "días"} ·{" "}
                  {stage.action}
                </span>
              </span>
              <span className="text-sm tabular-nums">
                {list.length} {list.length === 1 ? "cliente" : "clientes"} ·{" "}
                <span className="font-medium text-rose-700 dark:text-rose-400">
                  {money(total)}
                </span>
              </span>
            </button>
            {expanded ? (
              <ul className="border-t">
                {list.map((c) => (
                  <li
                    className="flex items-center justify-between gap-3 border-t px-3 py-2 text-sm first:border-t-0"
                    key={c.customerId}
                  >
                    <button
                      className="min-w-0 flex-1 text-left hover:underline"
                      onClick={() => onOpenCustomer(c.customerId)}
                      type="button"
                    >
                      <span className="font-medium">{c.cliente}</span>
                      <span className="block text-muted-foreground text-xs">
                        {c.vendedor} · {c.zona} · {c.diasVencido} días · último
                        cobro {formatDate(c.ultimoCobro)}
                      </span>
                    </button>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="text-right tabular-nums">
                        {money(c.vencido)}
                        <span className="block text-muted-foreground text-xs">
                          de {money(c.saldo)}
                        </span>
                      </span>
                      {c.promise ? (
                        <Badge variant="outline">
                          Prometió {money(c.promise.amount)} el{" "}
                          {formatDate(c.promise.date)}
                        </Badge>
                      ) : (
                        <Button
                          onClick={() => onPromise(c)}
                          size="sm"
                          variant="outline"
                        >
                          <HandshakeIcon /> Compromiso
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function PromisesTable({
  rows,
  orgSlug,
  onChanged,
}: {
  rows: PromiseRow[];
  orgSlug: string;
  onChanged: () => void;
}) {
  const [busy, start] = useTransition();
  if (!rows.length) {
    return (
      <p className="px-4 pb-4 text-muted-foreground text-sm">
        Todavía no hay compromisos. Se cargan desde un cliente en gestión con
        “Compromiso”.
      </p>
    );
  }
  const remove = (id: string) =>
    start(async () => {
      const res = await cancelPaymentPromiseAction(orgSlug, id);
      if (res.success) {
        toast.success("Compromiso borrado.");
        onChanged();
      } else {
        toast.error(res.error);
      }
    });
  return (
    <div className="max-h-[360px] overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-muted text-muted-foreground text-xs">
          <tr>
            <th className="px-3 py-2 text-left font-medium">Cliente</th>
            <th className="px-3 py-2 text-left font-medium">Fecha</th>
            <th className="px-3 py-2 text-right font-medium">Prometido</th>
            <th className="px-3 py-2 text-right font-medium">Pagó</th>
            <th className="px-3 py-2 text-left font-medium">Estado</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr className="border-t" key={p.id}>
              <td className="px-3 py-2">
                {p.cliente}
                <span className="block text-muted-foreground text-xs">
                  {p.vendedor} · cargó {p.createdBy}
                  {p.note ? ` · ${p.note}` : ""}
                </span>
              </td>
              <td className="px-3 py-2">{formatDate(p.date)}</td>
              <td className="px-3 py-2 text-right tabular-nums">
                {money(p.amount)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {money(p.paid)}
              </td>
              <td className="px-3 py-2">
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-xs capitalize",
                    STATUS_TONE[p.status]
                  )}
                >
                  {p.status}
                </span>
              </td>
              <td className="px-3 py-2 text-right">
                {p.status === "pendiente" ? (
                  <Button
                    aria-label="Borrar compromiso"
                    disabled={busy}
                    onClick={() => remove(p.id)}
                    size="icon"
                    variant="ghost"
                  >
                    <TrashIcon />
                  </Button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const DECIMAL = /,/g;
const toNum = (s: string) => Number(s.replace(DECIMAL, ".").trim());

export function PromiseDialog({
  orgSlug,
  customer,
  onOpenChange,
  onSaved,
  today,
}: {
  orgSlug: string;
  customer: StageCustomer | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  today: string;
}) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [busy, start] = useTransition();
  const save = () => {
    if (!customer) {
      return;
    }
    const value = amount.trim() ? toNum(amount) : Math.round(customer.vencido);
    if (!(value > 0)) {
      toast.error("Indicá el monto.");
      return;
    }
    start(async () => {
      const res = await addPaymentPromiseAction(orgSlug, {
        customerId: customer.customerId,
        amount: value,
        date,
        note: note.trim() || null,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success("Compromiso guardado.");
      setAmount("");
      setNote("");
      onOpenChange(false);
      onSaved();
    });
  };
  return (
    <Dialog onOpenChange={onOpenChange} open={Boolean(customer)}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Compromiso de pago</DialogTitle>
          <DialogDescription>
            {customer
              ? `${customer.cliente} debe ${money(customer.vencido)} vencido.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="promesa-monto">Monto ($)</Label>
            <Input
              id="promesa-monto"
              inputMode="decimal"
              onChange={(e) => setAmount(e.target.value)}
              placeholder={customer ? String(Math.round(customer.vencido)) : ""}
              value={amount}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="promesa-fecha">Paga el</Label>
            <Input
              id="promesa-fecha"
              min={today}
              onChange={(e) => setDate(e.target.value)}
              type="date"
              value={date}
            />
          </div>
          <div className="col-span-2 space-y-1.5">
            <Label htmlFor="promesa-nota">Nota (opcional)</Label>
            <Input
              id="promesa-nota"
              maxLength={240}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej.: transfiere el viernes, cheque a 30"
              value={note}
            />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} variant="outline">
            Cancelar
          </Button>
          <Button disabled={busy} onClick={save}>
            Guardar compromiso
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const optNum = (s: string) => (s.trim() ? toNum(s) : null);
const optText = (n: number | null) => (n === null ? "" : String(n));

export function CollectionSettingsDialog({
  orgSlug,
  open,
  onOpenChange,
  settings,
  onSaved,
}: {
  orgSlug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: CollectionSettings;
  onSaved: () => void;
}) {
  const [overdue, setOverdue] = useState(optText(settings.goals.overdueMax));
  const [overduePct, setOverduePct] = useState(
    optText(settings.goals.overduePctMax)
  );
  const [dso, setDso] = useState(optText(settings.goals.dsoMax));
  const [stages, setStages] = useState(() =>
    settings.stages.map((st) => ({ ...st, id: crypto.randomUUID() }))
  );
  const [busy, start] = useTransition();
  const setStage = (i: number, patch: Partial<CollectionStage>) =>
    setStages((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const save = () =>
    start(async () => {
      const res = await saveCollectionSettingsAction(orgSlug, {
        overdueMax: optNum(overdue),
        overduePctMax: optNum(overduePct),
        dsoMax: optNum(dso),
        stages: stages
          .filter((st) => st.label.trim())
          .map((st) => ({
            days: Math.max(1, Math.round(st.days)),
            label: st.label,
            action: st.action,
          })),
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success("Objetivos y etapas guardados.");
      onOpenChange(false);
      onSaved();
    });
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Objetivos y etapas de cobranza</DialogTitle>
          <DialogDescription>
            Los objetivos son máximos: cuanto menos, mejor. Dejalos vacíos si no
            querés usarlos.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="obj-vencido">Deuda vencida máx. ($)</Label>
            <Input
              id="obj-vencido"
              inputMode="decimal"
              onChange={(e) => setOverdue(e.target.value)}
              value={overdue}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="obj-pct">% vencido máx.</Label>
            <Input
              id="obj-pct"
              inputMode="decimal"
              onChange={(e) => setOverduePct(e.target.value)}
              value={overduePct}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="obj-dso">DSO máx. (días)</Label>
            <Input
              id="obj-dso"
              inputMode="numeric"
              onChange={(e) => setDso(e.target.value)}
              value={dso}
            />
          </div>
        </div>
        <div className="space-y-2">
          <p className="font-medium text-sm">Etapas según días de vencido</p>
          {stages.map((s, i) => (
            <div
              className="grid grid-cols-[80px_1fr_2fr_auto] gap-2"
              key={s.id}
            >
              <Input
                aria-label="Desde días"
                inputMode="numeric"
                onChange={(e) =>
                  setStage(i, { days: Number(e.target.value) || 1 })
                }
                value={String(s.days)}
              />
              <Input
                aria-label="Nombre de la etapa"
                onChange={(e) => setStage(i, { label: e.target.value })}
                value={s.label}
              />
              <Input
                aria-label="Qué hacer"
                onChange={(e) => setStage(i, { action: e.target.value })}
                value={s.action}
              />
              <Button
                aria-label="Quitar etapa"
                disabled={stages.length <= 1}
                onClick={() => setStages((x) => x.filter((_, j) => j !== i))}
                size="icon"
                variant="ghost"
              >
                <TrashIcon />
              </Button>
            </div>
          ))}
          {stages.length < 8 ? (
            <Button
              onClick={() =>
                setStages((x) => [
                  ...x,
                  {
                    days: (x.at(-1)?.days ?? 0) + 30,
                    label: "",
                    action: "",
                    id: crypto.randomUUID(),
                  },
                ])
              }
              size="sm"
              variant="ghost"
            >
              Agregar etapa
            </Button>
          ) : null}
        </div>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} variant="outline">
            Cancelar
          </Button>
          <Button disabled={busy} onClick={save}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
