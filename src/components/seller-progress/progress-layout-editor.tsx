"use client";

import {
  EyeIcon,
  EyeSlashIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  KPI_LABELS,
  type KpiField,
  PRODUCT_GOAL_MEASURES,
  type ProductGoalMeasure,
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
const MEASURE_LABELS: Record<ProductGoalMeasure, string> = {
  units: "Unidades",
  kilos: "Kilos / litros",
  billing: "Facturación",
};

type Option = { id: string; name: string };
function paginateOptions(
  options: Option[],
  selected: string[],
  search: string,
  page: number
) {
  const term = search.trim().toLocaleLowerCase("es");
  const filtered = options.filter(
    ({ id, name }) =>
      !selected.includes(id) && name.toLocaleLowerCase("es").includes(term)
  );
  const totalPages = Math.ceil(filtered.length / BRAND_PAGE_SIZE);
  const currentPage = Math.min(Math.max(0, page), Math.max(0, totalPages - 1));
  return {
    options: filtered.slice(
      currentPage * BRAND_PAGE_SIZE,
      (currentPage + 1) * BRAND_PAGE_SIZE
    ),
    currentPage,
    totalPages,
    total: filtered.length,
  };
}

export function paginateBrandOptions(
  options: string[],
  selected: string[],
  search: string,
  page: number
) {
  const result = paginateOptions(
    options.map((name) => ({ id: name, name })),
    selected,
    search,
    page
  );
  return {
    brands: result.options.map((option) => option.name),
    currentPage: result.currentPage,
    totalPages: result.totalPages,
    total: result.total,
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
  onToggle,
}: {
  title: string;
  description: string;
  value: string;
  hidden: boolean;
  onToggle: () => void;
}) {
  const status = hidden ? "Oculto para vendedores" : "Visible para vendedores";
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col justify-between gap-3 rounded-xl border p-4 transition-colors",
        hidden
          ? "border-dashed bg-muted/40 text-muted-foreground"
          : "border-primary/40 bg-card"
      )}
      data-progress-preview={title}
    >
      <div className={cn(hidden && "opacity-60")}>
        <span className="font-medium text-sm">{title}</span>
        <p className="mt-1 text-muted-foreground text-xs">{description}</p>
        <p className="mt-3 font-semibold text-lg">{value}</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 sm:shrink-0">
        <span className="text-muted-foreground text-xs">{status}</span>
        <Button
          aria-label={`${hidden ? "Mostrar" : "Ocultar"} ${title}`}
          aria-pressed={!hidden}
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

function SelectedEntities({
  kind,
  selected,
  options,
  measures,
  onRemove,
  onMeasure,
}: {
  kind: "marca" | "proveedor";
  selected: string[];
  options: Option[];
  measures: Record<string, ProductGoalMeasure>;
  onRemove: (id: string) => void;
  onMeasure: (id: string, measure: ProductGoalMeasure) => void;
}) {
  const isBrand = kind === "marca";
  const capitalized = isBrand ? "Marcas" : "Proveedores";
  if (selected.length === 0) {
    return (
      <p className="rounded-md border border-dashed p-3 text-muted-foreground text-sm">
        Todavía no hay {isBrand ? "marcas" : "proveedores"}{" "}
        {isBrand ? "seleccionadas" : "seleccionados"}.
      </p>
    );
  }
  return (
    <fieldset
      aria-label={`${capitalized} ${isBrand ? "seleccionadas" : "seleccionados"}`}
      className="grid gap-3 md:grid-cols-2"
    >
      {selected.map((id) => {
        const name = options.find((item) => item.id === id)?.name ?? id;
        return (
          <div
            className="min-w-0 space-y-3 rounded-lg border bg-background p-3"
            key={id}
          >
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 break-words font-medium text-sm">
                {name}
              </span>
              <Button
                aria-label={`Quitar ${kind} ${name}`}
                className="shrink-0"
                onClick={() => onRemove(id)}
                size="sm"
                type="button"
                variant="secondary"
              >
                <XIcon />
              </Button>
            </div>
            <div className="space-y-1.5">
              <label
                className="block text-muted-foreground text-xs"
                htmlFor={`${kind}-measure-${id}`}
              >
                Medir ventas por
              </label>
              <select
                aria-label={`Medida de ${kind} ${name}`}
                className="w-full rounded-md border bg-background p-2 text-sm"
                id={`${kind}-measure-${id}`}
                onChange={(event) =>
                  onMeasure(id, event.target.value as ProductGoalMeasure)
                }
                value={measures[id] ?? "units"}
              >
                {PRODUCT_GOAL_MEASURES.map((measure) => (
                  <option key={measure} value={measure}>
                    {MEASURE_LABELS[measure]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}

function pickerEmptyMessage(
  isBrand: boolean,
  hasOptions: boolean,
  searching: boolean
) {
  if (!hasOptions) {
    return isBrand
      ? "No hay marcas cargadas en productos."
      : "No hay proveedores cargados.";
  }
  if (searching) {
    return `No hay ${isBrand ? "marcas" : "proveedores"} que coincidan con la búsqueda.`;
  }
  return isBrand
    ? "Todas las marcas disponibles están seleccionadas."
    : "Todos los proveedores disponibles están seleccionados.";
}

function pickerVisibility(
  selectedCount: number,
  hidden: boolean,
  plural: string
) {
  if (selectedCount === 0) {
    return `Elegí ${plural} para activar`;
  }
  return hidden ? "Oculto para vendedores" : "Visible para vendedores";
}

function EntityPicker({
  kind,
  selected,
  options,
  measures,
  hidden,
  onToggle,
  onAdd,
  onRemove,
  onMeasure,
}: {
  kind: "marca" | "proveedor";
  selected: string[];
  options: Option[];
  measures: Record<string, ProductGoalMeasure>;
  hidden: boolean;
  onToggle: () => void;
  onAdd: (id: string) => void;
  onRemove: (id: string) => void;
  onMeasure: (id: string, measure: ProductGoalMeasure) => void;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const isBrand = kind === "marca";
  const plural = isBrand ? "marcas" : "proveedores";
  const capitalized = isBrand ? "Marcas" : "Proveedores";
  const available = paginateOptions(options, selected, search, page);
  const missing = selected.filter(
    (id) => !options.some((item) => item.id === id)
  );
  const emptyMessage = pickerEmptyMessage(
    isBrand,
    options.length > 0,
    Boolean(search)
  );
  const visibility = pickerVisibility(selected.length, hidden, plural);
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
        <div className="space-y-1">
          <CardTitle className="text-base">
            {capitalized} a mostrar ({selected.length})
          </CardTitle>
          <p className="text-muted-foreground text-xs">{visibility}</p>
        </div>
        <Button
          aria-label={`${hidden ? "Mostrar" : "Ocultar"} Venta x ${kind}`}
          aria-pressed={!(hidden || selected.length === 0)}
          disabled={selected.length === 0}
          onClick={onToggle}
          size="sm"
          type="button"
          variant={hidden ? "outline" : "secondary"}
        >
          {hidden ? <EyeIcon /> : <EyeSlashIcon />}
          {hidden ? "Mostrar" : "Ocultar"}
        </Button>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-muted-foreground text-sm">
          Elegí {isBrand ? "las marcas" : "los proveedores"} y la medida de
          ventas de cada tarjeta.
        </p>
        <SelectedEntities
          kind={kind}
          measures={measures}
          onMeasure={onMeasure}
          onRemove={onRemove}
          options={options}
          selected={selected}
        />
        {missing.length > 0 && (
          <p className="text-amber-700 text-sm dark:text-amber-400">
            Hay {plural} que ya no están disponibles.{" "}
            {isBrand ? "Quitalas" : "Quitalos"} antes de guardar el diseño.
          </p>
        )}
        <div className="space-y-2">
          <label className="block text-sm" htmlFor={`progress-${kind}-search`}>
            Buscar {kind}
          </label>
          <div className="relative">
            <MagnifyingGlassIcon
              aria-hidden="true"
              className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3 size-4 text-muted-foreground"
            />
            <input
              className="w-full rounded-md border bg-background py-2 pr-3 pl-10"
              id={`progress-${kind}-search`}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(0);
              }}
              placeholder={`Escribí el nombre de un${isBrand ? "a" : ""} ${kind}`}
              type="search"
              value={search}
            />
          </div>
        </div>
        {available.total > 0 ? (
          <div className="overflow-hidden rounded-md border">
            <Table
              aria-label={`${capitalized} disponibles`}
              className="table-fixed"
            >
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead scope="col">
                    {isBrand ? "Marca" : "Proveedor"}
                  </TableHead>
                  <TableHead className="w-28 text-right" scope="col">
                    Acción
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {available.options.map(({ id, name }) => (
                  <TableRow key={id}>
                    <TableCell className="break-words font-medium">
                      {name}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        aria-label={`Agregar ${kind} ${name}`}
                        onClick={() => onAdd(id)}
                        size="sm"
                        type="button"
                        variant="ghost"
                      >
                        <PlusIcon />
                        Agregar
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">{emptyMessage}</p>
        )}
        {available.totalPages > 1 && (
          <nav
            aria-label={`Páginas de ${plural}`}
            className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
          >
            <span aria-live="polite" className="text-muted-foreground text-sm">
              Página {available.currentPage + 1} de {available.totalPages} ·{" "}
              {available.total} {plural} disponibles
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
  suppliers = [],
  supplierOptions = [],
  brandMeasures = {},
  supplierMeasures = {},
  suppliersHidden = false,
  preview,
  changed,
  saving,
  onToggle,
  onAddBrand,
  onRemoveBrand,
  onAddSupplier,
  onRemoveSupplier,
  onBrandMeasure,
  onSupplierMeasure,
  onToggleSuppliers,
  onCancel,
  onSave,
}: {
  hidden: ProgressWidget[];
  brands: string[];
  brandOptions: string[];
  suppliers?: string[];
  supplierOptions?: Option[];
  brandMeasures?: Record<string, ProductGoalMeasure>;
  supplierMeasures?: Record<string, ProductGoalMeasure>;
  suppliersHidden?: boolean;
  preview?: SellerProgressRow;
  changed: boolean;
  saving: boolean;
  onToggle: (key: ProgressWidget) => void;
  onAddBrand: (brand: string) => void;
  onRemoveBrand: (brand: string) => void;
  onAddSupplier: (id: string) => void;
  onRemoveSupplier: (id: string) => void;
  onBrandMeasure: (brand: string, measure: ProductGoalMeasure) => void;
  onSupplierMeasure: (id: string, measure: ProductGoalMeasure) => void;
  onToggleSuppliers: () => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const visibleCount =
    GROUPS.flatMap((group) => group.fields).filter(
      (key) => !hidden.includes(key)
    ).length +
    Number(!hidden.includes("brandSales") && brands.length > 0) +
    Number(!suppliersHidden && suppliers.length > 0);
  const missingBrands = brands.filter((brand) => !brandOptions.includes(brand));
  const missingSuppliers = suppliers.filter(
    (id) => !supplierOptions.some((supplier) => supplier.id === id)
  );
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
            {visibleCount} de 11 indicadores visibles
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
        <EntityPicker
          hidden={hidden.includes("brandSales")}
          kind="marca"
          measures={brandMeasures}
          onAdd={onAddBrand}
          onMeasure={onBrandMeasure}
          onRemove={onRemoveBrand}
          onToggle={() => onToggle("brandSales")}
          options={brandOptions.map((name) => ({ id: name, name }))}
          selected={brands}
        />
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold text-lg">Venta x proveedor</h2>
        <EntityPicker
          hidden={suppliersHidden}
          kind="proveedor"
          measures={supplierMeasures}
          onAdd={onAddSupplier}
          onMeasure={onSupplierMeasure}
          onRemove={onRemoveSupplier}
          onToggle={onToggleSuppliers}
          options={supplierOptions}
          selected={suppliers}
        />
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
                disabled={
                  saving ||
                  !changed ||
                  missingBrands.length > 0 ||
                  missingSuppliers.length > 0
                }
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
