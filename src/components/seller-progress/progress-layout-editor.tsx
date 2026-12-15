"use client";

import {
  EyeIcon,
  EyeSlashIcon,
  MagnifyingGlassIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  KPI_LABELS,
  type KpiField,
  type ProgressWidget,
} from "@/modules/seller-progress/progress";
import type { SellerProgressRow } from "@/modules/seller-progress/progress.service";

const GROUPS: { title: string; fields: KpiField[] }[] = [
  {
    title: "Ventas",
    fields: ["billing", "units", "kilos", "boxes", "products"],
  },
  {
    title: "Clientes y visitas",
    fields: [
      "buyingCustomers",
      "newCustomers",
      "sellingSites",
      "visitedCustomers",
    ],
  },
];

const DESCRIPTIONS: Record<KpiField, string> = {
  billing: "Facturas emitidas sin IVA, en pesos.",
  units: "Unidades individuales de ventas confirmadas.",
  kilos: "KG y LT vendidos en el mes.",
  boxes: "Cajas completas según unidades por caja.",
  products: "Productos distintos vendidos.",
  buyingCustomers: "Clientes distintos con al menos una compra.",
  newCustomers: "Clientes que compraron por primera vez en la organización.",
  sellingSites: "Puntos visitados que concretaron una venta.",
  visitedCustomers: "Clientes distintos con visita registrada.",
};

const money = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 2,
});
const number = new Intl.NumberFormat("es-AR", {
  maximumFractionDigits: 2,
});
const BRAND_PAGE_SIZE = 6;

export function paginateBrandOptions(
  options: string[],
  selected: string[],
  search: string,
  page: number
) {
  const term = search.trim().toLocaleLowerCase("es");
  const filtered = options.filter(
    (brand) =>
      !selected.includes(brand) && brand.toLocaleLowerCase("es").includes(term)
  );
  const totalPages = Math.ceil(filtered.length / BRAND_PAGE_SIZE);
  const currentPage = Math.min(Math.max(0, page), Math.max(0, totalPages - 1));
  return {
    brands: filtered.slice(
      currentPage * BRAND_PAGE_SIZE,
      (currentPage + 1) * BRAND_PAGE_SIZE
    ),
    currentPage,
    totalPages,
    total: filtered.length,
  };
}

export function hasProgressLayoutChanges(
  savedHidden: ProgressWidget[],
  savedBrands: string[],
  draftHidden: ProgressWidget[],
  draftBrands: string[]
): boolean {
  const same = <T extends string>(left: T[], right: T[]) =>
    left.length === right.length &&
    left.every((value) => right.includes(value));
  return !(same(savedHidden, draftHidden) && same(savedBrands, draftBrands));
}

function previewValue(preview: SellerProgressRow | undefined, key: KpiField) {
  if (!preview) {
    return "—";
  }
  return key === "billing"
    ? money.format(preview.actual[key])
    : number.format(preview.actual[key]);
}

function PreviewCard({
  title,
  description,
  value,
  hidden,
  inactive = false,
  onToggle,
}: {
  title: string;
  description: string;
  value: string;
  hidden: boolean;
  inactive?: boolean;
  onToggle: () => void;
}) {
  let status = "Visible para vendedores";
  if (hidden) {
    status = "Oculto para vendedores";
  }
  if (inactive) {
    status = "Elegí marcas para activar";
  }
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col justify-between gap-3 rounded-xl border p-4 transition-colors",
        hidden || inactive
          ? "border-dashed bg-muted/40 text-muted-foreground"
          : "border-primary/40 bg-card"
      )}
      data-progress-preview={title}
    >
      <div className={cn((hidden || inactive) && "opacity-60")}>
        <span className="font-medium text-sm">{title}</span>
        <p className="mt-1 text-muted-foreground text-xs">{description}</p>
        <p className="mt-3 font-semibold text-lg">{value}</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-muted-foreground text-xs">{status}</span>
        <Button
          aria-label={`${hidden ? "Mostrar" : "Ocultar"} ${title}`}
          aria-pressed={!(hidden || inactive)}
          disabled={inactive}
          onClick={onToggle}
          size="sm"
          type="button"
          variant={hidden ? "outline" : "secondary"}
        >
          {hidden ? <EyeIcon /> : <EyeSlashIcon />}
          {hidden ? "Mostrar" : "Ocultar"}
        </Button>
      </div>
    </div>
  );
}

function BrandPicker({
  brands,
  brandOptions,
  onAddBrand,
  onRemoveBrand,
}: {
  brands: string[];
  brandOptions: string[];
  onAddBrand: (brand: string) => void;
  onRemoveBrand: (brand: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const available = paginateBrandOptions(brandOptions, brands, search, page);
  const missingBrands = brands.filter((brand) => !brandOptions.includes(brand));
  let emptyMessage = "Todas las marcas disponibles están seleccionadas.";
  if (!brandOptions.length) {
    emptyMessage = "No hay marcas cargadas en productos.";
  } else if (search) {
    emptyMessage = "No hay marcas que coincidan con la búsqueda.";
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          Marcas a mostrar ({brands.length})
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-muted-foreground text-sm">
          Elegí las marcas para crear una tarjeta y una meta por marca.
        </p>
        {brands.length > 0 ? (
          <fieldset
            aria-label="Marcas seleccionadas"
            className="flex flex-wrap gap-2"
          >
            {brands.map((brand) => (
              <Button
                aria-label={`Quitar marca ${brand}`}
                key={brand}
                onClick={() => onRemoveBrand(brand)}
                size="sm"
                type="button"
                variant="secondary"
              >
                {brand}
                <XIcon />
              </Button>
            ))}
          </fieldset>
        ) : (
          <p className="rounded-md border border-dashed p-3 text-muted-foreground text-sm">
            Todavía no hay marcas seleccionadas.
          </p>
        )}
        {missingBrands.length > 0 && (
          <p className="text-amber-700 text-sm dark:text-amber-400">
            Hay marcas que ya no están en productos. Quitalas antes de guardar
            el diseño.
          </p>
        )}
        <label className="block text-sm" htmlFor="progress-brand-search">
          Buscar marca
        </label>
        <div className="relative">
          <MagnifyingGlassIcon
            aria-hidden="true"
            className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3 size-4 text-muted-foreground"
          />
          <input
            className="w-full rounded-md border bg-background py-2 pr-3 pl-10"
            id="progress-brand-search"
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(0);
            }}
            placeholder="Escribí el nombre de una marca"
            type="search"
            value={search}
          />
        </div>
        {available.total > 0 ? (
          <fieldset aria-label="Marcas disponibles" className="grid gap-1">
            {available.brands.map((brand) => (
              <Button
                className="justify-start"
                key={brand}
                onClick={() => onAddBrand(brand)}
                size="sm"
                type="button"
                variant="ghost"
              >
                + Agregar {brand}
              </Button>
            ))}
          </fieldset>
        ) : (
          <p className="text-muted-foreground text-sm">{emptyMessage}</p>
        )}
        {available.totalPages > 1 && (
          <nav
            aria-label="Páginas de marcas"
            className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
          >
            <span aria-live="polite" className="text-muted-foreground text-sm">
              Página {available.currentPage + 1} de {available.totalPages} ·{" "}
              {available.total} marcas disponibles
            </span>
            <div className="flex gap-2">
              <Button
                disabled={available.currentPage === 0}
                onClick={() => setPage(available.currentPage - 1)}
                size="sm"
                type="button"
                variant="outline"
              >
                Anterior
              </Button>
              <Button
                disabled={available.currentPage === available.totalPages - 1}
                onClick={() => setPage(available.currentPage + 1)}
                size="sm"
                type="button"
                variant="outline"
              >
                Siguiente
              </Button>
            </div>
          </nav>
        )}
      </CardContent>
    </Card>
  );
}

export function ProgressLayoutEditor({
  hidden,
  brands,
  brandOptions,
  preview,
  changed,
  saving,
  onToggle,
  onAddBrand,
  onRemoveBrand,
  onCancel,
  onSave,
}: {
  hidden: ProgressWidget[];
  brands: string[];
  brandOptions: string[];
  preview?: SellerProgressRow;
  changed: boolean;
  saving: boolean;
  onToggle: (key: ProgressWidget) => void;
  onAddBrand: (brand: string) => void;
  onRemoveBrand: (brand: string) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const visibleCount =
    GROUPS.flatMap((group) => group.fields).filter(
      (key) => !hidden.includes(key)
    ).length + Number(!hidden.includes("brandSales") && brands.length > 0);
  const missingBrands = brands.filter((brand) => !brandOptions.includes(brand));
  let footerMessage = "No hay cambios para guardar.";
  if (changed) {
    footerMessage = "Los cambios todavía no son visibles para los vendedores.";
  }
  if (confirmCancel) {
    footerMessage = "¿Descartar los cambios sin guardar?";
  }

  return (
    <section aria-label="Editar indicadores del progreso" className="space-y-5">
      <Card className="border-primary/30 bg-primary/5">
        <CardHeader>
          <CardTitle>Diseñá el progreso de los vendedores</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>
            Mostrá u ocultá las tarjetas de abajo. Este diseño se comparte con
            todos los vendedores y aplica a ambos meses.
          </p>
          <p className="text-muted-foreground">
            Los objetivos se editan por vendedor al salir de este modo. Ocultar
            una tarjeta no borra sus objetivos ni cambia los cálculos.
          </p>
          <p className="text-muted-foreground">
            {preview
              ? `Valores de ejemplo: ${preview.sellerName}.`
              : "Los valores aparecerán cuando haya vendedores activos."}
          </p>
          <p aria-live="polite" className="font-medium">
            {visibleCount} de 10 indicadores visibles
            {changed ? " · Cambios sin guardar" : " · Sin cambios"}
          </p>
        </CardContent>
      </Card>

      {GROUPS.map((group) => (
        <section className="space-y-3" key={group.title}>
          <h2 className="font-semibold text-lg">{group.title}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {group.fields.map((key) => (
              <PreviewCard
                description={DESCRIPTIONS[key]}
                hidden={hidden.includes(key)}
                key={key}
                onToggle={() => onToggle(key)}
                title={KPI_LABELS[key]}
                value={previewValue(preview, key)}
              />
            ))}
          </div>
        </section>
      ))}

      <section className="space-y-3">
        <h2 className="font-semibold text-lg">Venta x marca</h2>
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <PreviewCard
            description={
              brands.length
                ? `${brands.length} ${brands.length === 1 ? "marca seleccionada" : "marcas seleccionadas"}, cada una con su propia meta.`
                : "Elegí al menos una marca para mostrar sus tarjetas."
            }
            hidden={hidden.includes("brandSales")}
            inactive={brands.length === 0}
            onToggle={() => onToggle("brandSales")}
            title="Venta x marca"
            value={
              brands.length
                ? `${brands.length} ${brands.length === 1 ? "marca" : "marcas"}`
                : "Sin marcas"
            }
          />
          <BrandPicker
            brandOptions={brandOptions}
            brands={brands}
            onAddBrand={onAddBrand}
            onRemoveBrand={onRemoveBrand}
          />
        </div>
      </section>

      <div className="sticky bottom-2 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background/95 p-3 shadow-lg backdrop-blur">
        <p aria-live="polite" className="text-muted-foreground text-sm">
          {footerMessage}
        </p>
        <div className="flex gap-2">
          {confirmCancel ? (
            <>
              <Button
                onClick={() => setConfirmCancel(false)}
                type="button"
                variant="outline"
              >
                Seguir editando
              </Button>
              <Button onClick={onCancel} type="button" variant="destructive">
                Descartar cambios
              </Button>
            </>
          ) : (
            <>
              <Button
                disabled={saving}
                onClick={() => (changed ? setConfirmCancel(true) : onCancel())}
                type="button"
                variant="outline"
              >
                Cancelar
              </Button>
              <Button
                disabled={saving || !changed || missingBrands.length > 0}
                onClick={onSave}
                type="button"
              >
                {saving ? "Guardando…" : "Guardar diseño"}
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
