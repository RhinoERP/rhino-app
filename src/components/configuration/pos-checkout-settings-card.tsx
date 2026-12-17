"use client";

import { PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import {
  getPosCheckoutSettingsAction,
  type PosCheckoutSettings,
  savePosPriceListsAction,
  savePosScaleLabelAction,
  setPosListPriceAction,
} from "@/modules/pos/actions/pos-checkout-settings.actions";
import {
  DEFAULT_SCALE_OPTIONS,
  loadScaleOptions,
  saveScaleOptions,
} from "@/modules/pos/hooks/use-serial-scale";
import {
  DEFAULT_SCALE_LABEL,
  parseScaleLabel,
  type ScaleLabelConfig,
} from "@/modules/pos/utils/scale";

/* Configuración de la caja: listas de precio (F3) y balanza. */

type Product = { id: string; sku: string; name: string };
/** El % se guarda como texto mientras se escribe ("-", "-1", "-10"). */
type ListDraft = { position: number; name: string; adjustmentPercent: string };

const MAX_RESULTS = 8;

function ListsEditor({
  orgSlug,
  settings,
  onSaved,
}: {
  orgSlug: string;
  settings: PosCheckoutSettings;
  onSaved: () => void;
}) {
  const [drafts, setDrafts] = useState<ListDraft[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDrafts(
      settings.lists.map((l) => ({
        position: l.position,
        name: l.name,
        adjustmentPercent: String(l.adjustmentPercent),
      }))
    );
  }, [settings.lists]);

  const add = () => {
    const used = new Set(drafts.map((d) => d.position));
    const position = [2, 3, 4, 5, 6, 7, 8, 9].find((p) => !used.has(p));
    if (position) {
      setDrafts([...drafts, { position, name: "", adjustmentPercent: "0" }]);
    }
  };

  const update = (index: number, patch: Partial<ListDraft>) =>
    setDrafts(drafts.map((d, i) => (i === index ? { ...d, ...patch } : d)));

  const save = async () => {
    setSaving(true);
    const result = await savePosPriceListsAction(
      orgSlug,
      drafts.map((d) => ({
        position: d.position,
        name: d.name.trim() || `Lista ${d.position}`,
        adjustmentPercent: Number(d.adjustmentPercent.replace(",", ".")) || 0,
      }))
    );
    setSaving(false);
    if (result.success) {
      toast.success("Listas guardadas.");
      onSaved();
    } else {
      toast.error(result.error);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[3rem_1fr_9rem_2.5rem] items-center gap-2 text-muted-foreground text-xs">
        <span>N°</span>
        <span>Nombre</span>
        <span>% sobre la general</span>
        <span />
      </div>
      <div className="grid grid-cols-[3rem_1fr_9rem_2.5rem] items-center gap-2">
        <span className="text-sm">1</span>
        <span className="text-sm">General (los precios de siempre)</span>
        <span className="text-muted-foreground text-sm">—</span>
        <span />
      </div>
      {drafts.map((d, i) => (
        <div
          className="grid grid-cols-[3rem_1fr_9rem_2.5rem] items-center gap-2"
          key={d.position}
        >
          <span className="text-sm">{d.position}</span>
          <Input
            onChange={(e) => update(i, { name: e.target.value })}
            placeholder="Ej.: Horma entera"
            value={d.name}
          />
          <Input
            inputMode="decimal"
            onChange={(e) => update(i, { adjustmentPercent: e.target.value })}
            placeholder="0"
            value={d.adjustmentPercent}
          />
          <Button
            aria-label={`Quitar lista ${d.position}`}
            onClick={() => setDrafts(drafts.filter((_, j) => j !== i))}
            size="icon"
            type="button"
            variant="ghost"
          >
            <TrashIcon />
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={drafts.length >= 8}
          onClick={add}
          type="button"
          variant="outline"
        >
          <PlusIcon />
          Agregar lista
        </Button>
        <Button disabled={saving} onClick={save} type="button">
          {saving ? <Spinner /> : null}
          Guardar listas
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">
        En la caja, F3 pasa de la lista 1 a la 2, a la 3… y vuelve a la 1. Un
        producto sin precio propio en la lista usa el precio general con el %
        (ej.: −10 para horma entera).
      </p>
    </div>
  );
}

function ProductPrices({
  orgSlug,
  settings,
  products,
  onSaved,
}: {
  orgSlug: string;
  settings: PosCheckoutSettings;
  products: Product[];
  onSaved: () => void;
}) {
  const [listId, setListId] = useState(settings.lists[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const list = settings.lists.find((l) => l.id === listId);
  const byId = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  useEffect(() => {
    if (!settings.lists.some((l) => l.id === listId)) {
      setListId(settings.lists[0]?.id ?? "");
    }
  }, [settings.lists, listId]);

  if (!list) {
    return null;
  }
  const term = query.trim().toLowerCase();
  const results = term
    ? products
        .filter(
          (p) =>
            p.name.toLowerCase().includes(term) ||
            p.sku.toLowerCase().includes(term)
        )
        .slice(0, MAX_RESULTS)
    : Object.keys(list.prices)
        .map((id) => byId.get(id))
        .filter((p): p is Product => Boolean(p));

  const save = async (productId: string, value: string) => {
    const price = value.trim() ? Number(value) : null;
    if (price !== null && !(price > 0)) {
      toast.error("Poné un precio mayor a cero o dejalo vacío.");
      return;
    }
    const result = await setPosListPriceAction(orgSlug, {
      listId: list.id,
      productId,
      price,
    });
    if (result.success) {
      onSaved();
    } else {
      toast.error(result.error);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label>Lista</Label>
          <select
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            onChange={(e) => setListId(e.target.value)}
            value={listId}
          >
            {settings.lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.position}. {l.name}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-56 flex-1 space-y-1">
          <Label>Buscar producto</Label>
          <Input
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nombre o SKU"
            value={query}
          />
        </div>
      </div>
      {results.length ? (
        <div className="divide-y rounded-md border">
          {results.map((p) => (
            <div className="flex items-center gap-3 p-2 text-sm" key={p.id}>
              <span className="min-w-0 flex-1 truncate">
                {p.name}{" "}
                <span className="text-muted-foreground text-xs">{p.sku}</span>
              </span>
              <Input
                className="w-36"
                defaultValue={list.prices[p.id] ?? ""}
                key={`${list.id}-${p.id}-${list.prices[p.id] ?? ""}`}
                min={0}
                onBlur={(e) => {
                  const current = String(list.prices[p.id] ?? "");
                  if (e.target.value !== current) {
                    save(p.id, e.target.value);
                  }
                }}
                placeholder="Usa el %"
                step="0.01"
                type="number"
              />
            </div>
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">
          {term
            ? "No encontré productos con ese nombre."
            : "Esta lista todavía no tiene precios propios: usa el % para todos. Buscá un producto para ponerle precio."}
        </p>
      )}
    </div>
  );
}

const SCALE_FIELDS: { key: keyof ScaleLabelConfig; label: string }[] = [
  { key: "pluStart", label: "Código: desde la posición" },
  { key: "pluLength", label: "Código: largo" },
  { key: "valueStart", label: "Peso/importe: desde" },
  { key: "valueLength", label: "Peso/importe: largo" },
  { key: "decimals", label: "Decimales" },
];

function testText(code: string, config: ScaleLabelConfig): string {
  if (!code.trim()) {
    return "";
  }
  const label = parseScaleLabel(code, config);
  if (!label) {
    return "No es una etiqueta de balanza con este formato (o el dígito verificador no da).";
  }
  const value =
    label.kind === "peso"
      ? `${label.value.toLocaleString("es-AR", { minimumFractionDigits: 3 })} kg`
      : `$ ${label.value.toLocaleString("es-AR")}`;
  return `Producto (PLU) ${label.pluCandidates.at(-1)} · ${value}`;
}

function ScaleEditor({
  orgSlug,
  settings,
  onSaved,
}: {
  orgSlug: string;
  settings: PosCheckoutSettings;
  onSaved: () => void;
}) {
  const [config, setConfig] = useState<ScaleLabelConfig>(settings.scaleLabel);
  const [sample, setSample] = useState("");
  const [device, setDevice] = useState(DEFAULT_SCALE_OPTIONS);
  const [saving, setSaving] = useState(false);

  useEffect(() => setConfig(settings.scaleLabel), [settings.scaleLabel]);
  useEffect(() => setDevice(loadScaleOptions()), []);

  const save = async () => {
    setSaving(true);
    const result = await savePosScaleLabelAction(orgSlug, config);
    setSaving(false);
    saveScaleOptions(device);
    if (result.success) {
      toast.success("Balanza guardada.");
      onSaved();
    } else {
      toast.error(result.error);
    }
  };

  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2 text-sm" htmlFor="etiquetas">
        <Switch
          checked={config.enabled}
          id="etiquetas"
          onCheckedChange={(enabled) => setConfig({ ...config, enabled })}
        />
        Leer etiquetas de balanza (códigos que empiezan con{" "}
        <Input
          className="h-7 w-16"
          onChange={(e) => setConfig({ ...config, prefix: e.target.value })}
          value={config.prefix}
        />
        )
      </label>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="space-y-1">
          <Label className="text-xs">La etiqueta trae</Label>
          <select
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            onChange={(e) =>
              setConfig({
                ...config,
                kind: e.target.value === "precio" ? "precio" : "peso",
              })
            }
            value={config.kind}
          >
            <option value="peso">Peso</option>
            <option value="precio">Importe</option>
          </select>
        </div>
        {SCALE_FIELDS.map((f) => (
          <div className="space-y-1" key={f.key}>
            <Label className="text-xs">{f.label}</Label>
            <Input
              onChange={(e) =>
                setConfig({ ...config, [f.key]: Number(e.target.value) || 0 })
              }
              type="number"
              value={Number(config[f.key])}
            />
          </div>
        ))}
      </div>
      <div className="space-y-1">
        <Label>Probar con una etiqueta</Label>
        <Input
          onChange={(e) => setSample(e.target.value)}
          placeholder="Escaneá o escribí el código de una etiqueta"
          value={sample}
        />
        <p className="text-muted-foreground text-xs">
          {testText(sample, config) ||
            "Formato habitual: 2 + 0 + código de 5 + peso en gramos de 5 + verificador."}
        </p>
      </div>
      <div className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
        <p className="text-muted-foreground text-xs sm:col-span-2">
          Balanza conectada a esta PC (USB o serie, con Chrome o Edge). Esto se
          guarda solo en esta computadora.
        </p>
        <div className="space-y-1">
          <Label className="text-xs">Velocidad (baudios)</Label>
          <Input
            onChange={(e) =>
              setDevice({ ...device, baudRate: Number(e.target.value) || 9600 })
            }
            type="number"
            value={device.baudRate}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">
            Comando para pedir el peso (si la balanza no lo manda sola)
          </Label>
          <Input
            onChange={(e) =>
              setDevice({ ...device, requestCommand: e.target.value })
            }
            placeholder="Ej.: \\x05 o W\\r"
            value={device.requestCommand}
          />
        </div>
      </div>
      <Button disabled={saving} onClick={save} type="button">
        {saving ? <Spinner /> : null}
        Guardar balanza
      </Button>
    </div>
  );
}

export function PosCheckoutSettingsCard({
  orgSlug,
  products,
}: {
  orgSlug: string;
  products: Product[];
}) {
  const [settings, setSettings] = useState<PosCheckoutSettings | null>(null);

  const load = () => {
    getPosCheckoutSettingsAction(orgSlug)
      .then(setSettings)
      .catch((error) =>
        setSettings({
          lists: [],
          scaleLabel: DEFAULT_SCALE_LABEL,
          warning:
            error instanceof Error
              ? error.message
              : "No se pudo cargar la configuración de caja.",
        })
      );
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: carga al abrir.
  useEffect(load, [orgSlug]);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Listas de precio de la caja (F3)</CardTitle>
          <CardDescription>
            Para vender a otro precio en el mostrador, por ejemplo horma entera
            o media horma.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {settings?.warning && (
            <p className="text-destructive text-sm" role="alert">
              {settings.warning}
            </p>
          )}
          {settings && !settings.warning && (
            <>
              <ListsEditor
                onSaved={load}
                orgSlug={orgSlug}
                settings={settings}
              />
              <ProductPrices
                onSaved={load}
                orgSlug={orgSlug}
                products={products}
                settings={settings}
              />
            </>
          )}
          {!settings && <Spinner />}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Balanza</CardTitle>
          <CardDescription>
            Etiquetas con peso que imprime la balanza y balanza conectada a la
            caja.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {settings?.warning && (
            <p className="text-destructive text-sm" role="alert">
              {settings.warning}
            </p>
          )}
          {settings && !settings.warning && (
            <ScaleEditor onSaved={load} orgSlug={orgSlug} settings={settings} />
          )}
          {!settings && <Spinner />}
        </CardContent>
      </Card>
    </>
  );
}
