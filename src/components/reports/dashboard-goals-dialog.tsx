"use client";

import { PlusIcon, XIcon } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import type { KpiGoal, KpiGoalKind } from "@/modules/reports/dashboard";
import { saveKpiGoalsAction } from "@/modules/reports/dashboard.actions";
import type { DashboardData } from "@/modules/reports/dashboard.service";

/* Objetivos del tablero por vendedor (zona): unidades, puntos de venta,
 * unidades por categoría y proveedores clave con sus marcas. */

type KeySupplier = { name: string; brands: string[] };

const keyOf = (seller: string, kind: KpiGoalKind, supplier = "", ref = "") =>
  `${seller}|${kind}|${supplier}|${ref}`;

function initialValues(goals: KpiGoal[]): Map<string, number> {
  return new Map(
    goals
      .filter((g) => g.sellerId)
      .map((g) => [
        keyOf(g.sellerId ?? "", g.kind, g.supplier, g.ref),
        g.target,
      ])
  );
}

function initialSuppliers(goals: KpiGoal[]): KeySupplier[] {
  const list: KeySupplier[] = [];
  for (const g of goals) {
    if (!g.supplier) {
      continue;
    }
    let entry = list.find(
      (s) => s.name.toLowerCase() === g.supplier.toLowerCase()
    );
    if (!entry) {
      entry = { name: g.supplier, brands: [] };
      list.push(entry);
    }
    if (
      g.ref &&
      !entry.brands.some((b) => b.toLowerCase() === g.ref.toLowerCase())
    ) {
      entry.brands.push(g.ref);
    }
  }
  return list;
}

function toGoals(values: Map<string, number>): KpiGoal[] {
  return [...values]
    .filter(([, v]) => v > 0)
    .map(([key, target]) => {
      const [sellerId, kind, supplier, ref] = key.split("|");
      return {
        sellerId: sellerId || null,
        kind: kind as KpiGoalKind,
        supplier: supplier ?? "",
        ref: ref ?? "",
        target,
      };
    });
}

function NumberField({
  label,
  value,
  onChange,
  suffix,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  suffix?: string;
  step?: number;
}) {
  return (
    <div className="space-y-1">
      <Label className="font-normal text-muted-foreground text-xs">
        {label}
      </Label>
      <div className="flex items-center gap-1">
        <Input
          inputMode="numeric"
          min={0}
          onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
          step={step}
          type="number"
          value={value || ""}
        />
        {suffix ? (
          <span className="text-muted-foreground text-xs">{suffix}</span>
        ) : null}
      </div>
    </div>
  );
}

function PickOne({
  placeholder,
  options,
  onPick,
}: {
  placeholder: string;
  options: string[];
  onPick: (value: string) => void;
}) {
  return (
    <Select onValueChange={onPick} value="">
      <SelectTrigger className="w-full sm:w-64">
        <PlusIcon />
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function DashboardGoalsDialog({
  open,
  onOpenChange,
  orgSlug,
  data,
  sellers,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  data: DashboardData;
  sellers: { id: string; name: string }[];
  onSaved: () => void;
}) {
  const [sellerId, setSellerId] = useState(sellers[0]?.id ?? "");
  const [values, setValues] = useState(() => initialValues(data.goals));
  const [suppliers, setSuppliers] = useState(() =>
    initialSuppliers(data.goals)
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setValues(initialValues(data.goals));
      setSuppliers(initialSuppliers(data.goals));
    }
  }, [open, data.goals]);

  const get = (kind: KpiGoalKind, supplier = "", ref = "") =>
    values.get(keyOf(sellerId, kind, supplier, ref)) ?? 0;
  const set =
    (kind: KpiGoalKind, supplier = "", ref = "") =>
    (n: number) =>
      setValues((prev) =>
        new Map(prev).set(keyOf(sellerId, kind, supplier, ref), n)
      );

  const freeSuppliers = useMemo(
    () =>
      data.options.suppliers.filter(
        (s) => !suppliers.some((k) => k.name.toLowerCase() === s.toLowerCase())
      ),
    [data.options.suppliers, suppliers]
  );

  const copyToAll = () => {
    setValues((prev) => {
      const next = new Map(prev);
      for (const [key, value] of prev) {
        if (!key.startsWith(`${sellerId}|`)) {
          continue;
        }
        for (const other of sellers) {
          next.set(`${other.id}${key.slice(sellerId.length)}`, value);
        }
      }
      return next;
    });
    toast.success("Copiado a todos los vendedores. Falta guardar.");
  };

  const save = async () => {
    setSaving(true);
    const result = await saveKpiGoalsAction(orgSlug, {
      goals: toGoals(values),
    });
    setSaving(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success("Objetivos guardados.");
    onSaved();
    onOpenChange(false);
  };

  const updateSupplier = (name: string, brands: string[]) =>
    setSuppliers((prev) =>
      prev.map((s) => (s.name === name ? { ...s, brands } : s))
    );

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Objetivos del mes</DialogTitle>
          <DialogDescription>
            Por vendedor (zona). El objetivo en pesos se carga en Progreso
            comercial.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1 space-y-1">
            <Label>Vendedor</Label>
            <Select onValueChange={setSellerId} value={sellerId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Elegí un vendedor" />
              </SelectTrigger>
              <SelectContent>
                {sellers.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button disabled={!sellerId} onClick={copyToAll} variant="outline">
            Copiar a todos
          </Button>
        </div>

        {sellerId ? (
          <div className="space-y-5">
            <section className="grid gap-3 sm:grid-cols-2">
              <NumberField
                label="Unidades del mes"
                onChange={set("unidades")}
                suffix="u."
                value={get("unidades")}
              />
              <NumberField
                label="Puntos de venta (clientes distintos con compra)"
                onChange={set("puntos_venta")}
                value={get("puntos_venta")}
              />
              <NumberField
                label="Kilos del mes"
                onChange={set("kilos")}
                step={0.01}
                suffix="kg"
                value={get("kilos")}
              />
              <NumberField
                label="Cajas/bultos del mes"
                onChange={set("cajas")}
                suffix="cajas"
                value={get("cajas")}
              />
            </section>

            {data.options.categories.length ? (
              <section>
                <h3 className="mb-2 font-medium text-sm">
                  Unidades por categoría
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  {data.options.categories.map((c) => (
                    <NumberField
                      key={c}
                      label={c}
                      onChange={set("categoria", "", c)}
                      value={get("categoria", "", c)}
                    />
                  ))}
                </div>
              </section>
            ) : null}

            <section className="space-y-3">
              <h3 className="font-medium text-sm">Proveedores clave</h3>
              {suppliers.map((s) => (
                <div className="space-y-3 rounded-xl border p-3" key={s.name}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{s.name}</span>
                    <Button
                      aria-label={`Quitar ${s.name}`}
                      onClick={() =>
                        setSuppliers((prev) =>
                          prev.filter((k) => k.name !== s.name)
                        )
                      }
                      size="icon"
                      variant="ghost"
                    >
                      <XIcon />
                    </Button>
                  </div>
                  <NumberField
                    label="Clientes que le compran algo"
                    onChange={set("proveedor_clientes", s.name)}
                    value={get("proveedor_clientes", s.name)}
                  />
                  {s.brands.map((b) => (
                    <div
                      className="grid grid-cols-[1fr_1fr_auto] items-end gap-2"
                      key={b}
                    >
                      <NumberField
                        label={`${b} · clientes`}
                        onChange={set("marca_clientes", s.name, b)}
                        value={get("marca_clientes", s.name, b)}
                      />
                      <NumberField
                        label="unidades"
                        onChange={set("marca_unidades", s.name, b)}
                        value={get("marca_unidades", s.name, b)}
                      />
                      <Button
                        aria-label={`Quitar ${b}`}
                        onClick={() =>
                          updateSupplier(
                            s.name,
                            s.brands.filter((x) => x !== b)
                          )
                        }
                        size="icon"
                        variant="ghost"
                      >
                        <XIcon />
                      </Button>
                    </div>
                  ))}
                  <PickOne
                    onPick={(b) => updateSupplier(s.name, [...s.brands, b])}
                    options={(
                      data.options.brandsBySupplier[s.name] ?? []
                    ).filter((b) => !s.brands.includes(b))}
                    placeholder="Sumar marca o producto"
                  />
                </div>
              ))}
              {freeSuppliers.length ? (
                <PickOne
                  onPick={(name) =>
                    setSuppliers((prev) => [...prev, { name, brands: [] }])
                  }
                  options={freeSuppliers}
                  placeholder="Sumar proveedor clave"
                />
              ) : null}
            </section>
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">
            No hay vendedores para cargar objetivos.
          </p>
        )}

        <DialogFooter>
          <Button disabled={saving} onClick={save}>
            {saving ? <Spinner /> : null}
            Guardar objetivos
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
