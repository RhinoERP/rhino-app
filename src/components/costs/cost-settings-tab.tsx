"use client";

import { ArrowsClockwiseIcon, TrashIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { CostSettings } from "@/modules/costs/costs";
import {
  addPurchaseExtraCostAction,
  applyCostsNowAction,
  type CostConfig,
  deletePurchaseExtraCostAction,
  saveCostSettingsAction,
} from "@/modules/costs/costs.actions";
import type { CostMethod } from "@/modules/costs/kardex";
import { dateTime, money, moneyCents } from "./costs-format";

const METHODS: { key: CostMethod; title: string; text: string }[] = [
  {
    key: "PPP",
    title: "Promedio ponderado",
    text: "Cada compra recalcula el costo promedio y las salidas salen a ese promedio.",
  },
  {
    key: "PEPS",
    title: "PEPS",
    text: "Lo primero que entra es lo primero que sale: cada venta toma el costo de la compra más vieja que queda.",
  },
];

function Section({
  title,
  text,
  children,
}: {
  title: string;
  text?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-xl border bg-card p-5">
      <div>
        <p className="font-semibold">{title}</p>
        {text ? <p className="text-muted-foreground text-sm">{text}</p> : null}
      </div>
      {children}
    </section>
  );
}

function ToggleRow({
  label,
  text,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  text: string;
  checked: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="font-medium text-sm">{label}</p>
        <p className="text-muted-foreground text-sm">{text}</p>
      </div>
      <Switch
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </div>
  );
}

function ExtrasManager({
  orgSlug,
  config,
  onChanged,
}: {
  orgSlug: string;
  config: CostConfig;
  onChanged: () => void;
}) {
  const [purchaseId, setPurchaseId] = useState("");
  const [concept, setConcept] = useState("Flete");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);

  const add = async () => {
    const value = Number(amount.replace(/\./g, "").replace(",", "."));
    if (!(purchaseId && concept.trim() && value > 0)) {
      toast.error("Elegí la compra y cargá concepto e importe.");
      return;
    }
    setBusy(true);
    const res = await addPurchaseExtraCostAction(orgSlug, {
      purchaseId,
      concept,
      amount: value,
    });
    setBusy(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success(
      "Gasto agregado. Se reparte entre los productos de esa compra según su valor."
    );
    setAmount("");
    onChanged();
  };

  const remove = async (id: string) => {
    const res = await deletePurchaseExtraCostAction(orgSlug, id);
    if (res.success) {
      onChanged();
    } else {
      toast.error(res.error);
    }
  };

  return (
    <div className="space-y-3">
      {config.canManage ? (
        <div className="space-y-2">
          <select
            aria-label="Compra"
            className="h-9 w-full rounded-md border bg-background px-2 text-sm"
            onChange={(e) => setPurchaseId(e.target.value)}
            value={purchaseId}
          >
            <option value="">Elegí la compra</option>
            {config.purchases.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <div className="flex flex-wrap gap-2">
            <Input
              className="min-w-40 flex-1"
              onChange={(e) => setConcept(e.target.value)}
              placeholder="Concepto (flete, descarga…)"
              value={concept}
            />
            <Input
              className="w-40"
              inputMode="decimal"
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Importe en pesos"
              value={amount}
            />
            <Button disabled={busy} onClick={add}>
              {busy ? <Spinner /> : null} Agregar
            </Button>
          </div>
        </div>
      ) : null}
      {config.extras.length ? (
        <ul className="divide-y rounded-lg border text-sm">
          {config.extras.map((e) => (
            <li
              className="flex items-center justify-between gap-3 px-3 py-2"
              key={e.id}
            >
              <span className="min-w-0">
                <span className="font-medium">{e.concept}</span>{" "}
                <span className="text-muted-foreground">· {e.purchase}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2 tabular-nums">
                {money(e.amount)}
                {config.canManage ? (
                  <Button
                    aria-label="Borrar gasto"
                    onClick={() => remove(e.id)}
                    size="icon"
                    variant="ghost"
                  >
                    <TrashIcon />
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">
          Todavía no hay gastos cargados.
        </p>
      )}
    </div>
  );
}

const DECIMAL = /,/g;
const parseNum = (v: string) => Number(v.replace(DECIMAL, ".")) || 0;

type ProfitField = "iibbPct" | "bankTaxPct" | "monthlyRatePct";
const PROFIT_FIELDS: { key: ProfitField; label: string; help: string }[] = [
  {
    key: "iibbPct",
    label: "Ingresos Brutos (%)",
    help: "Alícuota efectiva sobre la venta neta.",
  },
  {
    key: "bankTaxPct",
    label: "Impuesto al cheque (%)",
    help: "Costo efectivo de débitos y créditos (ej. 1,2).",
  },
  {
    key: "monthlyRatePct",
    label: "Tasa de referencia mensual (%)",
    help: "Para valuar los días de cobro y de pago (ej. 3).",
  },
];

function ProfitSection({
  value,
  onChange,
  disabled,
}: {
  value: CostSettings["profit"];
  onChange: (v: CostSettings["profit"]) => void;
  disabled: boolean;
}) {
  const [text, setText] = useState<Record<ProfitField, string>>(() => ({
    iibbPct: String(value.iibbPct),
    bankTaxPct: String(value.bankTaxPct),
    monthlyRatePct: String(value.monthlyRatePct),
  }));
  return (
    <Section
      text="Para la rentabilidad económica (margen − impuestos) y la ajustada por financiación (− costo de los plazos)."
      title="Rentabilidad"
    >
      <div className="grid gap-3 md:grid-cols-4">
        {PROFIT_FIELDS.map((f) => (
          <div className="space-y-1" key={f.key}>
            <label className="font-medium text-sm" htmlFor={`profit-${f.key}`}>
              {f.label}
            </label>
            <Input
              disabled={disabled}
              id={`profit-${f.key}`}
              inputMode="decimal"
              onChange={(e) => {
                setText((t) => ({ ...t, [f.key]: e.target.value }));
                onChange({ ...value, [f.key]: parseNum(e.target.value) });
              }}
              value={text[f.key]}
            />
            <p className="text-muted-foreground text-xs">{f.help}</p>
          </div>
        ))}
        <div className="space-y-1">
          <label className="font-medium text-sm" htmlFor="profit-supplier-days">
            Días de pago a proveedores
          </label>
          <Input
            disabled={disabled}
            id="profit-supplier-days"
            inputMode="numeric"
            onChange={(e) =>
              onChange({
                ...value,
                supplierDays: e.target.value.trim()
                  ? parseNum(e.target.value)
                  : null,
              })
            }
            placeholder="Los reales"
            value={
              value.supplierDays === null ? "" : String(value.supplierDays)
            }
          />
          <p className="text-muted-foreground text-xs">
            Vacío = se calculan de los pagos del último año.
          </p>
        </div>
      </div>
    </Section>
  );
}

export function CostSettingsTab({
  orgSlug,
  config,
  onSaved,
}: {
  orgSlug: string;
  config: CostConfig;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<CostSettings>(config.settings);
  const [saving, setSaving] = useState(false);
  const [applying, setApplying] = useState(false);
  const locked = !config.canManage;
  const set = (patch: Partial<CostSettings>) =>
    setDraft((d) => ({ ...d, ...patch }));

  const save = async () => {
    setSaving(true);
    const res = await saveCostSettingsAction(orgSlug, draft);
    setSaving(false);
    if (res.success) {
      toast.success("Configuración de costos guardada.");
      onSaved();
    } else {
      toast.error(res.error);
    }
  };

  const applyNow = async () => {
    setApplying(true);
    const res = await applyCostsNowAction(orgSlug);
    setApplying(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    const { updated, skipped } = res.result;
    toast.success(
      `${updated} ${updated === 1 ? "costo actualizado" : "costos actualizados"}${skipped.length ? `; ${skipped.length} sin cambiar (lista en otra moneda o sin lista)` : ""}.`
    );
    onSaved();
  };

  const toggleTax = (id: string) =>
    set({
      nonRecoverableTaxIds: draft.nonRecoverableTaxIds.includes(id)
        ? draft.nonRecoverableTaxIds.filter((t) => t !== id)
        : [...draft.nonRecoverableTaxIds, id],
    });

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="space-y-4">
        <Section
          text="Cómo se valúa el stock y el costo de cada venta."
          title="Método de valuación"
        >
          <div className="grid gap-2 md:grid-cols-2">
            {METHODS.map((m) => (
              <button
                className={cn(
                  "rounded-lg border p-3 text-left text-sm",
                  draft.method === m.key
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "hover:bg-muted"
                )}
                disabled={locked}
                key={m.key}
                onClick={() => set({ method: m.key })}
                type="button"
              >
                <p className="font-medium">{m.title}</p>
                <p className="text-muted-foreground">{m.text}</p>
              </button>
            ))}
          </div>
        </Section>

        <Section title="Costo del producto">
          <ToggleRow
            checked={draft.autoUpdateCost}
            disabled={locked}
            label="Actualizar el costo al recibir una compra"
            onChange={(v) => set({ autoUpdateCost: v })}
            text="El costo de la lista vigente del producto pasa a ser el del Kardex. Cambia el precio de venta calculado por margen. Las listas en dólares no se tocan."
          />
          {config.canManage ? (
            <Button disabled={applying} onClick={applyNow} variant="outline">
              {applying ? <Spinner /> : <ArrowsClockwiseIcon />} Actualizar
              todos los costos ahora
            </Button>
          ) : null}
        </Section>

        <Section
          text="Por defecto el costo es el precio neto de la factura (sin IVA y con descuentos)."
          title="Qué se suma al costo de compra"
        >
          <ToggleRow
            checked={draft.includeExtraCosts}
            disabled={locked}
            label="Flete y gastos de la compra"
            onChange={(v) => set({ includeExtraCosts: v })}
            text="Se reparten entre los productos de la compra según su valor."
          />
          <div>
            <p className="font-medium text-sm">Impuestos que no se recuperan</p>
            <p className="mb-2 text-muted-foreground text-sm">
              Marcá los que se suman al costo (percepciones, impuestos
              internos…). El IVA se recupera: no lo marques.
            </p>
            <div className="flex max-h-48 flex-wrap gap-2 overflow-auto">
              {config.taxes.map((t) => (
                <label
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-sm",
                    draft.nonRecoverableTaxIds.includes(t.id)
                      ? "border-primary bg-primary/10"
                      : ""
                  )}
                  key={t.id}
                >
                  <input
                    checked={draft.nonRecoverableTaxIds.includes(t.id)}
                    disabled={locked}
                    onChange={() => toggleTax(t.id)}
                    type="checkbox"
                  />
                  {t.name}
                </label>
              ))}
            </div>
          </div>
        </Section>

        <ProfitSection
          disabled={locked}
          onChange={(profit) => set({ profit })}
          value={draft.profit}
        />

        <Section title="Alertas">
          <div className="flex items-center justify-between gap-3 text-sm">
            Avisar cuando el costo de una compra cambie más de
            <span className="flex items-center gap-1">
              <Input
                aria-label="Porcentaje de cambio de costo"
                className="w-20"
                disabled={locked}
                inputMode="numeric"
                onChange={(e) =>
                  set({ costJumpPct: Math.max(1, Number(e.target.value) || 1) })
                }
                value={draft.costJumpPct}
              />
              %
            </span>
          </div>
        </Section>

        {config.canManage ? (
          <Button disabled={saving} onClick={save}>
            {saving ? <Spinner /> : null} Guardar configuración
          </Button>
        ) : (
          <p className="text-muted-foreground text-sm">
            Solo un administrador o quien gestiona inventario puede cambiar esta
            configuración.
          </p>
        )}
      </div>

      <div className="space-y-4">
        <Section
          text={
            draft.includeExtraCosts
              ? "Se suman al costo de los productos de cada compra."
              : 'Activá "Flete y gastos de la compra" para que se sumen al costo.'
          }
          title="Gastos de compras"
        >
          <ExtrasManager
            config={config}
            onChanged={onSaved}
            orgSlug={orgSlug}
          />
        </Section>

        <Section
          text="Los últimos cambios de costo hechos desde el Kardex."
          title="Historial de costos"
        >
          {config.updates.length ? (
            <ul className="divide-y text-sm">
              {config.updates.map((u) => (
                <li
                  className="flex justify-between gap-3 py-2"
                  key={`${u.product}-${u.date}`}
                >
                  <span className="min-w-0 truncate">
                    {u.product}
                    <span className="block text-muted-foreground text-xs">
                      {dateTime(u.date)} ·{" "}
                      {u.origin === "compra"
                        ? "al recibir compra"
                        : "actualización manual"}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {u.previous === null ? "—" : moneyCents(u.previous)} →{" "}
                    {moneyCents(u.next)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">
              Todavía no hubo cambios.
            </p>
          )}
        </Section>
      </div>
    </div>
  );
}
