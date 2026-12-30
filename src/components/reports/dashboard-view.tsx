"use client";

import { PencilSimpleIcon } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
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
import { cn } from "@/lib/utils";
import { updateOrgSettingsAction } from "@/modules/organizations/actions/update-org-settings.action";
import type { BreakdownKind, CategoryView } from "@/modules/reports/dashboard";
import {
  getDashboardAction,
  setVolumetricAction,
} from "@/modules/reports/dashboard.actions";
import type { DashboardData } from "@/modules/reports/dashboard.service";
import type { DashboardWidgetKey } from "@/modules/reports/dashboard-layout";
import { BuyersPanel } from "./buyers-panel";
import {
  CategoryList,
  EvolutionChart,
  fmtMoney,
  fmtUnits,
  KpiCard,
  MonthlyBreakdownChart,
  SupplierCard,
  ZonesTable,
} from "./dashboard-parts";
import { DashboardWidget } from "./dashboard-widget";
import { formatValue } from "./report-format";

/* Tablero comercial: avance contra objetivos, comprador / no comprador,
 * proveedores clave y resumen por zona. */

const ALL = "__todas__";
const MONTH_LONG = new Intl.DateTimeFormat("es-AR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

type Measure = "units" | "revenue" | "outlets" | "kilos";
const MEASURES: { key: Measure; label: string }[] = [
  { key: "units", label: "Unidades" },
  { key: "outlets", label: "Puntos de venta" },
  { key: "revenue", label: "Facturación" },
  { key: "kilos", label: "KG" },
];
const BREAKDOWNS: { key: BreakdownKind; label: string }[] = [
  { key: "categoria", label: "Categoría" },
  { key: "producto", label: "Producto" },
  { key: "proveedor", label: "Proveedor" },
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

function SectionCard({
  title,
  description,
  right,
  children,
  className,
}: {
  title: string;
  description?: string;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn("space-y-3 rounded-xl border bg-card pt-4", className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4">
        <div>
          <h3 className="font-semibold">{title}</h3>
          {description ? (
            <p className="text-muted-foreground text-xs">{description}</p>
          ) : null}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

function MonthCategoryDetails({
  kind,
  categories,
  expected,
}: {
  kind: BreakdownKind;
  categories: CategoryView[];
  expected: number;
}) {
  if (kind !== "categoria" || !categories.length) {
    return null;
  }
  return (
    <div className="border-t pt-2">
      <h4 className="font-medium text-sm">
        Detalle del mes y objetivos por categoría
      </h4>
      <CategoryList categories={categories} expected={expected} />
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
  sellerView,
  onSeller,
  onSupplier,
}: {
  data: DashboardData;
  sellers: { id: string; name: string }[];
  sellerId: string | null;
  supplier: string | null;
  sellerView: boolean;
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
      {sellerView ? null : (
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
      )}
    </div>
  );
}

function DashboardEditControls({
  isManager,
  editing,
  saving,
  onEdit,
  onCancel,
  onSave,
}: {
  isManager: boolean;
  editing: boolean;
  saving: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  if (!isManager) {
    return null;
  }
  if (editing) {
    return (
      <>
        <Button disabled={saving} onClick={onCancel} variant="outline">
          Cancelar
        </Button>
        <Button disabled={saving} onClick={onSave}>
          {saving ? "Guardando…" : "Guardar tablero"}
        </Button>
      </>
    );
  }
  return (
    <Button onClick={onEdit} variant="outline">
      <PencilSimpleIcon />
      Editar tablero
    </Button>
  );
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: renderiza secciones opcionales y modos de vista según el rol sin alterar los cálculos
export function DashboardView({ orgSlug }: { orgSlug: string }) {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sellerId, setSellerId] = useState<string | null>(null);
  const [supplier, setSupplier] = useState<string | null>(null);
  const [measure, setMeasure] = useState<Measure>("units");
  const [breakdownKind, setBreakdownKind] =
    useState<BreakdownKind>("categoria");
  const [breakdownMeasure, setBreakdownMeasure] = useState<Measure>("units");
  const [savingFlag, setSavingFlag] = useState(false);
  const [volumetricChange, setVolumetricChange] = useState<{
    id: string;
    checked: boolean;
  } | null>(null);
  const [sellerView, setSellerView] = useState(false);
  const [hiddenWidgets, setHiddenWidgets] = useState<DashboardWidgetKey[]>([]);
  const [draftHidden, setDraftHidden] = useState<DashboardWidgetKey[]>([]);
  const [editing, setEditing] = useState(false);
  const [savingLayout, setSavingLayout] = useState(false);
  const requestId = useRef(0);
  const savingVolumetric = useRef(false);

  const load = useCallback(
    async (silent = false): Promise<boolean> => {
      requestId.current += 1;
      const id = requestId.current;
      if (!silent) {
        setLoading(true);
      }
      const result = await getDashboardAction(orgSlug, { sellerId, supplier });
      if (id !== requestId.current) {
        return false;
      }
      setLoading(false);
      if (result.success) {
        setData(result.data);
        setSellerView(result.sellerView);
        setHiddenWidgets(result.hiddenWidgets);
        setError("");
        return true;
      }
      setError(result.error);
      return false;
    },
    [orgSlug, sellerId, supplier]
  );

  useEffect(() => {
    load();
  }, [load]);

  if (error && !data) {
    return (
      <p className="rounded-xl border p-6 text-muted-foreground text-sm">
        {error}
      </p>
    );
  }
  if (!data) {
    return <DashboardSkeleton />;
  }

  const { calendar } = data;
  const expected = calendar.total
    ? (calendar.worked / calendar.total) * 100
    : 0;
  const zones = data.zones?.map((z) => ({
    ...z,
    name: data.sellers.find((s) => s.id === z.sellerId)?.name ?? z.name,
  }));
  const breakdownLabel =
    BREAKDOWNS.find((tab) => tab.key === breakdownKind)?.label ?? "Categoría";
  const currentHidden = editing ? draftHidden : hiddenWidgets;
  const hidden = (id: DashboardWidgetKey) =>
    !sellerView && currentHidden.includes(id);
  const toggleWidget = (id: DashboardWidgetKey) =>
    setDraftHidden((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id]
    );
  const widget = (id: DashboardWidgetKey) => ({
    editing,
    hidden: hidden(id),
    id,
    onToggle: toggleWidget,
  });
  const hasVisible = (ids: DashboardWidgetKey[]) =>
    editing || ids.some((id) => !hidden(id));
  const saveLayout = async () => {
    setSavingLayout(true);
    const result = await updateOrgSettingsAction(orgSlug, {
      report_dashboard_hidden_widgets: draftHidden,
    });
    setSavingLayout(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    setHiddenWidgets(result.settings.report_dashboard_hidden_widgets);
    setEditing(false);
    toast.success("Diseño del tablero guardado.");
  };
  const refreshVolumetric = async () => {
    try {
      if (await load(true)) {
        setVolumetricChange(null);
        return;
      }
    } catch {
      // La escritura ya se confirmó: conservar el switch optimista.
    }
    toast.error(
      "Se guardó el cambio, pero no se pudo actualizar el tablero. Recargá la página."
    );
  };
  const changeVolumetric = async (id: string, value: boolean) => {
    if (savingVolumetric.current) {
      return;
    }
    savingVolumetric.current = true;
    requestId.current += 1;
    setLoading(false);
    setVolumetricChange({ id, checked: value });
    setSavingFlag(true);
    try {
      const result = await setVolumetricAction(orgSlug, id, value);
      if (!result.success) {
        toast.error(result.error);
        setVolumetricChange(null);
        return;
      }
      await refreshVolumetric();
    } catch {
      setVolumetricChange(null);
      toast.error("No se pudo actualizar el cliente volumétrico.");
    } finally {
      savingVolumetric.current = false;
      setSavingFlag(false);
    }
  };

  return (
    <div className={cn("space-y-4", loading && "opacity-60")}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-semibold text-lg first-letter:uppercase">
            {sellerView ? "Tu progreso · " : ""}
            {MONTH_LONG.format(new Date(`${data.month}-01T12:00:00Z`))}
          </h2>
          <p className="text-muted-foreground text-sm">
            Día hábil {calendar.worked} de {calendar.total} · quedan{" "}
            {calendar.remaining}
          </p>
          <p className="text-muted-foreground text-xs">
            {data.salesByDispatch
              ? "El mes se determina por la fecha de despacho. Solo se incluyen ventas despachadas o entregadas con fecha de despacho."
              : "El mes se determina por la fecha de venta. El despacho y el cobro pueden corresponder a otro mes."}
          </p>
          {supplier ? (
            <p className="text-muted-foreground text-xs">
              Los objetivos generales no se comparan con un proveedor filtrado.
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Filters
            data={data}
            onSeller={setSellerId}
            onSupplier={setSupplier}
            sellerId={sellerId}
            sellers={data.sellers}
            sellerView={sellerView}
            supplier={supplier}
          />
          <DashboardEditControls
            editing={editing}
            isManager={data.isManager && !sellerView}
            onCancel={() => setEditing(false)}
            onEdit={() => {
              setDraftHidden(hiddenWidgets);
              setEditing(true);
            }}
            onSave={saveLayout}
            saving={savingLayout}
          />
          {loading ? <Spinner /> : null}
        </div>
      </div>

      {hasVisible(["units", "kilos", "boxes", "outlets", "revenue"]) ? (
        <div
          className="grid gap-3"
          style={{
            gridTemplateColumns:
              "repeat(auto-fit, minmax(min(100%, 17rem), 1fr))",
          }}
        >
          <DashboardWidget {...widget("units")} label="Unidades">
            <KpiCard
              expected={expected}
              format={fmtUnits}
              hint={data.isManager ? "Cargalo en Objetivos." : undefined}
              progress={data.units}
              title="Unidades"
              unit="u."
            />
          </DashboardWidget>
          <DashboardWidget {...widget("kilos")} label="Kilos">
            <KpiCard
              expected={expected}
              format={(value) => formatValue(value, "decimal")}
              hint="Peso vendido de productos medidos en KG."
              progress={data.kilos}
              title="Kilos"
              unit="kg"
            />
          </DashboardWidget>
          <DashboardWidget {...widget("boxes")} label="Cajas/bultos">
            <KpiCard
              expected={expected}
              format={fmtUnits}
              hint="Cajas completas de productos vendidos por caja."
              progress={data.boxes}
              title="Cajas/bultos"
              unit="cajas"
            />
          </DashboardWidget>
          <DashboardWidget {...widget("outlets")} label="Puntos de venta">
            <KpiCard
              expected={expected}
              format={fmtUnits}
              hint="Clientes distintos que compraron este mes."
              progress={data.outlets}
              title="Puntos de venta"
            />
          </DashboardWidget>
          <DashboardWidget {...widget("revenue")} label="Facturación neta">
            <KpiCard
              expected={expected}
              format={fmtMoney}
              hint="El objetivo en pesos se carga en Progreso comercial."
              progress={data.revenue}
              title="Facturación neta"
            />
          </DashboardWidget>
        </div>
      ) : null}
      {sellerView ? null : (
        <DashboardWidget {...widget("price")} label="Precio promedio">
          <p className="text-muted-foreground text-xs">
            Precio promedio {formatValue(data.avgPrice, "money")} por unidad. La
            rayita en cada barra marca dónde deberías estar hoy.
            {
              " Los clientes volumétricos suman a la facturación, no a unidades ni puntos de venta."
            }
          </p>
        </DashboardWidget>
      )}

      {hasVisible(sellerView ? ["evolution"] : ["evolution", "breakdown"]) ? (
        <div
          className="grid gap-4"
          style={{
            gridTemplateColumns:
              "repeat(auto-fit, minmax(min(100%, 28rem), 1fr))",
          }}
        >
          <DashboardWidget
            {...widget("evolution")}
            className="h-full"
            label="Evolución"
          >
            <SectionCard
              className="flex h-full flex-col"
              right={
                <Segmented
                  onChange={setMeasure}
                  options={MEASURES}
                  value={measure}
                />
              }
              title="Evolución"
            >
              <div className="flex min-h-80 flex-1 px-4 pb-4">
                <EvolutionChart
                  fillHeight
                  measure={measure}
                  points={data.evolution}
                />
              </div>
            </SectionCard>
          </DashboardWidget>
          {sellerView ? null : (
            <DashboardWidget {...widget("breakdown")} label="Desglose mensual">
              <SectionCard
                description="Compará los últimos cuatro meses"
                right={
                  <Segmented
                    onChange={setBreakdownKind}
                    options={BREAKDOWNS}
                    value={breakdownKind}
                  />
                }
                title={`Por ${breakdownLabel.toLowerCase()}`}
              >
                <div className="space-y-3 px-4 pb-4">
                  <Segmented
                    onChange={setBreakdownMeasure}
                    options={MEASURES}
                    value={breakdownMeasure}
                  />
                  <MonthlyBreakdownChart
                    key={`${breakdownKind}-${breakdownMeasure}`}
                    measure={breakdownMeasure}
                    months={data.evolution}
                    rows={data.breakdown[breakdownKind]}
                  />
                  <MonthCategoryDetails
                    categories={data.categories}
                    expected={expected}
                    kind={breakdownKind}
                  />
                </div>
              </SectionCard>
            </DashboardWidget>
          )}
        </div>
      ) : null}

      {!sellerView && (data.suppliers.length || editing) ? (
        <DashboardWidget {...widget("suppliers")} label="Proveedores clave">
          <SectionCard
            description="clientes compradores y unidades de sus marcas"
            title="Proveedores clave"
          >
            <div className="grid gap-3 px-4 pb-4 md:grid-cols-2">
              {data.suppliers.length ? (
                data.suppliers.map((s) => (
                  <SupplierCard expected={expected} key={s.name} supplier={s} />
                ))
              ) : (
                <p className="text-muted-foreground text-sm">
                  No hay proveedores clave este mes.
                </p>
              )}
            </div>
          </SectionCard>
        </DashboardWidget>
      ) : null}

      {sellerView ? null : (
        <DashboardWidget {...widget("buyers")} label="Comprador / no comprador">
          <SectionCard
            description={
              supplier
                ? `de ${supplier}, últimos 4 meses en unidades`
                : "últimos 4 meses en unidades"
            }
            title="Comprador / no comprador"
          >
            <div className="px-4 pb-4">
              <BuyersPanel
                buyers={data.buyers}
                editing={editing}
                hiddenWidgets={currentHidden}
                onOpenCustomer={(id) =>
                  router.push(
                    `/org/${orgSlug}/clientes/${encodeURIComponent(id)}`
                  )
                }
                onToggle={toggleWidget}
                onVolumetric={data.isManager ? changeVolumetric : undefined}
                volumetricChange={volumetricChange}
                volumetricPending={savingFlag}
              />
            </div>
          </SectionCard>
        </DashboardWidget>
      )}

      {!sellerView && (zones?.length || editing) ? (
        <DashboardWidget {...widget("zones")} label="Por zona">
          <SectionCard description="tocá una zona para verla" title="Por zona">
            <div className="px-4 pb-4">
              {zones?.length ? (
                <ZonesTable
                  expected={expected}
                  onOpen={setSellerId}
                  zones={zones}
                />
              ) : (
                <p className="text-muted-foreground text-sm">
                  No hay zonas para mostrar.
                </p>
              )}
            </div>
          </SectionCard>
        </DashboardWidget>
      ) : null}

      {data.notes.map((n) => (
        <p className="text-muted-foreground text-xs" key={n}>
          {n}
        </p>
      ))}
    </div>
  );
}
