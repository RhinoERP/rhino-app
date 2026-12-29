"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { formatAmountInput, parseAmountInput } from "@/lib/amounts";
import type { GoalCatalog, GoalUnit } from "@/modules/product-goals/goals";
import {
  getGoalCatalogAction,
  saveProductGoalAction,
} from "@/modules/product-goals/goals.actions";

type Draft = {
  id?: string;
  supplierId: string;
  categoryId: string;
  productId: string;
  unit: GoalUnit;
  quantity: string;
  startsOn: string;
  endsOn: string;
  alertOnSale: boolean;
  alertOnPurchase: boolean;
};

const emptyDraft: Draft = {
  supplierId: "",
  categoryId: "",
  productId: "",
  unit: "UN",
  quantity: "",
  startsOn: "",
  endsOn: "",
  alertOnSale: false,
  alertOnPurchase: false,
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: administra el formulario y el listado de metas en una sola pestaña
export function ProductGoalsEditor({ orgSlug }: { orgSlug: string }) {
  const [catalog, setCatalog] = useState<GoalCatalog | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    let active = true;
    getGoalCatalogAction(orgSlug)
      .then((data) => {
        if (active) {
          setCatalog(data);
        }
      })
      .catch((error) => {
        if (active) {
          setMessage(
            error instanceof Error
              ? error.message
              : "No se pudieron cargar las metas."
          );
        }
      });
    return () => {
      active = false;
    };
  }, [orgSlug]);

  const productOptions = useMemo(
    () =>
      (catalog?.products ?? [])
        .filter(
          (product) =>
            product.supplierId === draft.supplierId &&
            product.categoryId === draft.categoryId
        )
        .map((product) => ({ value: product.id, label: product.name })),
    [catalog?.products, draft.supplierId, draft.categoryId]
  );
  const selectedProduct = catalog?.products.find(
    (product) => product.id === draft.productId
  );
  let units: GoalUnit[] = [];
  if (selectedProduct?.unit === "CAJA") {
    units = ["CAJA", "UN"];
  } else if (selectedProduct) {
    units = [selectedProduct.unit];
  }
  const decimals = draft.unit === "UN" || draft.unit === "CAJA" ? 0 : 2;
  const quantity = parseAmountInput(draft.quantity, { maxDecimals: decimals });
  const valid =
    Boolean(selectedProduct) &&
    quantity > 0 &&
    Boolean(draft.startsOn && draft.endsOn) &&
    draft.startsOn <= draft.endsOn &&
    (draft.alertOnSale || draft.alertOnPurchase);

  const save = () => {
    if (!valid) {
      return;
    }
    setMessage("");
    startTransition(async () => {
      const result = await saveProductGoalAction(orgSlug, {
        id: draft.id,
        productId: draft.productId,
        supplierId: draft.supplierId,
        categoryId: draft.categoryId,
        quantity,
        unit: draft.unit,
        startsOn: draft.startsOn,
        endsOn: draft.endsOn,
        alertOnSale: draft.alertOnSale,
        alertOnPurchase: draft.alertOnPurchase,
      });
      if (!result.ok) {
        setMessage(result.error);
        return;
      }
      setDraft(emptyDraft);
      try {
        setCatalog(await getGoalCatalogAction(orgSlug));
        setMessage("Meta guardada.");
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : "No se pudieron actualizar las metas."
        );
      }
    });
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>
            {draft.id ? "Editar meta" : "Nueva meta por producto"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm" htmlFor="goal-supplier">
              <span>Proveedor</span>
              <Combobox
                className="w-full"
                id="goal-supplier"
                onChange={(supplierId) =>
                  setDraft((current) => ({
                    ...current,
                    supplierId,
                    productId: "",
                    unit: "UN",
                  }))
                }
                options={(catalog?.suppliers ?? []).map((item) => ({
                  value: item.id,
                  label: item.name,
                }))}
                placeholder="Seleccionar proveedor"
                searchPlaceholder="Buscar proveedor..."
                value={draft.supplierId}
              />
            </label>
            <label className="space-y-1 text-sm" htmlFor="goal-category">
              <span>Categoría</span>
              <Combobox
                className="w-full"
                id="goal-category"
                onChange={(categoryId) =>
                  setDraft((current) => ({
                    ...current,
                    categoryId,
                    productId: "",
                    unit: "UN",
                  }))
                }
                options={(catalog?.categories ?? []).map((item) => ({
                  value: item.id,
                  label: item.name,
                }))}
                placeholder="Seleccionar categoría"
                searchPlaceholder="Buscar categoría..."
                value={draft.categoryId}
              />
            </label>
          </div>
          <label className="block space-y-1 text-sm" htmlFor="goal-product">
            <span>Producto</span>
            <Combobox
              className="w-full"
              id="goal-product"
              onChange={(productId) => {
                const product = catalog?.products.find(
                  (item) => item.id === productId
                );
                setDraft((current) => ({
                  ...current,
                  productId,
                  unit: product?.unit ?? "UN",
                  quantity: "",
                }));
              }}
              options={productOptions}
              placeholder="Seleccionar producto"
              searchPlaceholder="Buscar producto..."
              value={draft.productId}
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm" htmlFor="goal-quantity">
              <span>Meta</span>
              <input
                className="w-full rounded-md border bg-background p-2"
                id="goal-quantity"
                inputMode={decimals ? "decimal" : "numeric"}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    quantity: formatAmountInput(event.target.value, {
                      maxDecimals: decimals,
                    }),
                  }))
                }
                placeholder="Cantidad"
                type="text"
                value={draft.quantity}
              />
            </label>
            <label className="space-y-1 text-sm" htmlFor="goal-unit">
              <span>Unidad de medida</span>
              <select
                className="w-full rounded-md border bg-background p-2"
                disabled={!selectedProduct}
                id="goal-unit"
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    unit: event.target.value as GoalUnit,
                    quantity: "",
                  }))
                }
                value={draft.unit}
              >
                {!selectedProduct && (
                  <option value="UN">Seleccionar producto</option>
                )}
                {units.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm" htmlFor="goal-start">
              <span>Desde</span>
              <input
                className="w-full rounded-md border bg-background p-2"
                id="goal-start"
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    startsOn: event.target.value,
                  }))
                }
                type="date"
                value={draft.startsOn}
              />
            </label>
            <label className="space-y-1 text-sm" htmlFor="goal-end">
              <span>Hasta</span>
              <input
                className="w-full rounded-md border bg-background p-2"
                id="goal-end"
                min={draft.startsOn}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    endsOn: event.target.value,
                  }))
                }
                type="date"
                value={draft.endsOn}
              />
            </label>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm">Mostrar alerta en</legend>
            <label className="flex items-center gap-2 text-sm">
              <input
                checked={draft.alertOnSale}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    alertOnSale: event.target.checked,
                  }))
                }
                type="checkbox"
              />
              Venta (creación)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                checked={draft.alertOnPurchase}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    alertOnPurchase: event.target.checked,
                  }))
                }
                type="checkbox"
              />
              Compra (creación)
            </label>
          </fieldset>
          <div className="flex gap-2">
            <Button disabled={!valid || pending} onClick={save} type="button">
              {pending ? "Guardando..." : "Guardar meta"}
            </Button>
            {draft.id && (
              <Button
                onClick={() => setDraft(emptyDraft)}
                type="button"
                variant="outline"
              >
                Cancelar edición
              </Button>
            )}
          </div>
          {message && (
            <p aria-live="polite" className="text-sm">
              {message}
            </p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Metas registradas</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {!(catalog || message) && (
            <p className="text-sm">Cargando metas...</p>
          )}
          {catalog?.goals.length === 0 && (
            <p className="text-sm">No hay metas registradas.</p>
          )}
          {catalog?.goals.map((goal) => (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
              key={goal.id}
            >
              <div className="text-sm">
                <strong>{goal.productName}</strong>
                <p>
                  {goal.quantity} {goal.unit} · {goal.startsOn} al {goal.endsOn}
                </p>
                <p className="text-muted-foreground">
                  {
                    catalog.suppliers.find(
                      (item) => item.id === goal.supplierId
                    )?.name
                  }{" "}
                  ·{" "}
                  {
                    catalog.categories.find(
                      (item) => item.id === goal.categoryId
                    )?.name
                  }{" "}
                  ·{" "}
                  {[
                    goal.alertOnSale && "Venta",
                    goal.alertOnPurchase && "Compra",
                  ]
                    .filter(Boolean)
                    .join(" y ")}
                </p>
              </div>
              <Button
                onClick={() =>
                  setDraft({
                    id: goal.id,
                    supplierId: goal.supplierId,
                    categoryId: goal.categoryId,
                    productId: goal.productId,
                    unit: goal.unit,
                    quantity: formatAmountInput(
                      String(goal.quantity).replace(".", ","),
                      {
                        maxDecimals:
                          goal.unit === "UN" || goal.unit === "CAJA" ? 0 : 2,
                      }
                    ),
                    startsOn: goal.startsOn,
                    endsOn: goal.endsOn,
                    alertOnSale: goal.alertOnSale,
                    alertOnPurchase: goal.alertOnPurchase,
                  })
                }
                type="button"
                variant="outline"
              >
                Editar
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
