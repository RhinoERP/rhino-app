"use client";

import { FilePdfIcon, FileXlsIcon, SparkleIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import {
  explainPosReportAction,
  getPosReportAction,
} from "@/modules/pos-reports/pos-reports.actions";
import type { PosReport } from "@/modules/pos-reports/pos-reports.service";
import { downloadPosExcel, downloadPosPdf } from "./pos-report-export";
import { AlertsTab, CashTab, ProductsTab, SummaryTab } from "./pos-report-tabs";

/* Reportes del local (venta directa): tablero, productos, caja y alertas. */

type Range = { from: string; to: string };
type Tab = "resumen" | "productos" | "caja" | "alertas";

const AR_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires",
});
const DAY_MS = 86_400_000;

function today(): string {
  return AR_DAY.format(new Date());
}

function shiftDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

const PRESETS: { key: string; label: string; range: () => Range }[] = [
  { key: "hoy", label: "Hoy", range: () => ({ from: today(), to: today() }) },
  {
    key: "ayer",
    label: "Ayer",
    range: () => ({ from: shiftDays(today(), -1), to: shiftDays(today(), -1) }),
  },
  {
    key: "7",
    label: "7 días",
    range: () => ({ from: shiftDays(today(), -6), to: today() }),
  },
  {
    key: "mes",
    label: "Este mes",
    range: () => ({ from: `${today().slice(0, 7)}-01`, to: today() }),
  },
  {
    key: "mes-pasado",
    label: "Mes pasado",
    range: () => {
      const first = `${today().slice(0, 7)}-01`;
      const last = shiftDays(first, -1);
      return { from: `${last.slice(0, 7)}-01`, to: last };
    },
  },
  {
    key: "30",
    label: "30 días",
    range: () => ({ from: shiftDays(today(), -29), to: today() }),
  },
  {
    key: "anio",
    label: "Este año",
    range: () => ({ from: `${today().slice(0, 4)}-01-01`, to: today() }),
  },
];

const TABS: { key: Tab; label: string }[] = [
  { key: "resumen", label: "Resumen" },
  { key: "productos", label: "Productos" },
  { key: "caja", label: "Caja" },
  { key: "alertas", label: "Alertas" },
];

function Insight({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm">
      <p className="mb-1 flex items-center gap-1 font-semibold">
        <SparkleIcon className="text-primary" weight="fill" /> Conclusiones de
        RHINO
      </p>
      <div className="whitespace-pre-line">{text.replace(/\*\*/g, "")}</div>
    </div>
  );
}

function Toolbar({
  report,
  insight,
  thinking,
  onExplain,
}: {
  report: PosReport | null;
  insight: string | null;
  thinking: boolean;
  onExplain: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {report?.aiEnabled ? (
        <Button disabled={thinking} onClick={onExplain} variant="outline">
          {thinking ? <Spinner /> : <SparkleIcon />}
          Conclusiones de RHINO
        </Button>
      ) : null}
      <Button
        disabled={!report}
        onClick={() => report && downloadPosExcel(report)}
        variant="outline"
      >
        <FileXlsIcon />
        Excel
      </Button>
      <Button
        disabled={!report}
        onClick={() =>
          report &&
          downloadPosPdf(report, insight).catch(() =>
            toast.error("No pude armar el PDF.")
          )
        }
        variant="outline"
      >
        <FilePdfIcon />
        PDF
      </Button>
    </div>
  );
}

function RangeBar({
  preset,
  range,
  loading,
  onlyOwn,
  onPreset,
  onRange,
}: {
  preset: string;
  range: Range;
  loading: boolean;
  onlyOwn: boolean;
  onPreset: (key: string) => void;
  onRange: (range: Range) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
      <div className="flex flex-wrap gap-1">
        {PRESETS.map((p) => (
          <Button
            key={p.key}
            onClick={() => onPreset(p.key)}
            size="sm"
            variant={preset === p.key ? "default" : "ghost"}
          >
            {p.label}
          </Button>
        ))}
      </div>
      <div className="flex items-center gap-2 text-sm">
        <Input
          aria-label="Desde"
          className="w-40"
          max={range.to}
          onChange={(e) => onRange({ ...range, from: e.target.value })}
          type="date"
          value={range.from}
        />
        <span className="text-muted-foreground">a</span>
        <Input
          aria-label="Hasta"
          className="w-40"
          min={range.from}
          onChange={(e) => onRange({ ...range, to: e.target.value })}
          type="date"
          value={range.to}
        />
        {loading ? <Spinner /> : null}
      </div>
      {onlyOwn ? (
        <span className="text-muted-foreground text-xs">
          Ves solo tus ventas.
        </span>
      ) : null}
    </div>
  );
}

function TabsBar({
  tab,
  alerts,
  onTab,
}: {
  tab: Tab;
  alerts: number;
  onTab: (tab: Tab) => void;
}) {
  return (
    <div className="inline-flex rounded-lg bg-muted p-1">
      {TABS.map((t) => (
        <button
          className={cn(
            "rounded-md px-3 py-1.5 text-sm transition-colors",
            tab === t.key
              ? "bg-background font-medium shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
          key={t.key}
          onClick={() => onTab(t.key)}
          type="button"
        >
          {t.label}
          {t.key === "alertas" && alerts ? (
            <span className="ml-1 rounded-full bg-rose-600 px-1.5 text-[11px] text-white">
              {alerts}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

function Body({
  report,
  error,
  loading,
  tab,
}: {
  report: PosReport | null;
  error: string;
  loading: boolean;
  tab: Tab;
}) {
  if (!report) {
    return error ? (
      <p className="rounded-xl border p-6 text-muted-foreground text-sm">
        {error}
      </p>
    ) : (
      <div className="grid gap-3 md:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton className="h-28 rounded-xl" key={i} />
        ))}
      </div>
    );
  }
  const views: Record<Tab, React.ReactNode> = {
    resumen: <SummaryTab report={report} />,
    productos: <ProductsTab report={report} />,
    caja: <CashTab report={report} />,
    alertas: <AlertsTab report={report} />,
  };
  return <div className={cn(loading && "opacity-60")}>{views[tab]}</div>;
}

export function PosReportsView({ orgSlug }: { orgSlug: string }) {
  const [preset, setPreset] = useState("mes");
  const [range, setRange] = useState<Range>(() => PRESETS[3].range());
  const [tab, setTab] = useState<Tab>("resumen");
  const [report, setReport] = useState<PosReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [insight, setInsight] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    request.current += 1;
    const id = request.current;
    setLoading(true);
    setInsight(null);
    const result = await getPosReportAction(orgSlug, range);
    if (id !== request.current) {
      return;
    }
    setLoading(false);
    if (result.success) {
      setReport(result.report);
      setError("");
    } else {
      setError(result.error);
    }
  }, [orgSlug, range]);

  useEffect(() => {
    load();
  }, [load]);

  const choose = (key: string) => {
    const found = PRESETS.find((p) => p.key === key);
    if (found) {
      setPreset(key);
      setRange(found.range());
    }
  };

  const explain = async () => {
    setThinking(true);
    const result = await explainPosReportAction(orgSlug, range);
    setThinking(false);
    if (result.success) {
      setInsight(result.text);
    } else {
      toast.error(result.error);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-heading text-2xl">Reportes del local</h1>
          <p className="text-muted-foreground text-sm">
            Ventas de mostrador comparadas contra el período anterior y el año
            pasado, con alertas de margen, precios y caja.
          </p>
        </div>
        <Toolbar
          insight={insight}
          onExplain={explain}
          report={report}
          thinking={thinking}
        />
      </div>
      <RangeBar
        loading={loading}
        onlyOwn={Boolean(report?.onlyOwn)}
        onPreset={choose}
        onRange={(next) => {
          setPreset("custom");
          setRange(next);
        }}
        preset={preset}
        range={range}
      />
      <TabsBar alerts={report?.alerts.length ?? 0} onTab={setTab} tab={tab} />
      {insight ? <Insight text={insight} /> : null}
      <Body error={error} loading={loading} report={report} tab={tab} />
    </div>
  );
}
