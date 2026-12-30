"use client";

import { GearIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { getCollectionsAction } from "@/modules/commercial-ai/actions/collections.actions";
import type {
  GoalCheck,
  StageCustomer,
} from "@/modules/commercial-ai/reports/collections";
import type { CollectionsData } from "@/modules/commercial-ai/reports/collections.service";
import { SectionCard, useCommercialAi } from "../shared";
import {
  CollectionSettingsDialog,
  CollectionsChart,
  days,
  GroupTable,
  MonthsTable,
  money,
  PromiseDialog,
  PromisesTable,
  pct,
  StagesPanel,
  Stat,
} from "./collections-parts";

/* Tablero de cobranzas: DSO, morosidad, proyectado vs cobrado, etapas de
 * gestión, compromisos de pago y objetivos. */

const ALL = "__todos__";
const SKELETONS = ["a", "b", "c", "d", "e", "f", "g", "h"];
type By = "vendedor" | "zona" | "cliente";
const BY: { key: By; label: string }[] = [
  { key: "vendedor", label: "Vendedor" },
  { key: "zona", label: "Zona" },
  { key: "cliente", label: "Cliente" },
];

function trend(now: number | null, before: number | null): string {
  if (now === null || before === null || before === 0) {
    return "";
  }
  const diff = now - before;
  const sign = diff > 0 ? "+" : "";
  return `${sign}${Math.round(diff)}`;
}

function vencidoTone(now: number, before: number): "good" | "bad" | null {
  if (Math.abs(now - before) < 1) {
    return null;
  }
  return now > before ? "bad" : "good";
}

function GoalsRow({ goals }: { goals: GoalCheck[] }) {
  if (!goals.length) {
    return null;
  }
  const fmt = (g: GoalCheck, v: number | null) => {
    if (v === null) {
      return "—";
    }
    if (g.key === "overdue") {
      return money(v);
    }
    return g.key === "dso" ? `${Math.round(v)} días` : `${v.toFixed(1)}%`;
  };
  return (
    <div className="flex flex-wrap gap-2">
      {goals.map((g) => (
        <span
          className={cn(
            "rounded-full border px-3 py-1 text-sm",
            g.ok
              ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
              : "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-300"
          )}
          key={g.key}
        >
          {g.label}: {fmt(g, g.actual)} · objetivo {fmt(g, g.target)}{" "}
          {g.ok ? "✓" : "✗"}
        </span>
      ))}
    </div>
  );
}

function Header({ data }: { data: CollectionsData }) {
  const { now, monthStart, thisMonth } = data;
  const dsoTrend = trend(now.dso, monthStart.dso);
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat
        label="Deuda total"
        note={`${money(now.porVencer)} por vencer`}
        value={money(now.saldo)}
      />
      <Stat
        label="Vencido"
        note={`${pct(now.pctVencido)} de la deuda · a principio de mes ${money(monthStart.vencido)}`}
        tone={vencidoTone(now.vencido, monthStart.vencido)}
        value={money(now.vencido)}
      />
      <Stat
        label="DSO (días promedio de cobranza)"
        note={
          dsoTrend
            ? `${dsoTrend} días vs. principio de mes · deuda ÷ ventas de 90 días`
            : "deuda ÷ ventas de 90 días"
        }
        value={days(now.dso)}
      />
      <Stat
        label="Días reales de cobro"
        note={`últimos 90 días · antes ${days(data.diasCobroAnterior)}`}
        value={days(data.diasCobro)}
      />
      <Stat
        label="A cobrar este mes"
        note="vencido al empezar + lo que vence"
        value={money(thisMonth.proyectado)}
      />
      <Stat
        label="Cobrado de eso"
        note={`efectividad ${pct(thisMonth.efectividad)}`}
        value={money(thisMonth.cobradoProyectado)}
      />
      <Stat
        label="Cobrado en el mes"
        note="todo lo que entró"
        value={money(thisMonth.cobrado)}
      />
      <Stat
        label="Compromisos de pago"
        note={`${data.promiseSummary.pendientes} abiertos · cumplimiento ${pct(data.promiseSummary.cumplimiento)}`}
        value={money(data.promiseSummary.montoPendiente)}
      />
    </div>
  );
}

export function CollectionsView() {
  const { snapshot, openCustomer, isManager } = useCommercialAi();
  const orgSlug = snapshot.orgSlug;
  const [data, setData] = useState<CollectionsData | null>(null);
  const [seller, setSeller] = useState(ALL);
  const [by, setBy] = useState<By>("vendedor");
  const [promiseFor, setPromiseFor] = useState<StageCustomer | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const load = useCallback(async () => {
    const res = await getCollectionsAction(orgSlug, {
      sellerId: seller === ALL ? null : seller,
    });
    if (res.success) {
      setData(res.data);
    } else {
      toast.error(res.error);
    }
  }, [orgSlug, seller]);

  useEffect(() => {
    load();
  }, [load]);

  if (!data) {
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {SKELETONS.map((k) => (
          <Skeleton className="h-24" key={k} />
        ))}
      </div>
    );
  }

  const groups = {
    vendedor: data.bySeller,
    zona: data.byZone,
    cliente: data.byCustomer,
  }[by];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {isManager ? (
          <Select onValueChange={setSeller} value={seller}>
            <SelectTrigger className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todos los vendedores</SelectItem>
              {snapshot.sellers.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        <GoalsRow goals={data.goals} />
        {isManager ? (
          <Button
            className="ml-auto"
            onClick={() => setSettingsOpen(true)}
            size="sm"
            variant="outline"
          >
            <GearIcon /> Objetivos y etapas
          </Button>
        ) : null}
      </div>

      {data.notes.map((n) => (
        <p className="text-muted-foreground text-sm" key={n}>
          {n}
        </p>
      ))}

      <Header data={data} />

      <SectionCard
        description="Lo que había que cobrar cada mes, cuánto se cobró de eso y cómo evolucionó el % vencido"
        title="Cobranza proyectada vs. real"
      >
        <CollectionsChart months={data.months} />
        <MonthsTable months={data.months} />
      </SectionCard>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <SectionCard
          description="Clientes con deuda vencida, según cuántos días lleva"
          title="Gestión por antigüedad"
        >
          <StagesPanel
            customers={data.stages}
            onOpenCustomer={openCustomer}
            onPromise={setPromiseFor}
            stages={data.settings.stages}
          />
        </SectionCard>
        <SectionCard title="Antigüedad de la deuda">
          <ul className="space-y-2 px-4 pb-4 text-sm">
            {data.aging.map((a) => (
              <li className="flex justify-between gap-2" key={a.bucket}>
                <span>
                  {a.bucket}
                  <span className="ml-1 text-muted-foreground text-xs">
                    ({a.clientes})
                  </span>
                </span>
                <span className="tabular-nums">{money(a.saldo)}</span>
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>

      <SectionCard
        right={
          <div className="inline-flex rounded-md bg-muted p-0.5">
            {BY.map((b) => (
              <button
                className={cn(
                  "rounded px-2 py-1 text-xs",
                  by === b.key ? "bg-background font-medium shadow-sm" : ""
                )}
                key={b.key}
                onClick={() => setBy(b.key)}
                type="button"
              >
                {b.label}
              </button>
            ))}
          </div>
        }
        title="Por vendedor, zona y cliente"
      >
        <GroupTable
          label={BY.find((b) => b.key === by)?.label ?? ""}
          rows={groups}
        />
      </SectionCard>

      <SectionCard
        description="Lo que prometieron pagar y si lo cumplieron"
        title="Compromisos de pago"
      >
        <PromisesTable
          onChanged={load}
          orgSlug={orgSlug}
          rows={data.promises}
        />
      </SectionCard>

      <PromiseDialog
        customer={promiseFor}
        onOpenChange={(o) => {
          if (!o) {
            setPromiseFor(null);
          }
        }}
        onSaved={load}
        orgSlug={orgSlug}
        today={data.today}
      />
      {settingsOpen ? (
        <CollectionSettingsDialog
          onOpenChange={setSettingsOpen}
          onSaved={load}
          open={settingsOpen}
          orgSlug={orgSlug}
          settings={data.settings}
        />
      ) : null}
    </div>
  );
}
