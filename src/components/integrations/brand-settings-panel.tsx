"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type {
  BrandDraft,
  BrandProvider,
} from "@/modules/integrations/brand-settings";

type Catalog = {
  suppliers: { id: string; name: string }[];
  products: {
    id: string;
    name: string;
    sku: string;
    barcode: string | null;
    supplier_id: string | null;
    units_per_box: number | null;
  }[];
  warehouses: { id: string; name: string; code: string | null }[];
  sellers: { id: string; name: string }[];
  channels: string[];
  reasons: string[];
};

const empty: BrandDraft = {
  supplierId: "",
  branch: "",
  warehouseIds: [],
  products: {},
  sellers: {},
  clusters: {},
  returnReasons: {},
  consumer: {
    code: "",
    name: "",
    cluster: "",
    address: "",
    postalCode: "",
    city: "",
    province: "",
    cuit: "",
  },
};
const isMoet = (provider: BrandProvider) => provider === "MOET";
const fieldClass = "space-y-1 text-sm";
const EAN13 = /^\d{13}$/;

export function BrandSettingsPanel({
  orgSlug,
  provider,
}: {
  orgSlug: string;
  provider: BrandProvider;
}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [draft, setDraft] = useState<BrandDraft>(empty);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const url = `/api/org/${encodeURIComponent(orgSlug)}/integraciones/configuracion/${provider.toLowerCase()}`;

  useEffect(() => {
    let active = true;
    fetch(url)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error ?? "No se pudo cargar configuración");
        }
        if (active) {
          setCatalog(data.catalog);
          setDraft(data.draft ?? structuredClone(empty));
        }
      })
      .catch((error) => {
        if (active) {
          setMessage(error.message);
        }
      });
    return () => {
      active = false;
    };
  }, [url]);

  const update = (changes: Partial<BrandDraft>) => {
    setDraft((prev) => ({ ...prev, ...changes }));
    setMessage("");
  };
  const products =
    catalog?.products.filter(
      (product) => product.supplier_id === draft.supplierId
    ) ?? [];
  const validCount = products.filter((product) => {
    const row = draft.products[product.id];
    return isMoet(provider)
      ? Boolean(row?.material && row.bottlesPerUnit && row.bottlesPerUnit > 0)
      : Boolean(
          row?.code &&
            row.ean &&
            EAN13.test(row.ean) &&
            row.unitsPerItem &&
            row.unitsPerItem > 0 &&
            row.internalTaxPerUnit !== undefined
        );
  }).length;

  const save = async () => {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "No se pudo guardar");
      }
      setDraft(data.draft);
      window.dispatchEvent(new Event("brand-settings-saved"));
      setMessage(
        "Borrador guardado. Para descargar o enviar, completá todos los campos y confirmá los códigos con la marca."
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  };

  if (!catalog) {
    return <p className="text-sm">{message || "Cargando configuración…"}</p>;
  }
  return (
    <details className="rounded-md border p-4">
      <summary className="cursor-pointer font-semibold">
        Configurar {provider} sin JSON ·{" "}
        {draft.supplierId
          ? `${validCount}/${products.length} productos con datos cargados (revisar también vendedores y otros campos)`
          : "seleccioná un proveedor"}
      </summary>
      <div className="mt-4 space-y-6">
        <p className="text-muted-foreground text-sm">
          El código de distribuidor y la fecha de inicio van en el servidor. Los
          SKU, EAN y unidades de Rhinos son solo referencias: confirmá cada
          código y conversión antes de exportar. Guardar un borrador incompleto
          no habilita descargas ni envíos.
        </p>
        <label className={fieldClass}>
          Proveedor en Rhinos
          <select
            className="h-9 w-full rounded-md border bg-background px-3"
            onChange={(e) =>
              update({ supplierId: e.target.value, products: {} })
            }
            value={draft.supplierId}
          >
            <option value="">Seleccionar proveedor</option>
            {catalog.suppliers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        {!isMoet(provider) && (
          <>
            <label className={fieldClass} htmlFor={`${provider}-branch`}>
              Sucursal SIG ETL (4 dígitos)
              <Input
                id={`${provider}-branch`}
                maxLength={4}
                onChange={(e) => update({ branch: e.target.value })}
                value={draft.branch ?? ""}
              />
            </label>
            <fieldset className="space-y-2">
              <legend className="font-medium text-sm">
                Depósitos incluidos en ventas y stock
              </legend>
              {catalog.warehouses.map((warehouse) => (
                <label className="flex gap-2 text-sm" key={warehouse.id}>
                  <input
                    checked={
                      draft.warehouseIds?.includes(warehouse.id) ?? false
                    }
                    onChange={(e) =>
                      update({
                        warehouseIds: e.target.checked
                          ? [...(draft.warehouseIds ?? []), warehouse.id]
                          : (draft.warehouseIds ?? []).filter(
                              (id) => id !== warehouse.id
                            ),
                      })
                    }
                    type="checkbox"
                  />
                  {warehouse.name} ({warehouse.code ?? "sin código"})
                </label>
              ))}
            </fieldset>
          </>
        )}
        <section className="space-y-3">
          <h3 className="font-medium">
            Productos del proveedor ({products.length})
          </h3>
          {products.map((product) => {
            const row = draft.products[product.id] ?? {};
            const set = (changes: Partial<typeof row>) =>
              update({
                products: {
                  ...draft.products,
                  [product.id]: { ...row, ...changes },
                },
              });
            return (
              <div className="space-y-2 rounded border p-3" key={product.id}>
                <p className="text-sm">
                  <strong>{product.name}</strong> · SKU Rhinos: {product.sku} ·
                  EAN Rhinos: {product.barcode || "sin EAN"} · unidades/caja:{" "}
                  {product.units_per_box ?? "sin dato"}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {isMoet(provider) ? (
                    <>
                      <label
                        className={fieldClass}
                        htmlFor={`${provider}-${product.id}-material`}
                      >
                        MATERIAL Moët confirmado
                        <Input
                          id={`${provider}-${product.id}-material`}
                          maxLength={15}
                          onChange={(e) => set({ material: e.target.value })}
                          value={row.material ?? ""}
                        />
                      </label>
                      <label
                        className={fieldClass}
                        htmlFor={`${provider}-${product.id}-bottles`}
                      >
                        Botellas por unidad vendida
                        <Input
                          id={`${provider}-${product.id}-bottles`}
                          min="0"
                          onChange={(e) =>
                            set({
                              bottlesPerUnit:
                                e.target.value === ""
                                  ? undefined
                                  : Number(e.target.value),
                            })
                          }
                          step="any"
                          type="number"
                          value={row.bottlesPerUnit ?? ""}
                        />
                      </label>
                    </>
                  ) : (
                    <>
                      <label
                        className={fieldClass}
                        htmlFor={`${provider}-${product.id}-code`}
                      >
                        Código de producto distribuidor
                        <Input
                          id={`${provider}-${product.id}-code`}
                          maxLength={15}
                          onChange={(e) => set({ code: e.target.value })}
                          placeholder={product.sku}
                          value={row.code ?? ""}
                        />
                      </label>
                      <label
                        className={fieldClass}
                        htmlFor={`${provider}-${product.id}-ean`}
                      >
                        EAN13 confirmado
                        <Input
                          id={`${provider}-${product.id}-ean`}
                          maxLength={13}
                          onChange={(e) => set({ ean: e.target.value })}
                          placeholder={product.barcode ?? ""}
                          value={row.ean ?? ""}
                        />
                      </label>
                      <label
                        className={fieldClass}
                        htmlFor={`${provider}-${product.id}-units`}
                      >
                        Unidades mínimas por unidad vendida
                        <Input
                          id={`${provider}-${product.id}-units`}
                          min="0"
                          onChange={(e) =>
                            set({
                              unitsPerItem:
                                e.target.value === ""
                                  ? undefined
                                  : Number(e.target.value),
                            })
                          }
                          step="any"
                          type="number"
                          value={row.unitsPerItem ?? ""}
                        />
                      </label>
                      <label
                        className={fieldClass}
                        htmlFor={`${provider}-${product.id}-tax`}
                      >
                        Impuesto interno por unidad mínima ($; ingresar 0 solo
                        si corresponde)
                        <Input
                          id={`${provider}-${product.id}-tax`}
                          min="0"
                          onChange={(e) =>
                            set({
                              internalTaxPerUnit:
                                e.target.value === ""
                                  ? undefined
                                  : Number(e.target.value),
                            })
                          }
                          step="any"
                          type="number"
                          value={row.internalTaxPerUnit ?? ""}
                        />
                      </label>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </section>
        <section className="space-y-3">
          <h3 className="font-medium">Vendedores</h3>
          <p className="text-muted-foreground text-sm">
            Asociá los usuarios que venden con el código que espera la marca.
            Los no asociados no se exportan; si aparecen en una venta, se
            detendrá la exportación.
          </p>
          {catalog.sellers.map((seller) => (
            <div className="grid gap-2 sm:grid-cols-2" key={seller.id}>
              <label
                className={fieldClass}
                htmlFor={`${provider}-${seller.id}-code`}
              >
                {seller.name} · código
                <Input
                  id={`${provider}-${seller.id}-code`}
                  maxLength={isMoet(provider) ? 10 : 15}
                  onChange={(e) => {
                    const sellers = { ...draft.sellers };
                    if (e.target.value) {
                      sellers[seller.id] = {
                        code: e.target.value,
                        name:
                          sellers[seller.id]?.name ??
                          seller.name.slice(0, isMoet(provider) ? 40 : 30),
                      };
                    } else {
                      delete sellers[seller.id];
                    }
                    update({ sellers });
                  }}
                  value={draft.sellers[seller.id]?.code ?? ""}
                />
              </label>
              <label
                className={fieldClass}
                htmlFor={`${provider}-${seller.id}-name`}
              >
                Nombre en archivo
                <Input
                  id={`${provider}-${seller.id}-name`}
                  maxLength={isMoet(provider) ? 40 : 30}
                  onChange={(e) =>
                    update({
                      sellers: {
                        ...draft.sellers,
                        [seller.id]: {
                          code: draft.sellers[seller.id]?.code ?? "",
                          name: e.target.value,
                        },
                      },
                    })
                  }
                  value={draft.sellers[seller.id]?.name ?? ""}
                />
              </label>
            </div>
          ))}
        </section>
        {!isMoet(provider) && (
          <>
            <section className="space-y-2">
              <h3 className="font-medium">Canales / clusters</h3>
              {catalog.channels.map((channel) => (
                <label
                  className={fieldClass}
                  htmlFor={`${provider}-channel-${channel}`}
                  key={channel}
                >
                  {channel}
                  <Input
                    id={`${provider}-channel-${channel}`}
                    maxLength={15}
                    onChange={(e) =>
                      update({
                        clusters: {
                          ...draft.clusters,
                          [channel]: e.target.value,
                        },
                      })
                    }
                    value={draft.clusters?.[channel] ?? ""}
                  />
                </label>
              ))}
            </section>
            <section className="space-y-2">
              <h3 className="font-medium">Motivos de devolución SIG ETL</h3>
              <p className="text-muted-foreground text-sm">
                Cargá cada motivo usado por tus devoluciones, incluido
                SIN_MOTIVO; no se infieren códigos.
              </p>
              {[
                "SIN_MOTIVO",
                ...new Set(
                  [
                    ...catalog.reasons,
                    ...Object.keys(draft.returnReasons ?? {}),
                  ].filter((reason) => reason !== "SIN_MOTIVO")
                ),
              ].map((reason) => (
                <div className="flex gap-2" key={reason}>
                  <span className="flex-1 text-sm">{reason}</span>
                  <Input
                    aria-label={`Código de ${reason}`}
                    className="max-w-32"
                    onChange={(e) =>
                      update({
                        returnReasons: {
                          ...draft.returnReasons,
                          [reason]: e.target.value,
                        },
                      })
                    }
                    value={draft.returnReasons?.[reason] ?? ""}
                  />
                  {!catalog.reasons.includes(reason) &&
                    reason !== "SIN_MOTIVO" && (
                      <Button
                        onClick={() => {
                          const next = { ...draft.returnReasons };
                          delete next[reason];
                          update({ returnReasons: next });
                        }}
                        type="button"
                        variant="outline"
                      >
                        Quitar
                      </Button>
                    )}
                </div>
              ))}
              <Input
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const value = e.currentTarget.value.trim();
                    if (value) {
                      update({
                        returnReasons: { ...draft.returnReasons, [value]: "" },
                      });
                    }
                    e.currentTarget.value = "";
                  }
                }}
                placeholder="Nuevo motivo (por ejemplo SIN_MOTIVO)"
              />
              <p className="text-muted-foreground text-xs">
                Escribí el motivo y presioná Enter; el código debe ser el
                acordado con la marca.
              </p>
            </section>
          </>
        )}
        <section className="space-y-2">
          <h3 className="font-medium">Consumidor final (según la marca)</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {(isMoet(provider)
              ? [
                  "code",
                  "name",
                  "address",
                  "postalCode",
                  "city",
                  "province",
                  "cuit",
                ]
              : [
                  "code",
                  "name",
                  "cluster",
                  "cuit",
                  "address",
                  "city",
                  "province",
                  "postalCode",
                ]
            ).map((key) => (
              <label
                className={fieldClass}
                htmlFor={`${provider}-consumer-${key}`}
                key={key}
              >
                {key}
                <Input
                  id={`${provider}-consumer-${key}`}
                  onChange={(e) =>
                    update({
                      consumer: { ...draft.consumer, [key]: e.target.value },
                    })
                  }
                  value={
                    draft.consumer[key as keyof BrandDraft["consumer"]] ?? ""
                  }
                />
              </label>
            ))}
          </div>
        </section>
        <Button disabled={busy} onClick={save} type="button">
          Guardar borrador
        </Button>
        {message && <output className="text-sm">{message}</output>}
      </div>
    </details>
  );
}
