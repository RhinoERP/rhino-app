"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { ProductGoalsEditor } from "@/components/product-goals/product-goals-editor";
import {
  hasProgressLayoutChanges,
  ProgressLayoutEditor,
} from "@/components/seller-progress/progress-layout-editor";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatAmountInput, parseAmountInput } from "@/lib/amounts";
import {
  KPI_FIELDS,
  KPI_LABELS,
  type KpiField,
  type KpiValues,
  type ProductGoalMeasure,
  type ProductGoalValues,
} from "@/modules/seller-progress/progress";
import {
  saveProgressGoalAction,
  saveProgressLayoutAction,
} from "@/modules/seller-progress/progress.actions";
import type {
  SellerProgressRow,
  SellerProgressSnapshot,
} from "@/modules/seller-progress/progress.service";

const money = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const number = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });
const COUNT_FIELDS = new Set<KpiField>([
  "units",
  "sellingSites",
  "boxes",
  "newCustomers",
  "buyingCustomers",
  "products",
  "visitedCustomers",
]);
const KPI_HINTS: Partial<Record<KpiField, string>> = {
  kilos: "Suma de KG y LT de ventas confirmadas.",
  boxes: "Cajas completas según unidades por caja.",
  newCustomers: "Clientes con su primera compra en la organización este mes.",
  buyingCustomers: "Clientes distintos con compra confirmada este mes.",
  products: "Productos distintos vendidos este mes.",
  visitedCustomers: "Clientes distintos con visita registrada este mes.",
};

function display(key: KpiField, value: number): string {
  return key === "billing" ? money.format(value) : number.format(value);
}

function GoalInput({
  value,
  decimals,
  onChange,
  id,
}: {
  value: number;
  decimals: number;
  onChange: (value: number) => void;
  id: string;
}) {
  const [text, setText] = useState(() =>
    value
      ? formatAmountInput(String(value).replace(".", ","), {
          maxDecimals: decimals,
        })
      : ""
  );
  useEffect(() => {
    if (parseAmountInput(text, { maxDecimals: decimals }) !== value) {
      setText(
        value
          ? formatAmountInput(String(value).replace(".", ","), {
              maxDecimals: decimals,
            })
          : ""
      );
    }
  }, [value, decimals, text]);
  return (
    <input
      className="mt-1 w-full rounded-md border bg-background p-2"
      id={id}
      inputMode={decimals ? "decimal" : "numeric"}
      onChange={(event) => {
        const formatted = formatAmountInput(event.target.value, {
          maxDecimals: decimals,
        });
        setText(formatted);
        onChange(parseAmountInput(formatted, { maxDecimals: decimals }));
      }}
      type="text"
      value={text}
    />
  );
}

function KpiCard({
  title,
  field,
  actual,
  targets,
  editable,
  onChange,
}: {
  title: string;
  field: KpiField;
  actual: KpiValues;
  targets: KpiValues;
  editable: boolean;
  onChange: (key: KpiField, value: number) => void;
}) {
  return (
    <div className="rounded-lg border p-4">
      <h3 className="text-muted-foreground text-sm">{title}</h3>
      <strong className="text-xl">{display(field, actual[field])}</strong>
      {KPI_HINTS[field] && (
        <p className="text-muted-foreground text-xs">{KPI_HINTS[field]}</p>
      )}
      {editable ? (
        <label className="mt-2 block text-sm" htmlFor={`goal-${field}`}>
          Meta {field === "billing" ? "(ARS)" : ""}
          <GoalInput
            decimals={COUNT_FIELDS.has(field) ? 0 : 2}
            id={`goal-${field}`}
            onChange={(value) => onChange(field, value)}
            value={targets[field]}
          />
        </label>
      ) : (
        <p className="mt-1 text-muted-foreground text-sm">
          {targets[field]
            ? `Meta: ${display(field, targets[field])}`
            : "Sin meta"}
        </p>
      )}
    </div>
  );
}

const PRODUCT_LABELS: Record<ProductGoalMeasure, string> = {
  units: "Unidades",
  kilos: "KG/LT",
  billing: "Facturación",
};
export const PRIMARY_KPI_OPTIONS = KPI_FIELDS.map((measure) => ({
  value: measure,
  label: KPI_LABELS[measure],
}));

function ProductGoalsCard({
  title,
  actual,
  targets,
  selectedMeasure,
  editable,
  onChange,
}: {
  title: string;
  actual: ProductGoalValues;
  targets: ProductGoalValues;
  selectedMeasure: ProductGoalMeasure;
  editable: boolean;
  onChange: (measure: ProductGoalMeasure, value: number) => void;
}) {
  return (
    <div className="rounded-lg border p-4">
      <h3 className="text-muted-foreground text-sm">{title}</h3>
      <div className="mt-2 space-y-2">
        <div>
          <p className="text-muted-foreground text-xs">
            {PRODUCT_LABELS[selectedMeasure]}
          </p>
          <strong className="text-lg">
            {selectedMeasure === "billing"
              ? money.format(actual[selectedMeasure])
              : number.format(actual[selectedMeasure])}
          </strong>
          {editable ? (
            <label
              className="block text-sm"
              htmlFor={`product-${title}-${selectedMeasure}`}
            >
              Meta {selectedMeasure === "billing" ? "(ARS)" : ""}
              <GoalInput
                decimals={selectedMeasure === "units" ? 0 : 2}
                id={`product-${title}-${selectedMeasure}`}
                onChange={(value) => onChange(selectedMeasure, value)}
                value={targets[selectedMeasure]}
              />
            </label>
          ) : (
            <p className="text-muted-foreground text-xs">
              {targets[selectedMeasure] > 0
                ? `Meta: ${selectedMeasure === "billing" ? money.format(targets[selectedMeasure]) : number.format(targets[selectedMeasure])}`
                : "Sin meta"}
            </p>
          )}
          {targets[selectedMeasure] > 0 && (
            <p className="text-muted-foreground text-xs">
              {number.format(
                (actual[selectedMeasure] / targets[selectedMeasure]) * 100
              )}
              % de la meta
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export function SellerCard({
  row,
  snapshot,
  orgSlug,
  visible,
  brands,
  suppliers,
  brandMeasuresSelected = {},
  supplierMeasuresSelected = {},
  configuredBrands,
  onSaved,
  onSavingChange,
}: {
  row: SellerProgressRow;
  snapshot: SellerProgressSnapshot;
  orgSlug: string;
  visible: KpiField[];
  brands: string[];
  suppliers: { id: string; name: string }[];
  brandMeasuresSelected?: Record<string, ProductGoalMeasure>;
  supplierMeasuresSelected?: Record<string, ProductGoalMeasure>;
  configuredBrands: string[];
  onSaved?: () => void;
  onSavingChange?: (saving: boolean) => void;
}) {
  const [targets, setTargets] = useState<KpiValues>(row.targets);
  const [brandGoals, setBrandGoals] = useState(row.brandGoals);
  const [supplierGoals, setSupplierGoals] = useState(row.supplierGoals);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const editable = snapshot.isAdmin && snapshot.goalsAvailable;
  const onChange = (key: KpiField, value: number) =>
    setTargets((current) => ({ ...current, [key]: value }));
  const percentage = targets.billing
    ? Math.round((row.actual.billing / targets.billing) * 100)
    : 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{row.sellerName}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {visible.includes("billing") && (
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <strong className="text-2xl">
                {money.format(row.actual.billing)}
              </strong>
              <span className="text-muted-foreground text-sm">
                {targets.billing
                  ? `${percentage}% de ${money.format(targets.billing)} facturados`
                  : "Sin meta de facturación"}
              </span>
            </div>
            <div
              aria-label={`${percentage}% de la meta de facturación`}
              aria-valuemax={100}
              aria-valuemin={0}
              aria-valuenow={Math.max(0, Math.min(100, percentage))}
              className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
              role="progressbar"
            >
              <div
                className="h-full bg-primary"
                style={{ width: `${Math.max(0, Math.min(100, percentage))}%` }}
              />
            </div>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {visible.map((field) => (
            <KpiCard
              actual={row.actual}
              editable={editable}
              field={field}
              key={field}
              onChange={onChange}
              targets={targets}
              title={KPI_LABELS[field]}
            />
          ))}
          {brands.map((brand) => (
            <ProductGoalsCard
              actual={
                row.brandMeasures[brand] ?? { units: 0, kilos: 0, billing: 0 }
              }
              editable={editable}
              key={brand}
              onChange={(measure, value) =>
                setBrandGoals((current) => ({
                  ...current,
                  [brand]: { ...current[brand], [measure]: value },
                }))
              }
              selectedMeasure={brandMeasuresSelected[brand] ?? "units"}
              targets={brandGoals[brand] ?? { units: 0, kilos: 0, billing: 0 }}
              title={`Venta x marca · ${brand}`}
            />
          ))}
          {suppliers.map((supplier) => (
            <ProductGoalsCard
              actual={
                row.supplierMeasures[supplier.id] ?? {
                  units: 0,
                  kilos: 0,
                  billing: 0,
                }
              }
              editable={editable}
              key={supplier.id}
              onChange={(measure, value) =>
                setSupplierGoals((current) => ({
                  ...current,
                  [supplier.id]: { ...current[supplier.id], [measure]: value },
                }))
              }
              selectedMeasure={supplierMeasuresSelected[supplier.id] ?? "units"}
              targets={
                supplierGoals[supplier.id] ?? { units: 0, kilos: 0, billing: 0 }
              }
              title={`Venta x proveedor · ${supplier.name}`}
            />
          ))}
        </div>
        {editable && (
          <div>
            <Button
              disabled={pending}
              onClick={() => {
                setMessage("");
                onSavingChange?.(true);
                startTransition(async () => {
                  try {
                    const result = await saveProgressGoalAction({
                      orgSlug,
                      sellerId: row.sellerId,
                      month: snapshot.month,
                      targets,
                      brandTargets: Object.fromEntries(
                        configuredBrands.map((brand) => [
                          brand,
                          row.brandTargets[brand] ?? 0,
                        ])
                      ),
                      brandGoals,
                      supplierGoals,
                    });
                    if (result.ok) {
                      onSaved?.();
                    } else {
                      setMessage(result.error ?? "No se pudieron guardar.");
                    }
                  } catch {
                    setMessage("No se pudieron guardar los objetivos.");
                  } finally {
                    onSavingChange?.(false);
                  }
                });
              }}
              type="button"
            >
              {pending ? "Guardando…" : "Guardar objetivos"}
            </Button>
            {message && (
              <p aria-live="polite" className="mt-2 text-sm">
                {message}
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function TeamBrandSummary({
  brand,
  rows,
  measure = "units",
}: {
  brand: string;
  rows: SellerProgressRow[];
  measure?: ProductGoalMeasure;
}) {
  return (
    <p>
      Venta x marca · {brand}:{" "}
      {[measure].map((selected) => {
        const actual = rows.reduce(
          (sum, row) => sum + (row.brandMeasures[brand]?.[selected] ?? 0),
          0
        );
        const target = rows.reduce(
          (sum, row) => sum + (row.brandGoals[brand]?.[selected] ?? 0),
          0
        );
        return (
          <span className="mr-3" key={selected}>
            {PRODUCT_LABELS[selected]}:{" "}
            <strong>
              {selected === "billing"
                ? money.format(actual)
                : number.format(actual)}
            </strong>
            {" / meta "}
            {selected === "billing"
              ? money.format(target)
              : number.format(target)}
          </span>
        );
      })}
    </p>
  );
}

function AdminGoalsPicker({
  snapshot,
  orgSlug,
  periodLabel,
  visible,
  visibleBrands,
  suppliers,
  configuredBrands,
  onSaved,
}: {
  snapshot: SellerProgressSnapshot;
  orgSlug: string;
  periodLabel: string;
  visible: KpiField[];
  visibleBrands: string[];
  suppliers: { id: string; name: string }[];
  configuredBrands: string[];
  onSaved: () => void;
}) {
  const [selectedSellerId, setSelectedSellerId] = useState("");
  const [savedGoalsMessage, setSavedGoalsMessage] = useState("");
  const [savingGoals, setSavingGoals] = useState(false);
  const selectedSeller = snapshot.rows.find(
    (row) => row.sellerId === selectedSellerId
  );

  if (snapshot.rows.length === 0) {
    return <p>No hay vendedores activos.</p>;
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Objetivos individuales · {periodLabel}</CardTitle>
        </CardHeader>
        <CardContent>
          <label className="text-sm" htmlFor="seller-progress-goal-person">
            Elegí a quién cargar objetivos
          </label>
          <Select
            disabled={savingGoals}
            onValueChange={(sellerId) => {
              setSelectedSellerId(sellerId);
              setSavedGoalsMessage("");
            }}
            value={selectedSellerId}
          >
            <SelectTrigger
              className="mt-2 w-full sm:w-80"
              id="seller-progress-goal-person"
            >
              <SelectValue placeholder="Seleccionar persona" />
            </SelectTrigger>
            <SelectContent>
              {snapshot.rows.map((row) => (
                <SelectItem key={row.sellerId} value={row.sellerId}>
                  {row.sellerName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="mt-2 text-muted-foreground text-sm">
            Seleccioná una persona para ver y editar sus objetivos.
          </p>
        </CardContent>
      </Card>
      {savedGoalsMessage && (
        <output
          aria-live="polite"
          className="block rounded-lg border p-3 text-sm"
        >
          {savedGoalsMessage}
        </output>
      )}
      {selectedSeller && (
        <SellerCard
          brandMeasuresSelected={snapshot.brandMeasuresSelected}
          brands={visibleBrands}
          configuredBrands={configuredBrands}
          key={`${snapshot.month}:${selectedSeller.sellerId}`}
          onSaved={() => {
            setSavedGoalsMessage(
              `Objetivos de ${selectedSeller.sellerName} guardados.`
            );
            setSelectedSellerId((current) =>
              current === selectedSeller.sellerId ? "" : current
            );
            onSaved();
          }}
          onSavingChange={setSavingGoals}
          orgSlug={orgSlug}
          row={selectedSeller}
          snapshot={snapshot}
          supplierMeasuresSelected={snapshot.supplierMeasuresSelected}
          suppliers={suppliers}
          visible={visible}
        />
      )}
    </>
  );
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: compone la vista administrativa y la del vendedor con controles condicionales existentes
export function ProgressPage({
  snapshot,
  orgSlug,
}: {
  snapshot: SellerProgressSnapshot;
  orgSlug: string;
}) {
  const router = useRouter();
  const [hidden, setHidden] = useState(snapshot.hiddenKpis);
  const [brands, setBrands] = useState(snapshot.brands);
  const [suppliers, setSuppliers] = useState(
    snapshot.suppliers.map((s) => s.id)
  );
  const [suppliersHidden, setSuppliersHidden] = useState(
    snapshot.suppliersHidden
  );
  const [brandMeasures, setBrandMeasures] = useState(
    snapshot.brandMeasuresSelected
  );
  const [supplierMeasures, setSupplierMeasures] = useState(
    snapshot.supplierMeasuresSelected
  );
  const [primary, setPrimary] = useState(snapshot.primary);
  const [draftHidden, setDraftHidden] = useState(snapshot.hiddenKpis);
  const [draftBrands, setDraftBrands] = useState(snapshot.brands);
  const [draftSuppliers, setDraftSuppliers] = useState(suppliers);
  const [draftSuppliersHidden, setDraftSuppliersHidden] =
    useState(suppliersHidden);
  const [draftBrandMeasures, setDraftBrandMeasures] = useState(brandMeasures);
  const [draftSupplierMeasures, setDraftSupplierMeasures] =
    useState(supplierMeasures);
  const [draftPrimary, setDraftPrimary] = useState(primary);
  const [editing, setEditing] = useState(false);
  const [rangeFrom, setRangeFrom] = useState(
    snapshot.range?.from ?? snapshot.month
  );
  const [rangeTo, setRangeTo] = useState(
    snapshot.range?.to ??
      new Date(
        Date.UTC(
          Number(snapshot.month.slice(0, 4)),
          Number(snapshot.month.slice(5, 7)),
          0
        )
      )
        .toISOString()
        .slice(0, 10)
  );
  useEffect(() => {
    setRangeFrom(snapshot.range?.from ?? snapshot.month);
    setRangeTo(
      snapshot.range?.to ??
        new Date(
          Date.UTC(
            Number(snapshot.month.slice(0, 4)),
            Number(snapshot.month.slice(5, 7)),
            0
          )
        )
          .toISOString()
          .slice(0, 10)
    );
  }, [snapshot.range?.from, snapshot.range?.to, snapshot.month]);
  const [layoutMessage, setLayoutMessage] = useState("");
  const [savingLayout, startSavingLayout] = useTransition();
  useEffect(() => {
    setHidden(snapshot.hiddenKpis);
    setBrands(snapshot.brands);
    setSuppliers(snapshot.suppliers.map((s) => s.id));
    setSuppliersHidden(snapshot.suppliersHidden);
    setBrandMeasures(snapshot.brandMeasuresSelected);
    setSupplierMeasures(snapshot.supplierMeasuresSelected);
    setPrimary(snapshot.primary);
  }, [
    snapshot.hiddenKpis,
    snapshot.brands,
    snapshot.suppliers,
    snapshot.suppliersHidden,
    snapshot.brandMeasuresSelected,
    snapshot.supplierMeasuresSelected,
    snapshot.primary,
  ]);
  const layoutChanged =
    hasProgressLayoutChanges(hidden, brands, draftHidden, draftBrands) ||
    [...suppliers].sort().join("|") !== [...draftSuppliers].sort().join("|") ||
    suppliersHidden !== draftSuppliersHidden ||
    draftBrands.some(
      (brand) =>
        (brandMeasures[brand] ?? "units") !==
        (draftBrandMeasures[brand] ?? "units")
    ) ||
    draftSuppliers.some(
      (id) =>
        (supplierMeasures[id] ?? "units") !==
        (draftSupplierMeasures[id] ?? "units")
    ) ||
    JSON.stringify(primary) !== JSON.stringify(draftPrimary);
  const cancelLayout = () => {
    setEditing(false);
    setLayoutMessage("");
  };
  const toggleKpi = (key: (typeof snapshot.hiddenKpis)[number]) =>
    setDraftHidden((current) =>
      current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key]
    );
  const visible = KPI_FIELDS.filter((key) => !hidden.includes(key));
  const visibleBrands = hidden.includes("brandSales") ? [] : brands;
  const visibleSuppliers = suppliersHidden ? [] : snapshot.suppliers;
  const label = new Intl.DateTimeFormat("es-AR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${snapshot.month}T12:00:00Z`));
  const next = new Date(`${snapshot.currentMonth}T12:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const nextMonth = next.toISOString().slice(0, 10);
  const team = snapshot.rows.reduce(
    (totals, row) => {
      for (const key of KPI_FIELDS) {
        totals.actual[key] += row.actual[key];
        totals.targets[key] += row.targets[key];
      }
      return totals;
    },
    {
      actual: Object.fromEntries(
        KPI_FIELDS.map((key) => [key, 0])
      ) as KpiValues,
      targets: Object.fromEntries(
        KPI_FIELDS.map((key) => [key, 0])
      ) as KpiValues,
    }
  );
  const saveLayout = () => {
    setLayoutMessage("");
    startSavingLayout(async () => {
      const result = await saveProgressLayoutAction({
        orgSlug,
        hiddenKpis: draftHidden,
        brands: draftBrands,
        suppliers: draftSuppliers,
        suppliersHidden: draftSuppliersHidden,
        brandMeasures: Object.fromEntries(
          draftBrands.map((brand) => [
            brand,
            draftBrandMeasures[brand] ?? "units",
          ])
        ),
        supplierMeasures: Object.fromEntries(
          draftSuppliers.map((id) => [id, draftSupplierMeasures[id] ?? "units"])
        ),
        primary: draftPrimary,
      });
      if (result.ok) {
        setHidden(draftHidden);
        setBrands(draftBrands);
        setSuppliers(draftSuppliers);
        setSuppliersHidden(draftSuppliersHidden);
        setBrandMeasures(draftBrandMeasures);
        setSupplierMeasures(draftSupplierMeasures);
        setPrimary(draftPrimary);
        setEditing(false);
        setLayoutMessage("Diseño del progreso guardado.");
        router.refresh();
      } else {
        setLayoutMessage(result.error ?? "No se pudo guardar el diseño.");
      }
    });
  };
  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 p-2 pb-8">
      <Tabs defaultValue="progreso">
        {snapshot.isAdmin && (
          <TabsList aria-label="Secciones de Progreso comercial">
            <TabsTrigger value="progreso">Progreso comercial</TabsTrigger>
            <TabsTrigger value="metas">Metas</TabsTrigger>
          </TabsList>
        )}
        <TabsContent className="space-y-5" value="progreso">
          <header>
            <h1 className="font-bold text-2xl">
              {snapshot.isAdmin ? "Progreso del equipo" : "Mi progreso"}
            </h1>
            <p className="text-muted-foreground">
              {label} · Avance mensual de ventas, clientes, productos y visitas.
            </p>
            <p className="text-muted-foreground text-sm">
              Disponible con conexión. La actividad de la PWA aparece al
              sincronizarse.
            </p>
            {!editing && (
              <nav
                aria-label="Mes del progreso"
                className="mt-3 flex gap-4 text-sm"
              >
                <Link
                  className="text-primary underline"
                  href={`/org/${orgSlug}/mi-progreso`}
                >
                  Mes actual
                </Link>
                <Link
                  className="text-primary underline"
                  href={`/org/${orgSlug}/mi-progreso?mes=${nextMonth}`}
                >
                  Mes siguiente
                </Link>
              </nav>
            )}
            {snapshot.isAdmin && !editing && (
              <div className="mt-3 flex flex-wrap items-end gap-2 text-sm">
                <label>
                  Desde
                  <input
                    aria-label="Desde"
                    className="ml-2 rounded-md border bg-background p-2"
                    max={rangeTo}
                    min={snapshot.month}
                    onChange={(event) => setRangeFrom(event.target.value)}
                    type="date"
                    value={rangeFrom}
                  />
                </label>
                <label>
                  Hasta
                  <input
                    aria-label="Hasta"
                    className="ml-2 rounded-md border bg-background p-2"
                    max={new Date(
                      Date.UTC(
                        Number(snapshot.month.slice(0, 4)),
                        Number(snapshot.month.slice(5, 7)),
                        0
                      )
                    )
                      .toISOString()
                      .slice(0, 10)}
                    min={rangeFrom}
                    onChange={(event) => setRangeTo(event.target.value)}
                    type="date"
                    value={rangeTo}
                  />
                </label>
                <Button
                  disabled={!(rangeFrom && rangeTo) || rangeFrom > rangeTo}
                  onClick={() =>
                    router.push(
                      `/org/${orgSlug}/mi-progreso?mes=${snapshot.month}&desde=${rangeFrom}&hasta=${rangeTo}`
                    )
                  }
                  type="button"
                  variant="outline"
                >
                  Aplicar período
                </Button>
                {snapshot.range && (
                  <Link
                    className="text-primary underline"
                    href={`/org/${orgSlug}/mi-progreso?mes=${snapshot.month}`}
                  >
                    Ver mes completo
                  </Link>
                )}
              </div>
            )}
            {snapshot.isAdmin && (
              <div className="mt-4">
                {editing ? (
                  <p className="font-medium text-primary text-sm">
                    Editando diseño · las metas se gestionan fuera de este modo
                  </p>
                ) : (
                  <Button
                    onClick={() => {
                      setDraftHidden(hidden);
                      setDraftBrands(brands);
                      setDraftSuppliers(suppliers);
                      setDraftSuppliersHidden(suppliersHidden);
                      setDraftBrandMeasures(brandMeasures);
                      setDraftSupplierMeasures(supplierMeasures);
                      setDraftPrimary(primary);
                      setLayoutMessage("");
                      setEditing(true);
                    }}
                    type="button"
                    variant="outline"
                  >
                    Editar progreso
                  </Button>
                )}
              </div>
            )}
            {layoutMessage && (
              <p aria-live="polite" className="mt-2 text-sm">
                {layoutMessage}
              </p>
            )}
          </header>
          {snapshot.isAdmin && editing && (
            <>
              <div className="space-y-3 rounded-lg border p-4">
                <label
                  className="mb-2 block text-sm"
                  htmlFor="seller-progress-primary"
                >
                  Meta principal del inicio PWA
                </label>
                <Combobox
                  className="w-full"
                  emptyText="No hay indicadores que coincidan."
                  id="seller-progress-primary"
                  onChange={(measure) =>
                    setDraftPrimary({
                      kind: "kpi",
                      measure:
                        measure as SellerProgressSnapshot["primary"]["measure"],
                      ref: "",
                    })
                  }
                  options={PRIMARY_KPI_OPTIONS}
                  searchPlaceholder="Buscar indicador..."
                  value={draftPrimary.measure}
                />
              </div>
              <ProgressLayoutEditor
                brandMeasures={draftBrandMeasures}
                brandOptions={snapshot.brandOptions}
                brands={draftBrands}
                changed={layoutChanged}
                hidden={draftHidden}
                onAddBrand={(brand) =>
                  setDraftBrands((current) =>
                    current.includes(brand) ? current : [...current, brand]
                  )
                }
                onAddSupplier={(id) =>
                  setDraftSuppliers((current) =>
                    current.includes(id) ? current : [...current, id]
                  )
                }
                onBrandMeasure={(brand, measure) =>
                  setDraftBrandMeasures((current) => ({
                    ...current,
                    [brand]: measure,
                  }))
                }
                onCancel={cancelLayout}
                onRemoveBrand={(brand) => {
                  setDraftBrands((current) =>
                    current.filter((item) => item !== brand)
                  );
                  setDraftPrimary((current) =>
                    current.kind === "brand" && current.ref === brand
                      ? { kind: "kpi", ref: "", measure: "billing" }
                      : current
                  );
                }}
                onRemoveSupplier={(id) => {
                  setDraftSuppliers((current) =>
                    current.filter((item) => item !== id)
                  );
                  setDraftPrimary((current) =>
                    current.kind === "supplier" && current.ref === id
                      ? { kind: "kpi", ref: "", measure: "billing" }
                      : current
                  );
                }}
                onSave={saveLayout}
                onSupplierMeasure={(id, measure) =>
                  setDraftSupplierMeasures((current) => ({
                    ...current,
                    [id]: measure,
                  }))
                }
                onToggle={toggleKpi}
                onToggleSuppliers={() =>
                  setDraftSuppliersHidden((current) => !current)
                }
                preview={snapshot.rows[0]}
                saving={savingLayout}
                supplierMeasures={draftSupplierMeasures}
                supplierOptions={snapshot.supplierOptions}
                suppliers={draftSuppliers}
                suppliersHidden={draftSuppliersHidden}
              />
            </>
          )}
          {!(editing || snapshot.goalsAvailable) && (
            <output className="block rounded-lg border border-amber-500/50 bg-amber-500/10 p-4 text-sm">
              {snapshot.isAdmin
                ? "El avance se puede consultar, pero para asignar objetivos hay que aplicar las migraciones de progreso 20261127160000 y 20261127170000 en este entorno."
                : "El avance está disponible; los objetivos aún no están habilitados."}
            </output>
          )}
          {snapshot.isAdmin && !editing && (
            <Card>
              <CardHeader>
                <CardTitle>Objetivos del equipo · {label}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {visible.map((key) => (
                  <p key={key}>
                    {KPI_LABELS[key]}:{" "}
                    <strong>{display(key, team.actual[key])}</strong> / meta{" "}
                    {display(key, team.targets[key])}
                  </p>
                ))}
                {visibleBrands.map((brand) => (
                  <TeamBrandSummary
                    brand={brand}
                    key={brand}
                    measure={snapshot.brandMeasuresSelected[brand] ?? "units"}
                    rows={snapshot.rows}
                  />
                ))}
                {visibleSuppliers.map((supplier) => (
                  <p key={supplier.id}>
                    Venta x proveedor · {supplier.name}:{" "}
                    {[
                      snapshot.supplierMeasuresSelected[supplier.id] ?? "units",
                    ].map((measure) => {
                      const actual = snapshot.rows.reduce(
                        (sum, row) =>
                          sum +
                          (row.supplierMeasures[supplier.id]?.[measure] ?? 0),
                        0
                      );
                      const target = snapshot.rows.reduce(
                        (sum, row) =>
                          sum +
                          (row.supplierGoals[supplier.id]?.[measure] ?? 0),
                        0
                      );
                      return (
                        <span className="mr-3" key={measure}>
                          {PRODUCT_LABELS[measure]}:{" "}
                          {measure === "billing"
                            ? money.format(actual)
                            : number.format(actual)}{" "}
                          / meta{" "}
                          {measure === "billing"
                            ? money.format(target)
                            : number.format(target)}
                        </span>
                      );
                    })}
                  </p>
                ))}
                <p className="text-muted-foreground">
                  {snapshot.range
                    ? `Avance del ${snapshot.range.from} al ${snapshot.range.to}; las metas son mensuales y no se prorratean. `
                    : ""}
                  Las metas del equipo son la suma de las metas individuales.
                  Elegí a quién cargar objetivos debajo. Las metas anteriores a
                  este cambio deben definirse nuevamente.
                </p>
              </CardContent>
            </Card>
          )}
          {snapshot.isAdmin && !editing && (
            <AdminGoalsPicker
              configuredBrands={brands}
              key={snapshot.month}
              onSaved={() => router.refresh()}
              orgSlug={orgSlug}
              periodLabel={label}
              snapshot={snapshot}
              suppliers={visibleSuppliers}
              visible={visible}
              visibleBrands={visibleBrands}
            />
          )}
          {!(snapshot.isAdmin || editing) &&
            snapshot.rows.map((row) => (
              <SellerCard
                brandMeasuresSelected={snapshot.brandMeasuresSelected}
                brands={visibleBrands}
                configuredBrands={brands}
                key={`${snapshot.month}:${row.sellerId}`}
                orgSlug={orgSlug}
                row={row}
                snapshot={snapshot}
                supplierMeasuresSelected={snapshot.supplierMeasuresSelected}
                suppliers={visibleSuppliers}
                visible={visible}
              />
            ))}
        </TabsContent>
        {snapshot.isAdmin && (
          <TabsContent value="metas">
            <ProductGoalsEditor orgSlug={orgSlug} />
          </TabsContent>
        )}
      </Tabs>
    </main>
  );
}
