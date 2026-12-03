"use client";

import { EyeIcon, EyeSlashIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  KPI_FIELDS,
  KPI_LABELS,
  type KpiField,
  type KpiValues,
  type ProgressWidget,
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
        <label className="mt-2 block text-sm">
          Meta {field === "billing" ? "(ARS)" : ""}
          <input
            className="mt-1 w-full rounded-md border bg-background p-2"
            inputMode={COUNT_FIELDS.has(field) ? "numeric" : "decimal"}
            min="0"
            onChange={(event) => onChange(field, Number(event.target.value))}
            step={COUNT_FIELDS.has(field) ? "1" : "0.01"}
            type="number"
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

function SellerCard({
  row,
  snapshot,
  orgSlug,
  visible,
  brands,
  configuredBrands,
}: {
  row: SellerProgressRow;
  snapshot: SellerProgressSnapshot;
  orgSlug: string;
  visible: KpiField[];
  brands: string[];
  configuredBrands: string[];
}) {
  const [targets, setTargets] = useState<KpiValues>(row.targets);
  const [brandTargets, setBrandTargets] = useState(row.brandTargets);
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
                {money.format(row.brands[brand] ?? 0)}
              </strong>
              {editable ? (
                <label className="mt-2 block text-sm">
                  Meta (ARS)
                  <input
                    className="mt-1 w-full rounded-md border bg-background p-2"
                    inputMode="decimal"
                    min="0"
                    onChange={(event) =>
                      setBrandTargets((current) => ({
                        ...current,
                        [brand]: Number(event.target.value),
                      }))
                    }
                    step="0.01"
                    type="number"
                    value={brandTargets[brand] ?? 0}
                  />
                </label>
              ) : (
                <p className="mt-1 text-muted-foreground text-sm">
                  {brandTargets[brand]
                    ? `Meta: ${money.format(brandTargets[brand])}`
                    : "Sin meta"}
                </p>
              )}
            </div>
          ))}
        </div>
        {editable && (
          <div>
            <Button
              disabled={pending}
              onClick={() => {
                setMessage("");
                startTransition(async () => {
                  const result = await saveProgressGoalAction({
                    orgSlug,
                    sellerId: row.sellerId,
                    month: snapshot.month,
                    targets,
                    brandTargets: Object.fromEntries(
                      configuredBrands.map((brand) => [
                        brand,
                        brandTargets[brand] ?? 0,
                      ])
                    ),
                  });
                  setMessage(
                    result.ok
                      ? "Objetivos guardados."
                      : (result.error ?? "No se pudieron guardar.")
                  );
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
  const [layoutMessage, setLayoutMessage] = useState("");
  const [savingLayout, startSavingLayout] = useTransition();
  useEffect(() => {
    setHidden(snapshot.hiddenKpis);
    setBrands(snapshot.brands);
  }, [snapshot.hiddenKpis, snapshot.brands]);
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
        <nav aria-label="Mes del progreso" className="mt-3 flex gap-4 text-sm">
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
        {snapshot.isAdmin && (
          <div className="mt-4 flex gap-2">
            {editing ? (
              <>
                <Button
                  disabled={savingLayout}
                  onClick={() => setEditing(false)}
                  variant="outline"
                >
                  Cancelar
                </Button>
                <Button disabled={savingLayout} onClick={saveLayout}>
                  {savingLayout ? "Guardando…" : "Guardar progreso"}
                </Button>
              </>
            ) : (
              <Button
                onClick={() => {
                  setDraftHidden(hidden);
                  setDraftBrands(brands);
                  setEditing(true);
                }}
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
        <Card>
          <CardHeader>
            <CardTitle>Indicadores visibles para los vendedores</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-muted-foreground text-sm">
              Ocultar un indicador no modifica sus cálculos ni las metas
              guardadas.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {([...KPI_FIELDS, "brandSales"] as ProgressWidget[]).map(
                (key) => {
                  const isHidden = draftHidden.includes(key);
                  const title =
                    key === "brandSales" ? "Venta x marca" : KPI_LABELS[key];
                  return (
                    <div
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg border p-3 text-sm",
                        isHidden && "text-muted-foreground"
                      )}
                      key={key}
                    >
                      <span className={cn(isHidden && "opacity-50")}>
                        {title}
                      </span>
                      <Button
                        aria-label={`${isHidden ? "Mostrar" : "Ocultar"} ${title}`}
                        onClick={() =>
                          setDraftHidden((current) =>
                            current.includes(key)
                              ? current.filter((item) => item !== key)
                              : [...current, key]
                          )
                        }
                        size="sm"
                        type="button"
                        variant={isHidden ? "default" : "outline"}
                      >
                        {isHidden ? <EyeIcon /> : <EyeSlashIcon />}
                        {isHidden ? "Mostrar" : "Ocultar"}
                      </Button>
                    </div>
                  );
                }
              )}
            </div>
            <div>
              <h3 className="font-medium text-sm">
                Marcas con meta individual
              </h3>
              <div className="mt-2 grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">
                {snapshot.brandOptions.map((brand) => (
                  <label
                    className="flex items-center gap-2 text-sm"
                    key={brand}
                  >
                    <input
                      checked={draftBrands.includes(brand)}
                      onChange={() =>
                        setDraftBrands((current) =>
                          current.includes(brand)
                            ? current.filter((item) => item !== brand)
                            : [...current, brand]
                        )
                      }
                      type="checkbox"
                    />
                    {brand}
                  </label>
                ))}
              </div>
              {!snapshot.brandOptions.length && (
                <p className="text-muted-foreground text-sm">
                  No hay marcas cargadas en productos.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}
      {!snapshot.goalsAvailable && (
        <output className="block rounded-lg border border-amber-500/50 bg-amber-500/10 p-4 text-sm">
          {snapshot.isAdmin
            ? "El avance se puede consultar, pero para asignar objetivos hay que aplicar las migraciones de progreso 20261127160000 y 20261127170000 en este entorno."
            : "El avance está disponible; los objetivos aún no están habilitados."}
        </output>
      )}
      {snapshot.isAdmin && (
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
              <p key={brand}>
                Venta x marca · {brand}:{" "}
                <strong>
                  {money.format(
                    snapshot.rows.reduce(
                      (sum, row) => sum + (row.brands[brand] ?? 0),
                      0
                    )
                  )}
                </strong>{" "}
                / meta{" "}
                {money.format(
                  snapshot.rows.reduce(
                    (sum, row) => sum + (row.brandTargets[brand] ?? 0),
                    0
                  )
                )}
              </p>
            ))}
            <p className="text-muted-foreground">
              Asigná y guardá las metas individuales debajo. Las metas del
              equipo son su suma. Las metas anteriores a este cambio deben
              definirse nuevamente.
            </p>
          </CardContent>
        </Card>
      )}
      {snapshot.rows.length === 0 && <p>No hay vendedores activos.</p>}
      {snapshot.rows.map((row) => (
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
