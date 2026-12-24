"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveProductPresentation } from "@/modules/inventory/actions/product-presentations";
import type { Product } from "@/modules/inventory/types";
import {
  calculatedContent,
  catalogChanges,
  type Presentation,
  type ProductCatalog,
} from "@/modules/inventory/utils/product-catalog";

const selectStyle =
  "h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm";
const field = "grid min-w-0 gap-1 text-sm";
const blank = { id: "", code: "", name: "" };

function PresentationEditor({
  orgSlug,
  options,
  refresh,
}: {
  orgSlug: string;
  options: Presentation[];
  refresh: () => Promise<unknown>;
}) {
  const [draft, setDraft] = useState(blank);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    try {
      const error = await saveProductPresentation(orgSlug, draft);
      if (error) {
        setMessage(error);
        return;
      }
      await refresh();
      setDraft(blank);
      setMessage("Presentación guardada en el catálogo de la organización.");
    } catch {
      setMessage("No se pudo guardar la presentación.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <details className="rounded-md border p-3 text-sm">
      <summary className="cursor-pointer">Administrar presentaciones</summary>
      <p className="my-2 text-muted-foreground">
        Los cambios se guardan para todos los productos de esta organización.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <select
          aria-label="Presentación a editar"
          className={selectStyle}
          onChange={(e) => {
            setDraft(options.find((o) => o.id === e.target.value) ?? blank);
            setMessage("");
          }}
          value={draft.id}
        >
          <option value="">Nueva presentación</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.code} · {o.name}
            </option>
          ))}
        </select>
        <Input
          aria-label="Código de presentación"
          maxLength={20}
          onChange={(e) => setDraft({ ...draft, code: e.target.value })}
          placeholder="Código"
          value={draft.code}
        />
        <Input
          aria-label="Nombre de presentación"
          maxLength={100}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          placeholder="Nombre"
          value={draft.name}
        />
        <Button
          disabled={saving || !draft.name.trim() || !draft.code.trim()}
          onClick={save}
          type="button"
          variant="outline"
        >
          Guardar presentación
        </Button>
      </div>
      <output>{message}</output>
    </details>
  );
}

export function ProductCatalogFields({
  orgSlug,
  product,
  changes,
  onChange,
  units,
  suppliers,
  options,
  refresh,
}: {
  orgSlug: string;
  product?: Product | null;
  changes: ProductCatalog;
  onChange: (patch: ProductCatalog) => void;
  units?: number;
  suppliers: { id: string; name: string }[];
  options?: Presentation[];
  refresh: () => Promise<unknown>;
}) {
  const current = { ...product, ...catalogChanges(changes, product, units) };
  const rows = current.supplier_codes ?? [];
  const set = (patch: ProductCatalog) => onChange({ ...changes, ...patch });
  const auto = calculatedContent(current, units);
  const editRow = (index: number, patch: Partial<(typeof rows)[number]>) =>
    set({
      supplier_codes: rows.map((r, i) =>
        i === index ? { ...r, ...patch } : r
      ),
    });
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {(["is_alcoholic", "is_mobile_enabled"] as const).map((key) => (
          <label className={field} key={key}>
            {key === "is_alcoholic"
              ? "Alcohólico"
              : "Habilitado para móvil (informativo)"}
            <select
              className={selectStyle}
              onChange={(e) =>
                set({
                  [key]: e.target.value ? e.target.value === "true" : null,
                })
              }
              value={String(current[key] ?? "")}
            >
              <option value="">Sin informar</option>
              <option value="true">Sí</option>
              <option value="false">No</option>
            </select>
          </label>
        ))}
        <label className={field} htmlFor="original_created_at">
          Fecha de alta original
          <Input
            id="original_created_at"
            onChange={(e) =>
              set({ original_created_at: e.target.value || null })
            }
            type="date"
            value={current.original_created_at ?? ""}
          />
        </label>
        <label className={field} htmlFor="box_barcode">
          Código de barras del bulto
          <Input
            id="box_barcode"
            onChange={(e) => set({ box_barcode: e.target.value })}
            value={current.box_barcode ?? ""}
          />
        </label>
        {(["unit_presentation_id", "box_presentation_id"] as const).map(
          (key) => (
            <label className={field} key={key}>
              {key === "unit_presentation_id"
                ? "Presentación individual"
                : "Presentación del bulto"}
              <select
                className={selectStyle}
                disabled={!options}
                onChange={(e) => set({ [key]: e.target.value || null })}
                value={current[key] ?? ""}
              >
                <option value="">
                  {options ? "Sin informar" : "Catálogo no disponible"}
                </option>
                {options?.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.code})
                  </option>
                ))}
              </select>
            </label>
          )
        )}
      </div>
      {options && (
        <PresentationEditor
          options={options}
          orgSlug={orgSlug}
          refresh={refresh}
        />
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={field}>
          Unidad de contenido
          <select
            className={selectStyle}
            onChange={(e) =>
              set({
                content_unit: (e.target.value ||
                  null) as ProductCatalog["content_unit"],
              })
            }
            value={current.content_unit ?? ""}
          >
            <option value="">Sin informar</option>
            <option value="LT">Litros</option>
            <option value="KG">Kilogramos</option>
            <option value="UN">Unidades</option>
          </select>
        </label>
        {(
          ["weight_per_box", "content_per_box", "content_per_unit"] as const
        ).map((key) => (
          <label className={field} htmlFor={key} key={key}>
            {
              {
                weight_per_box: "Peso por bulto (kg)",
                content_per_box: "Contenido por bulto",
                content_per_unit: "Contenido individual",
              }[key]
            }
            <Input
              id={key}
              min={0}
              onChange={(e) =>
                set({ [key]: e.target.value ? e.target.valueAsNumber : null })
              }
              step="any"
              type="number"
              value={current[key] ?? ""}
            />
          </label>
        ))}
      </div>
      {auto && (
        <Button
          className="justify-self-start"
          onClick={() => set({ content_per_unit: auto })}
          size="sm"
          type="button"
          variant="outline"
        >
          Usar contenido calculado: {auto} {current.content_unit}
        </Button>
      )}
      <div className="grid gap-2">
        <p className="font-medium text-sm">Códigos por proveedor</p>
        {rows.map((row, index) => (
          <div
            className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
            key={row.supplier_id}
          >
            <select
              aria-label="Proveedor del código"
              className={selectStyle}
              onChange={(e) => editRow(index, { supplier_id: e.target.value })}
              required
              value={row.supplier_id}
            >
              <option value="">Seleccionar proveedor</option>
              {row.supplier_id &&
                !suppliers.some((s) => s.id === row.supplier_id) && (
                  <option value={row.supplier_id}>Proveedor actual</option>
                )}
              {suppliers.map((s) => (
                <option
                  disabled={rows.some(
                    (r) => r.supplier_id === s.id && r !== row
                  )}
                  key={s.id}
                  value={s.id}
                >
                  {s.name}
                </option>
              ))}
            </select>
            <Input
              aria-label="Código del proveedor"
              maxLength={120}
              onChange={(e) =>
                editRow(index, { supplier_product_code: e.target.value })
              }
              placeholder="Código del artículo"
              required
              value={row.supplier_product_code}
            />
            <Button
              onClick={() =>
                set({ supplier_codes: rows.filter((r) => r !== row) })
              }
              type="button"
              variant="outline"
            >
              Quitar
            </Button>
          </div>
        ))}
        <Button
          className="justify-self-start"
          disabled={
            rows.some((r) => !r.supplier_id) ||
            suppliers.every((s) => rows.some((r) => r.supplier_id === s.id))
          }
          onClick={() =>
            set({
              supplier_codes: [
                ...rows,
                { supplier_id: "", supplier_product_code: "" },
              ],
            })
          }
          type="button"
          variant="outline"
        >
          Agregar código de proveedor
        </Button>
      </div>
    </>
  );
}
