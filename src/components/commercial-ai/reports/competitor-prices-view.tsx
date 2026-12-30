"use client";

import {
  MagnifyingGlassIcon,
  PlusIcon,
  TrashIcon,
  WhatsappLogoIcon,
} from "@phosphor-icons/react";
import {
  Fragment,
  useCallback,
  useEffect,
  useState,
  useTransition,
} from "react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  addCompetitorPriceAction,
  deleteCompetitorPriceAction,
  getCompetitorPricesAction,
  searchPriceProductsAction,
} from "@/modules/commercial-ai/actions/collections.actions";
import type { ProductComparison } from "@/modules/commercial-ai/reports/competitors";
import type { CompetitorData } from "@/modules/commercial-ai/reports/competitors.service";
import { formatDate, SectionCard, useCommercialAi } from "../shared";
import { money, Stat } from "./collections-parts";

/* Precios de la competencia: carga de precios relevados y comparación con
 * nuestra lista general (por producto y por competidor). */

type Found = {
  id: string;
  name: string;
  brand: string | null;
  sku: string | null;
  price: number | null;
};

const DECIMAL = /,/g;
const toNum = (s: string) => Number(s.replace(DECIMAL, ".").trim());

const signed = (v: number | null) => {
  if (v === null) {
    return "—";
  }
  const pct = Math.round(v * 1000) / 10;
  return `${pct > 0 ? "+" : ""}${pct.toLocaleString("es-AR")}%`;
};

const POSITION: Record<
  NonNullable<ProductComparison["position"]>,
  { text: string; tone: string }
> = {
  mas_caro: {
    text: "Más caros",
    tone: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300",
  },
  parejo: {
    text: "Parejos",
    tone: "bg-muted text-foreground",
  },
  mas_barato: {
    text: "Más baratos",
    tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  },
};

function ProductSearch({
  orgSlug,
  value,
  onPick,
}: {
  orgSlug: string;
  value: Found | null;
  onPick: (p: Found) => void;
}) {
  const [text, setText] = useState("");
  const [results, setResults] = useState<Found[]>([]);
  useEffect(() => {
    const q = text.trim();
    if (q.length < 2 || q === value?.name) {
      setResults([]);
      return;
    }
    let alive = true;
    const t = setTimeout(async () => {
      const res = await searchPriceProductsAction(orgSlug, q);
      if (alive && res.success) {
        setResults(res.products);
      }
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [orgSlug, text, value?.name]);
  return (
    <div className="space-y-1.5">
      <Label htmlFor="comp-producto">Nuestro producto</Label>
      <div className="relative">
        <MagnifyingGlassIcon className="absolute top-2.5 left-2.5 text-muted-foreground" />
        <Input
          className="pl-8"
          id="comp-producto"
          onChange={(e) => setText(e.target.value)}
          placeholder="Buscá por nombre, código o marca"
          value={text}
        />
      </div>
      {results.length ? (
        <ul className="max-h-48 overflow-auto rounded-md border">
          {results.map((p) => (
            <li key={p.id}>
              <button
                className={cn(
                  "flex w-full justify-between gap-2 px-3 py-1.5 text-left text-sm hover:bg-muted",
                  value?.id === p.id && "bg-primary/5 font-medium"
                )}
                onClick={() => {
                  onPick(p);
                  setResults([]);
                  setText(p.name);
                }}
                type="button"
              >
                <span>
                  {p.name}
                  <span className="ml-1 text-muted-foreground text-xs">
                    {[p.brand, p.sku].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="tabular-nums">
                  {p.price ? money(p.price) : "sin precio"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function AddPriceDialog({
  orgSlug,
  open,
  onOpenChange,
  names,
  today,
  onSaved,
}: {
  orgSlug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  names: string[];
  today: string;
  onSaved: () => void;
}) {
  const [product, setProduct] = useState<Found | null>(null);
  const [competitor, setCompetitor] = useState("");
  const [price, setPrice] = useState("");
  const [date, setDate] = useState(today);
  const [place, setPlace] = useState("");
  const [note, setNote] = useState("");
  const [busy, start] = useTransition();
  const [resetKey, setResetKey] = useState(0);
  const value = toNum(price);
  const diff =
    product?.price && value > 0 ? (product.price - value) / value : null;

  const save = (again: boolean) => {
    if (!product) {
      toast.error("Elegí el producto.");
      return;
    }
    if (competitor.trim().length < 2 || !(value > 0)) {
      toast.error("Completá competidor y precio.");
      return;
    }
    start(async () => {
      const res = await addCompetitorPriceAction(orgSlug, {
        productId: product.id,
        competitor: competitor.trim(),
        price: value,
        date,
        place: place.trim() || null,
        note: note.trim() || null,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success("Precio guardado.");
      setPrice("");
      setNote("");
      onSaved();
      if (again) {
        setProduct(null);
        setResetKey((k) => k + 1);
      } else {
        onOpenChange(false);
      }
    });
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Cargar precio de la competencia</DialogTitle>
          <DialogDescription>
            Precio por unidad, o por kilo en productos por peso, igual que
            nuestra lista.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <ProductSearch
            key={resetKey}
            onPick={setProduct}
            orgSlug={orgSlug}
            value={product}
          />
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="comp-nombre">Competidor</Label>
              <Input
                id="comp-nombre"
                list="comp-nombres"
                onChange={(e) => setCompetitor(e.target.value)}
                placeholder="Ej.: Lácteos Sur"
                value={competitor}
              />
              <datalist id="comp-nombres">
                {names.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="comp-precio">Su precio ($)</Label>
              <Input
                id="comp-precio"
                inputMode="decimal"
                onChange={(e) => setPrice(e.target.value)}
                value={price}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="comp-fecha">Fecha</Label>
              <Input
                id="comp-fecha"
                max={today}
                onChange={(e) => setDate(e.target.value)}
                type="date"
                value={date}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="comp-lugar">Dónde (opcional)</Label>
              <Input
                id="comp-lugar"
                onChange={(e) => setPlace(e.target.value)}
                placeholder="Cliente, local o zona"
                value={place}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="comp-nota">Nota (opcional)</Label>
            <Input
              id="comp-nota"
              maxLength={240}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej.: con 10% por caja cerrada"
              value={note}
            />
          </div>
          {product ? (
            <p className="rounded-md bg-muted/60 p-3 text-sm">
              Nuestro precio:{" "}
              {product.price ? money(product.price) : "sin precio"}
              {diff === null ? null : (
                <>
                  {" "}
                  · somos <strong>{signed(diff)}</strong>{" "}
                  {diff > 0 ? "más caros" : "más baratos"}
                </>
              )}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button disabled={busy} onClick={() => save(true)} variant="outline">
            Guardar y cargar otro
          </Button>
          <Button disabled={busy} onClick={() => save(false)}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ComparisonTable({ rows }: { rows: ProductComparison[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="max-h-[520px] overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-muted text-muted-foreground text-xs">
          <tr>
            <th className="px-3 py-2 text-left font-medium">Producto</th>
            <th className="px-3 py-2 text-right font-medium">Nuestro precio</th>
            <th className="px-3 py-2 text-right font-medium">
              Competencia (prom.)
            </th>
            <th className="px-3 py-2 text-right font-medium">Más barato</th>
            <th className="px-3 py-2 text-right font-medium">Diferencia</th>
            <th className="px-3 py-2 text-left font-medium">Estamos</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <Fragment key={r.productId}>
              <tr
                className="cursor-pointer border-t hover:bg-muted/40"
                onClick={() =>
                  setOpen(open === r.productId ? null : r.productId)
                }
              >
                <td className="px-3 py-2">
                  {r.product}
                  <span className="ml-1 text-muted-foreground text-xs">
                    {r.brand ? `${r.brand} · ` : ""}
                    {r.competitors.length}{" "}
                    {r.competitors.length === 1 ? "competidor" : "competidores"}
                  </span>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {r.ourPrice ? money(r.ourPrice) : "—"}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {money(r.avgPrice)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {money(r.minPrice)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {signed(r.diffPct)}
                </td>
                <td className="px-3 py-2">
                  {r.position ? (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs",
                        POSITION[r.position].tone
                      )}
                    >
                      {POSITION[r.position].text}
                    </span>
                  ) : null}
                </td>
              </tr>
              {open === r.productId
                ? r.competitors.map((c) => (
                    <tr
                      className="bg-muted/30 text-xs"
                      key={`${r.productId}-${c.competitor}`}
                    >
                      <td className="px-6 py-1.5" colSpan={2}>
                        {c.competitor}
                        {c.place ? ` · ${c.place}` : ""} · {formatDate(c.date)}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {money(c.price)}
                      </td>
                      <td />
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {r.ourPrice
                          ? signed((r.ourPrice - c.price) / c.price)
                          : "—"}
                      </td>
                      <td />
                    </tr>
                  ))
                : null}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CompetitorPricesView() {
  const { snapshot } = useCommercialAi();
  const orgSlug = snapshot.orgSlug;
  const [data, setData] = useState<CompetitorData | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();

  const load = useCallback(async () => {
    const res = await getCompetitorPricesAction(orgSlug);
    if (res.success) {
      setData(res.data);
    } else {
      toast.error(res.error);
    }
  }, [orgSlug]);

  useEffect(() => {
    load();
  }, [load]);

  if (!data) {
    return <Skeleton className="h-64" />;
  }

  const remove = (id: string) =>
    start(async () => {
      const res = await deleteCompetitorPriceAction(orgSlug, id);
      if (res.success) {
        toast.success("Precio borrado.");
        load();
      } else {
        toast.error(res.error);
      }
    });

  const pricier = data.comparisons.filter(
    (c) => c.position === "mas_caro"
  ).length;
  const cheaper = data.comparisons.filter(
    (c) => c.position === "mas_barato"
  ).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setOpen(true)}>
          <PlusIcon /> Cargar precio
        </Button>
        <span className="flex items-center gap-1 text-muted-foreground text-sm">
          <WhatsappLogoIcon /> Los vendedores también lo cargan por WhatsApp:
          “Lácteos Sur tiene el cremoso a 7200”.
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Índice de precio"
          note="100 = parejos · más de 100 = somos más caros"
          tone={(data.priceIndex ?? 100) > 103 ? "bad" : "good"}
          value={
            data.priceIndex === null ? "—" : String(Math.round(data.priceIndex))
          }
        />
        <Stat
          label="Productos relevados"
          note="últimos 6 meses"
          value={String(data.comparisons.length)}
        />
        <Stat
          label="Somos más caros en"
          note="más de 3% arriba del promedio"
          tone={pricier ? "bad" : null}
          value={String(pricier)}
        />
        <Stat
          label="Somos más baratos en"
          note="más de 3% abajo del promedio"
          tone={cheaper ? "good" : null}
          value={String(cheaper)}
        />
      </div>

      {data.comparisons.length ? (
        <>
          <SectionCard
            description="El último precio de cada competidor contra nuestra lista general · tocá un producto para ver el detalle"
            title="Por producto"
          >
            <ComparisonTable rows={data.comparisons} />
          </SectionCard>

          <SectionCard
            description="Cuánto más caros (+) o baratos (−) somos que cada uno, en promedio"
            title="Posicionamiento frente a cada competidor"
          >
            <table className="w-full text-sm">
              <thead className="bg-muted text-muted-foreground text-xs">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">
                    Competidor
                  </th>
                  <th className="px-3 py-2 text-right font-medium">
                    Productos
                  </th>
                  <th className="px-3 py-2 text-right font-medium">
                    Diferencia promedio
                  </th>
                  <th className="px-3 py-2 text-right font-medium">
                    Somos más baratos
                  </th>
                  <th className="px-3 py-2 text-right font-medium">
                    Somos más caros
                  </th>
                  <th className="px-3 py-2 text-right font-medium">
                    Último relevamiento
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.competitors.map((c) => (
                  <tr className="border-t" key={c.competitor}>
                    <td className="px-3 py-2">{c.competitor}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {c.products}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {signed(c.avgDiffPct)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {c.weCheaper}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {c.weMoreExpensive}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {formatDate(c.lastDate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </SectionCard>

          <SectionCard title="Últimos precios cargados">
            <div className="max-h-[360px] overflow-auto">
              <table className="w-full text-sm">
                <tbody>
                  {data.recent.map((r) => (
                    <tr className="border-t first:border-t-0" key={r.id}>
                      <td className="px-3 py-2">
                        {r.product}
                        <span className="block text-muted-foreground text-xs">
                          {r.competitor}
                          {r.place ? ` · ${r.place}` : ""}
                          {r.note ? ` · ${r.note}` : ""} · {r.createdBy}
                        </span>
                      </td>
                      <td className="px-3 py-2">{formatDate(r.date)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {money(r.price)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {r.mine || snapshot.role === "gerente" ? (
                          <Button
                            aria-label="Borrar precio"
                            disabled={busy}
                            onClick={() => remove(r.id)}
                            size="icon"
                            variant="ghost"
                          >
                            <TrashIcon />
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </>
      ) : (
        <p className="rounded-xl border p-8 text-center text-muted-foreground text-sm">
          Todavía no hay precios de la competencia. Cargá el primero con “Cargar
          precio” o pedile a los vendedores que los manden por WhatsApp.
        </p>
      )}

      <AddPriceDialog
        names={data.names}
        onOpenChange={setOpen}
        onSaved={load}
        open={open}
        orgSlug={orgSlug}
        today={data.today}
      />
    </div>
  );
}
