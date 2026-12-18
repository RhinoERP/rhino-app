import { ArrowUpRight, ChartNoAxesCombined } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/format";
import {
  type BillingProgressTone,
  billingProgressState,
} from "@/modules/seller-progress/billing-progress";

const colors = {
  red: {
    surface: "to-rose-50/70 dark:to-rose-950/20",
    accent: "bg-rose-500",
    text: "text-rose-700 dark:text-rose-300",
    badge: "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
  },
  yellow: {
    surface: "to-amber-50/70 dark:to-amber-950/20",
    accent: "bg-amber-400",
    text: "text-amber-700 dark:text-amber-300",
    badge:
      "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
  },
  green: {
    surface: "to-emerald-50/70 dark:to-emerald-950/20",
    accent: "bg-emerald-500",
    text: "text-emerald-700 dark:text-emerald-300",
    badge:
      "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
} as const;

const monthLabel = (month: string) =>
  new Intl.DateTimeFormat("es-AR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}T12:00:00Z`));

type BillingProgress = {
  month: string;
  actual: number;
  target: number;
  goalsAvailable: boolean;
  label?: string;
  measure?:
    | "billing"
    | "units"
    | "kilos"
    | "boxes"
    | "products"
    | "buyingCustomers"
    | "sellingSites"
    | "newCustomers"
    | "visitedCustomers";
};
const formatProgress = (value: number, measure?: BillingProgress["measure"]) =>
  measure === "billing"
    ? formatCurrency(value)
    : value.toLocaleString("es-AR", { maximumFractionDigits: 2 });

type BillingCardProps = {
  progress?: BillingProgress;
  loading?: boolean;
  error?: boolean;
};

function progressCaption(measure?: BillingProgress["measure"]) {
  if (!measure || measure === "billing") {
    return "Facturado este mes";
  }
  if (["units", "kilos", "boxes", "products"].includes(measure)) {
    return "Vendido este mes";
  }
  return "Avance este mes";
}

function BillingDetails({ progress }: { progress: BillingProgress }) {
  const state = billingProgressState(progress.actual, progress.target);
  const theme = state ? colors[state.tone] : null;

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-muted-foreground text-xs">
            {progressCaption(progress.measure)}
          </p>
          <p className="font-bold text-2xl tabular-nums tracking-tight">
            {formatProgress(progress.actual, progress.measure ?? "billing")}
          </p>
        </div>
        {state && (
          <span
            className={`rounded-full px-3 py-1 font-semibold text-sm tabular-nums ${theme?.badge}`}
          >
            {state.percentage}%
          </span>
        )}
      </div>
      {state ? (
        <>
          <div
            aria-label={`${state.percentage}% de la meta de ${progress.label ?? "facturación"}`}
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={state.fill}
            className="h-3 overflow-hidden rounded-full bg-foreground/10"
            role="progressbar"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-500 ${theme?.accent}`}
              style={{ width: `${state.fill}%` }}
            />
          </div>
          <p className="flex flex-wrap justify-between gap-1 text-muted-foreground text-xs">
            <span>
              Meta:{" "}
              {formatProgress(progress.target, progress.measure ?? "billing")}
            </span>
            <span className={theme?.text}>
              {progress.actual >= progress.target
                ? "¡Meta alcanzada!"
                : `Faltan ${formatProgress(progress.target - progress.actual, progress.measure ?? "billing")}`}
            </span>
          </p>
        </>
      ) : (
        <div className="space-y-2">
          <div
            aria-hidden="true"
            className="h-3 rounded-full bg-foreground/10"
          />
          <p className="text-muted-foreground text-xs">
            {progress.goalsAvailable
              ? "Todavía no tenés una meta asignada."
              : "Los objetivos aún no están habilitados."}
          </p>
        </div>
      )}
    </div>
  );
}

function BillingCardBody({ progress, loading, error }: BillingCardProps) {
  if (loading) {
    return (
      <output className="block space-y-3">
        <span className="sr-only">Cargando progreso de facturación</span>
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-3 w-full rounded-full" />
        <Skeleton className="h-4 w-32" />
      </output>
    );
  }
  if (error) {
    return (
      <p className="text-muted-foreground text-sm">
        No pudimos cargar tu avance. Podés consultarlo en Mi progreso.
      </p>
    );
  }
  return progress ? <BillingDetails progress={progress} /> : null;
}

export function SellerBillingProgressCard({
  progress,
  loading = false,
  error = false,
}: BillingCardProps) {
  const tone: BillingProgressTone | undefined = progress
    ? billingProgressState(progress.actual, progress.target)?.tone
    : undefined;
  const theme = tone ? colors[tone] : null;

  return (
    <Card
      className={`group-hover:-translate-y-0.5 relative gap-0 overflow-hidden rounded-2xl border-border/80 bg-gradient-to-br from-card via-card py-0 shadow-sm transition-all duration-200 group-hover:border-primary/40 group-hover:shadow-md group-focus-visible:ring-2 group-focus-visible:ring-ring group-active:scale-[0.99] ${theme?.surface ?? "to-muted/40"}`}
    >
      <div
        aria-hidden="true"
        className={`absolute inset-y-0 left-0 w-1 ${theme?.accent ?? "bg-primary/40"}`}
      />
      <CardContent className="space-y-4 p-5 pl-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <ChartNoAxesCombined aria-hidden="true" className="size-5" />
            </div>
            <div>
              <h2 className="font-heading font-semibold text-lg leading-tight">
                Cómo venís
              </h2>
              <p className="mt-1 text-muted-foreground text-xs">
                {progress?.label ?? "Facturación neta sin IVA"}
                {progress ? ` · ${monthLabel(progress.month)}` : ""}
              </p>
            </div>
          </div>
          <ArrowUpRight
            aria-hidden="true"
            className="size-5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
          />
        </div>

        <BillingCardBody error={error} loading={loading} progress={progress} />
        <p className="border-border/60 border-t pt-3 font-medium text-primary text-xs">
          Ver mi progreso comercial
          <span aria-hidden="true" className="ml-1">
            →
          </span>
        </p>
      </CardContent>
    </Card>
  );
}
