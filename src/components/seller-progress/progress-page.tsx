"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  hasProgressLayoutChanges,
  ProgressLayoutEditor,
} from "@/components/seller-progress/progress-layout-editor";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatAmountInput, parseAmountInput } from "@/lib/amounts";
import {
  KPI_FIELDS,
  KPI_LABELS,
  type KpiField,
  type KpiValues,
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

export function SellerCard({
  row,
  snapshot,
  orgSlug,
  visible,
  brands,
  configuredBrands,
  onSaved,
  onSavingChange,
}: {
  row: SellerProgressRow;
  snapshot: SellerProgressSnapshot;
  orgSlug: string;
  visible: KpiField[];
  brands: string[];
  configuredBrands: string[];
  onSaved?: () => void;
  onSavingChange?: (saving: boolean) => void;
}) {
  const [targets, setTargets] = useState<KpiValues>(row.targets);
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
            <div className="rounded-lg border p-4" key={brand}>
              <h3 className="text-muted-foreground text-sm">
                Venta x marca · {brand}
              </h3>
              <strong className="text-xl">
                {number.format(row.brandUnits[brand] ?? 0)} u.
              </strong>
            </div>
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
}: {
  brand: string;
  rows: SellerProgressRow[];
}) {
  return (
    <p>
      Venta x marca · {brand}:{" "}
      <strong>
        {number.format(
          rows.reduce((sum, row) => sum + (row.brandUnits[brand] ?? 0), 0)
        )}{" "}
        u.
      </strong>
    </p>
  );
}

function AdminGoalsPicker({
  snapshot,
  orgSlug,
  periodLabel,
  visible,
  visibleBrands,
  configuredBrands,
  onSaved,
}: {
  snapshot: SellerProgressSnapshot;
  orgSlug: string;
  periodLabel: string;
  visible: KpiField[];
  visibleBrands: string[];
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
  const [draftHidden, setDraftHidden] = useState(snapshot.hiddenKpis);
  const [draftBrands, setDraftBrands] = useState(snapshot.brands);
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
  }, [snapshot.hiddenKpis, snapshot.brands]);
  const layoutChanged = hasProgressLayoutChanges(
    hidden,
    brands,
    draftHidden,
    draftBrands
  );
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
      });
      if (result.ok) {
        setHidden(draftHidden);
        setBrands(draftBrands);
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
        <ProgressLayoutEditor
          brandOptions={snapshot.brandOptions}
          brands={draftBrands}
          changed={layoutChanged}
          hidden={draftHidden}
          onAddBrand={(brand) =>
            setDraftBrands((current) =>
              current.includes(brand) ? current : [...current, brand]
            )
          }
          onCancel={cancelLayout}
          onRemoveBrand={(brand) =>
            setDraftBrands((current) =>
              current.filter((item) => item !== brand)
            )
          }
          onSave={saveLayout}
          onToggle={toggleKpi}
          preview={snapshot.rows[0]}
          saving={savingLayout}
        />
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
                rows={snapshot.rows}
              />
            ))}
            <p className="text-muted-foreground">
              {snapshot.range
                ? `Avance del ${snapshot.range.from} al ${snapshot.range.to}; las metas son mensuales y no se prorratean. `
                : ""}
              Las metas del equipo son la suma de las metas individuales. Elegí
              a quién cargar objetivos debajo. Las metas anteriores a este
              cambio deben definirse nuevamente.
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
          visible={visible}
          visibleBrands={visibleBrands}
        />
      )}
      {!(snapshot.isAdmin || editing) &&
        snapshot.rows.map((row) => (
          <SellerCard
            brands={visibleBrands}
            configuredBrands={brands}
            key={`${snapshot.month}:${row.sellerId}`}
            orgSlug={orgSlug}
            row={row}
            snapshot={snapshot}
            visible={visible}
          />
        ))}
    </main>
  );
}
