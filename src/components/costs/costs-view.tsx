"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { METHOD_LABELS } from "@/modules/costs/costs";
import {
  type CostConfig,
  type CostsOverview,
  getCostConfigAction,
  getCostsOverviewAction,
} from "@/modules/costs/costs.actions";
import { ClosingsTab } from "./closings-tab";
import { CostSettingsTab } from "./cost-settings-tab";
import { PRESETS, type Range, today } from "./costs-format";
import { KardexTab } from "./kardex-tab";
import { AlertsTab, MarginTab, ValuationTab } from "./overview-tabs";
import { ShrinkagePanel } from "./shrinkage-panel";
import { ShrinkageSettingsCard } from "./shrinkage-settings-card";
import { ShrinkageTab } from "./shrinkage-tab";

/* Costos (Kardex): Kardex por producto, valorización, CMV y margen, alertas. */

type Tab =
  | "kardex"
  | "valorizacion"
  | "margen"
  | "merma"
  | "cierres"
  | "alertas"
  | "config";

const TABS: { key: Tab; label: string }[] = [
  { key: "kardex", label: "Kardex" },
  { key: "valorizacion", label: "Valorización" },
  { key: "margen", label: "Costo de lo vendido" },
  { key: "merma", label: "Merma y ajustes" },
  { key: "cierres", label: "Cierres de mes" },
  { key: "alertas", label: "Alertas" },
  { key: "config", label: "Configuración" },
];

const NEEDS_OVERVIEW = new Set<Tab>([
  "valorizacion",
  "margen",
  "merma",
  "alertas",
]);
const NO_RANGE = new Set<Tab>(["config", "valorizacion", "cierres"]);

function RangeBar({
  range,
  onChange,
}: {
  range: Range;
  onChange: (r: Range) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {PRESETS.map((p) => {
        const r = p.range();
        const active = r.from === range.from && r.to === range.to;
        return (
          <button
            className={cn(
              "rounded-md border px-3 py-1 text-sm",
              active ? "border-primary bg-primary/10" : "hover:bg-muted"
            )}
            key={p.key}
            onClick={() => onChange(r)}
            type="button"
          >
            {p.label}
          </button>
        );
      })}
      <Input
        className="w-40"
        onChange={(e) =>
          e.target.value && onChange({ ...range, from: e.target.value })
        }
        type="date"
        value={range.from}
      />
      <span className="text-muted-foreground text-sm">a</span>
      <Input
        className="w-40"
        onChange={(e) =>
          e.target.value && onChange({ ...range, to: e.target.value })
        }
        type="date"
        value={range.to}
      />
    </div>
  );
}

function OverviewBody(props: {
  tab: Tab;
  loading: boolean;
  overview: CostsOverview | null;
  orgName: string;
  range: Range;
  asOf: string;
  onAsOf: (day: string) => void;
  warehouseId: string | null;
  onWarehouse: (id: string | null) => void;
  warehouses: { id: string; name: string }[];
}) {
  const { tab, overview } = props;
  if (props.loading || !overview) {
    return <Skeleton className="h-72 w-full" />;
  }
  return (
    <>
      {tab === "valorizacion" ? (
        <ValuationTab
          asOf={props.asOf}
          onAsOf={props.onAsOf}
          onWarehouse={props.onWarehouse}
          orgName={props.orgName}
          overview={overview}
          warehouseId={props.warehouseId}
          warehouses={props.warehouses}
        />
      ) : null}
      {tab === "margen" ? (
        <MarginTab
          orgName={props.orgName}
          overview={overview}
          range={props.range}
        />
      ) : null}
      {tab === "merma" ? (
        <ShrinkageTab
          orgName={props.orgName}
          overview={overview}
          range={props.range}
        />
      ) : null}
      {tab === "alertas" ? <AlertsTab overview={overview} /> : null}
      {overview.notes.map((n) => (
        <p className="text-muted-foreground text-xs" key={n}>
          {n}
        </p>
      ))}
    </>
  );
}

function ConfigBody({
  config,
  orgSlug,
  onSaved,
}: {
  config: CostConfig | null;
  orgSlug: string;
  onSaved: () => void;
}) {
  if (!config) {
    return <Skeleton className="h-72 w-full" />;
  }
  return (
    <CostSettingsTab
      config={config}
      key={JSON.stringify(config.settings)}
      onSaved={onSaved}
      orgSlug={orgSlug}
    />
  );
}

export function CostsView({
  orgSlug,
  orgName,
}: {
  orgSlug: string;
  orgName: string;
}) {
  const [tab, setTab] = useState<Tab>("kardex");
  const [range, setRange] = useState<Range>(() => PRESETS[0].range());
  const [asOf, setAsOf] = useState(today);
  const [warehouseId, setWarehouseId] = useState<string | null>(null);
  const [config, setConfig] = useState<CostConfig | null>(null);
  const [overview, setOverview] = useState<CostsOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("pestana");
    const match = TABS.find((t) => t.key === wanted);
    if (match) {
      setTab(match.key);
    }
  }, []);

  const loadConfig = useCallback(async () => {
    const res = await getCostConfigAction(orgSlug);
    if (res.success) {
      setConfig(res.config);
    } else {
      toast.error(res.error);
    }
  }, [orgSlug]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (!NEEDS_OVERVIEW.has(tab) || version < 0) {
      return;
    }
    let alive = true;
    setLoading(true);
    getCostsOverviewAction(orgSlug, { ...range, asOf, warehouseId }).then(
      (res) => {
        if (!alive) {
          return;
        }
        setLoading(false);
        if (res.success) {
          setOverview(res.overview);
        } else {
          toast.error(res.error);
        }
      }
    );
    return () => {
      alive = false;
    };
  }, [orgSlug, tab, range, asOf, warehouseId, version]);

  const method = config?.settings.method ?? "PPP";
  const alertCount = overview?.alerts.length ?? 0;

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div>
        <h1 className="font-semibold text-2xl">Costos</h1>
        <p className="text-muted-foreground text-sm">
          Kardex por producto, valor del stock y margen real de lo vendido.
          Método: {METHOD_LABELS[method]}.
        </p>
      </div>

      <div className="flex flex-wrap gap-1 border-b">
        {TABS.map((t) => (
          <button
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm",
              tab === t.key
                ? "border-primary font-medium"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
            key={t.key}
            onClick={() => setTab(t.key)}
            type="button"
          >
            {t.label}
            {t.key === "alertas" && alertCount ? (
              <span className="ml-1 rounded-full bg-rose-600 px-1.5 text-[10px] text-white">
                {alertCount}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {NO_RANGE.has(tab) ? null : (
        <RangeBar onChange={setRange} range={range} />
      )}

      {tab === "cierres" ? (
        <ClosingsTab orgName={orgName} orgSlug={orgSlug} />
      ) : null}

      {tab === "kardex" ? (
        <KardexTab
          method={method}
          orgName={orgName}
          orgSlug={orgSlug}
          range={range}
        />
      ) : null}

      {tab === "merma" ? (
        <ShrinkagePanel
          onChanged={() => setVersion((v) => v + 1)}
          orgSlug={orgSlug}
        />
      ) : null}

      {NEEDS_OVERVIEW.has(tab) ? (
        <OverviewBody
          asOf={asOf}
          loading={loading}
          onAsOf={setAsOf}
          onWarehouse={setWarehouseId}
          orgName={orgName}
          overview={overview}
          range={range}
          tab={tab}
          warehouseId={warehouseId}
          warehouses={config?.warehouses ?? []}
        />
      ) : null}

      {tab === "config" ? (
        <>
          <ConfigBody
            config={config}
            onSaved={() => {
              loadConfig();
              setVersion((v) => v + 1);
            }}
            orgSlug={orgSlug}
          />
          <ShrinkageSettingsCard orgSlug={orgSlug} />
        </>
      ) : null}
    </div>
  );
}
