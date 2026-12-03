"use client";

import {
  PaperPlaneTiltIcon,
  TargetIcon,
  WhatsappLogoIcon,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  getDashboardAction,
  saveDashboardScheduleAction,
  sendDashboardNowAction,
} from "@/modules/commercial-ai/actions/dashboard.actions";
import type { DashboardData } from "@/modules/commercial-ai/reports/dashboard.service";
import type { DashboardSchedule } from "@/modules/commercial-ai/reports/dashboard-delivery.service";
import { SectionCard, useCommercialAi } from "../shared";
import { BuyersPanel } from "./buyers-panel";
import { DashboardGoalsDialog } from "./dashboard-goals-dialog";
import {
  CategoryList,
  CounterPanel,
  EvolutionChart,
  fmtMoney,
  fmtUnits,
  KpiCard,
  SupplierCard,
  ZonesTable,
} from "./dashboard-parts";
import { formatValue } from "./report-format";

/* Tablero comercial: avance contra objetivos, comprador / no comprador,
 * proveedores clave y resumen por zona, con envío diario por WhatsApp. */

const ALL = "__todas__";
const HOURS = Array.from({ length: 16 }, (_, i) => i + 6);
const MONTH_LONG = new Intl.DateTimeFormat("es-AR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

type Measure = "units" | "revenue" | "outlets";
const MEASURES: { key: Measure; label: string }[] = [
  { key: "units", label: "Unidades" },
  { key: "outlets", label: "Puntos de venta" },
  { key: "revenue", label: "Facturación" },
];

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { key: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="inline-flex rounded-lg bg-muted p-0.5">
      {options.map((o) => (
        <button
          className={cn(
            "rounded-md px-2.5 py-1 text-xs transition-colors",
            value === o.key
              ? "bg-background font-medium shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
          key={o.key}
          onClick={() => onChange(o.key)}
          type="button"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function WhatsappBox({
  orgSlug,
  isManager,
  schedule,
  onSchedule,
}: {
  orgSlug: string;
  isManager: boolean;
  schedule: DashboardSchedule;
  onSchedule: (s: DashboardSchedule) => void;
}) {
  const [sending, setSending] = useState(false);

  const persist = async (next: DashboardSchedule) => {
    const result = await saveDashboardScheduleAction(orgSlug, next);
    if (result.success) {
      onSchedule(result.schedule);
      toast.success(
        result.schedule.active
          ? `Listo: de lunes a viernes a las ${result.schedule.hour} h a cada vendedor.`
          : "Envío diario apagado."
      );
    } else {
      toast.error(result.error);
    }
  };

  const sendNow = async () => {
    setSending(true);
    const result = await sendDashboardNowAction(orgSlug);
    setSending(false);
    if (!result.success) {
      toast.error(result.error);
    } else if (result.sent) {
      toast.success(result.message);
    } else {
      toast.warning(result.message);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-emerald-500/5 px-4 py-3">
      <WhatsappLogoIcon className="size-5 text-emerald-600" weight="fill" />
      <div className="min-w-48 flex-1 text-sm">
        {isManager ? (
          <label className="flex items-center gap-2" htmlFor="tablero-diario">
            <Switch
              checked={schedule.active}
              id="tablero-diario"
              onCheckedChange={(active) => persist({ ...schedule, active })}
            />
            Mandar a cada vendedor su tablero por WhatsApp
          </label>
        ) : (
          <span>
            {schedule.active
              ? `Te llega por WhatsApp de lunes a viernes a las ${schedule.hour} h.`
              : "Pedile al gerente que active el envío diario por WhatsApp."}
          </span>
        )}
        <p className="text-muted-foreground text-xs">
          De lunes a viernes. Solo sale cuando el objetivo del mes está cargado.
        </p>
      </div>
      {isManager ? (
        <Select
          onValueChange={(v) => persist({ ...schedule, hour: Number(v) })}
          value={String(schedule.hour)}
        >
          <SelectTrigger className="w-28">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {HOURS.map((h) => (
              <SelectItem key={h} value={String(h)}>
                {h}:00 h
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
      <Button disabled={sending} onClick={sendNow} size="sm" variant="outline">
        {sending ? <Spinner /> : <PaperPlaneTiltIcon />}
        Mandámelo ahora
      </Button>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton className="h-40 rounded-xl" key={i} />
        ))}
      </div>
      <Skeleton className="h-56 rounded-xl" />
      <Skeleton className="h-72 rounded-xl" />
    </div>
  );
}

function Filters({
  data,
  sellers,
  sellerId,
  supplier,
  onSeller,
  onSupplier,
}: {
  data: DashboardData;
  sellers: { id: string; name: string }[];
  sellerId: string | null;
  supplier: string | null;
  onSeller: (id: string | null) => void;
  onSupplier: (name: string | null) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {data.isManager ? (
        <Select
          onValueChange={(v) => onSeller(v === ALL ? null : v)}
          value={sellerId ?? ALL}
        >
          <SelectTrigger className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas las zonas</SelectItem>
            {sellers.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
      <Select
        onValueChange={(v) => onSupplier(v === ALL ? null : v)}
        value={supplier ?? ALL}
      >
        <SelectTrigger className="w-52">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Todos los proveedores</SelectItem>
          {data.options.suppliers.map((s) => (
            <SelectItem key={s} value={s}>
              {s}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function DashboardView() {
  const { snapshot, openCustomer } = useCommercialAi();
  const orgSlug = snapshot.orgSlug;
  const [data, setData] = useState<DashboardData | null>(null);
  const [schedule, setSchedule] = useState<DashboardSchedule | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sellerId, setSellerId] = useState<string | null>(null);
  const [supplier, setSupplier] = useState<string | null>(null);
  const [measure, setMeasure] = useState<Measure>("units");
  const [goalsOpen, setGoalsOpen] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    requestId.current += 1;
    const id = requestId.current;
    setLoading(true);
    const result = await getDashboardAction(orgSlug, { sellerId, supplier });
    if (id !== requestId.current) {
      return;
    }
    setLoading(false);
    if (result.success) {
      setData(result.data);
      setSchedule(result.schedule);
      setError("");
    } else {
      setError(result.error);
    }
  }, [orgSlug, sellerId, supplier]);

  useEffect(() => {
    load();
  }, [load]);

  // Nombres de vendedores: los de IA Comercial primero.
  const sellers = useMemo(() => {
    const byId = new Map(snapshot.sellers.map((s) => [s.id, s.name]));
    for (const s of data?.sellers ?? []) {
      if (!byId.has(s.id)) {
        byId.set(s.id, s.name);
      }
    }
    return [...byId]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [snapshot.sellers, data?.sellers]);

  if (error && !data) {
    return (
      <p className="rounded-xl border p-6 text-muted-foreground text-sm">
        {error}
      </p>
    );
  }
  if (!(data && schedule)) {
    return <DashboardSkeleton />;
  }

  const { calendar } = data;
  const expected = calendar.total
    ? (calendar.worked / calendar.total) * 100
    : 0;
  const zones = data.zones?.map((z) => ({
    ...z,
    name: sellers.find((s) => s.id === z.sellerId)?.name ?? z.name,
  }));

  return (
    <div className={cn("space-y-4", loading && "opacity-60")}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-semibold text-lg first-letter:uppercase">
            {MONTH_LONG.format(new Date(`${data.month}-01T12:00:00Z`))}
          </h2>
          <p className="text-muted-foreground text-sm">
            Día hábil {calendar.worked} de {calendar.total} · quedan{" "}
            {calendar.remaining}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Filters
            data={data}
            onSeller={setSellerId}
            onSupplier={setSupplier}
            sellerId={sellerId}
            sellers={sellers}
            supplier={supplier}
          />
          {data.isManager ? (
            <Button onClick={() => setGoalsOpen(true)} variant="outline">
              <TargetIcon />
              Objetivos
            </Button>
          ) : null}
          {loading ? <Spinner /> : null}
        </div>
      </div>

      <WhatsappBox
        isManager={data.isManager}
        onSchedule={setSchedule}
        orgSlug={orgSlug}
        schedule={schedule}
      />

      <div className="grid gap-3 md:grid-cols-3">
        <KpiCard
          expected={expected}
          format={fmtUnits}
          hint={data.isManager ? "Cargalo en Objetivos." : undefined}
          progress={data.units}
          title="Unidades"
          unit="u."
        />
        <KpiCard
          expected={expected}
          format={fmtUnits}
          hint="Clientes distintos que compraron este mes."
          progress={data.outlets}
          title="Puntos de venta"
        />
        <KpiCard
          expected={expected}
          format={fmtMoney}
          hint="El objetivo en pesos se carga en Objetivos."
          progress={data.revenue}
          title="Facturación neta"
        />
      </div>
      <p className="text-muted-foreground text-xs">
        Precio promedio {formatValue(data.avgPrice, "money")} por unidad. La
        rayita en cada barra marca dónde deberías estar hoy. Los clientes
        volumétricos suman a la facturación, no a unidades ni puntos de venta.
      </p>

      {data.counter ? (
        <SectionCard
          description="este mes contra los mismos días del mes pasado, y lo más vendido"
          title="Mostrador"
        >
          <div className="px-4 pb-4">
            <CounterPanel counter={data.counter} />
          </div>
        </SectionCard>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard
          right={
            <Segmented
              onChange={setMeasure}
              options={MEASURES}
              value={measure}
            />
          }
          title="Evolución"
        >
          <div className="px-4 pb-4">
            <EvolutionChart measure={measure} points={data.evolution} />
          </div>
        </SectionCard>
        <SectionCard description="del mes" title="Por categoría">
          <div className="px-4 pb-3">
            <CategoryList categories={data.categories} expected={expected} />
          </div>
        </SectionCard>
      </div>

      {data.suppliers.length ? (
        <SectionCard
          description="clientes compradores y unidades de sus marcas"
          title="Proveedores clave"
        >
          <div className="grid gap-3 px-4 pb-4 md:grid-cols-2">
            {data.suppliers.map((s) => (
              <SupplierCard expected={expected} key={s.name} supplier={s} />
            ))}
          </div>
        </SectionCard>
      ) : null}

      <SectionCard
        description={
          supplier
            ? `de ${supplier}, últimos 4 meses en unidades`
            : "últimos 4 meses en unidades"
        }
        title="Comprador / no comprador"
      >
        <div className="px-4 pb-4">
          <BuyersPanel buyers={data.buyers} onOpenCustomer={openCustomer} />
        </div>
      </SectionCard>

      {zones?.length ? (
        <SectionCard description="tocá una zona para verla" title="Por zona">
          <div className="px-4 pb-4">
            <ZonesTable
              expected={expected}
              onOpen={setSellerId}
              zones={zones}
            />
          </div>
        </SectionCard>
      ) : null}

      {data.notes.map((n) => (
        <p className="text-muted-foreground text-xs" key={n}>
          {n}
        </p>
      ))}

      {data.isManager ? (
        <DashboardGoalsDialog
          data={data}
          onOpenChange={setGoalsOpen}
          onSaved={load}
          open={goalsOpen}
          orgSlug={orgSlug}
          sellers={sellers}
        />
      ) : null}
    </div>
  );
}
