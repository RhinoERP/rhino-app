"use client";

import {
  FilePdfIcon,
  FileXlsIcon,
  MagnifyingGlassIcon,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  getKardexAction,
  type KardexView,
  type ProductOption,
  searchCostProductsAction,
} from "@/modules/costs/costs.actions";
import { type CostMethod, KIND_LABELS } from "@/modules/costs/kardex";
import {
  downloadExcel,
  downloadPdf,
  type ExportDoc,
  MONEY_FMT,
  MONEY2_FMT,
  NUM_FMT,
} from "./costs-export";
import { dateTime, money, moneyCents, num, type Range } from "./costs-format";
import { Tile } from "./costs-parts";

export function ProductPicker({
  orgSlug,
  value,
  onPick,
  inline = false,
}: {
  orgSlug: string;
  value: ProductOption | null;
  onPick: (p: ProductOption) => void;
  /** Dentro de una ventana: la lista empuja el contenido en vez de flotar. */
  inline?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<ProductOption[]>([]);
  const [open, setOpen] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    if (!open) {
      return;
    }
    seq.current += 1;
    const id = seq.current;
    const timer = setTimeout(async () => {
      const res = await searchCostProductsAction(orgSlug, query);
      if (id !== seq.current) {
        return;
      }
      if (res.success) {
        setOptions(res.products);
      } else {
        toast.error(res.error);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [orgSlug, query, open]);

  return (
    <div className="relative w-full max-w-md">
      <MagnifyingGlassIcon className="absolute top-2.5 left-3 text-muted-foreground" />
      <Input
        className="pl-9"
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder={
          value ? value.name : "Buscá un producto por nombre o código"
        }
        value={query}
      />
      {open && options.length ? (
        <ul
          className={cn(
            "mt-1 max-h-72 w-full overflow-auto rounded-md border bg-popover p-1 shadow-md",
            inline ? "relative" : "absolute z-20"
          )}
        >
          {options.map((p) => (
            <li key={p.id}>
              <button
                className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
                onClick={() => {
                  onPick(p);
                  setQuery("");
                  setOpen(false);
                }}
                type="button"
              >
                {p.name}
                {p.sku ? (
                  <span className="ml-2 text-muted-foreground text-xs">
                    {p.sku}
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function exportDoc(k: KardexView, range: Range, orgName: string): ExportDoc {
  return {
    title: "Kardex",
    subtitle: `${k.product.name} · del ${range.from} al ${range.to} · ${k.method === "PPP" ? "promedio ponderado" : "PEPS"}`,
    orgName,
    file: `kardex-${k.product.sku ?? k.product.name}-${range.from}-${range.to}`,
    tiles: [
      ["Saldo inicial", `${num(k.start.qty)} · ${money(k.start.value)}`],
      ["Entradas", `${num(k.totals.qtyIn)} · ${money(k.totals.valueIn)}`],
      ["Salidas", `${num(k.totals.qtyOut)} · ${money(k.totals.valueOut)}`],
      ["Saldo final", `${num(k.end.qty)} · ${money(k.end.value)}`],
      ["Costo unitario", moneyCents(k.end.unitCost)],
    ],
    tables: [
      {
        name: "Kardex",
        head: [
          "Fecha",
          "Movimiento",
          "Comprobante",
          "Depósito",
          "Entrada",
          "Salida",
          "Costo unit.",
          "Importe",
          "Saldo",
          "Valor saldo",
          "Costo prom.",
        ],
        widths: [1.6, 1.6, 3, 1.4, 1, 1, 1.2, 1.3, 1, 1.4, 1.2],
        formats: {
          4: NUM_FMT,
          5: NUM_FMT,
          6: MONEY2_FMT,
          7: MONEY_FMT,
          8: NUM_FMT,
          9: MONEY_FMT,
          10: MONEY2_FMT,
        },
        rows: k.rows.map((r) => [
          dateTime(r.date),
          KIND_LABELS[r.kind],
          r.document ?? "",
          r.warehouse ?? "",
          r.qtyIn || null,
          r.qtyOut || null,
          Math.round(r.unitCost * 100) / 100,
          Math.round(r.qtyIn ? r.valueIn : -r.valueOut),
          r.balanceQty,
          Math.round(r.balanceValue),
          Math.round(r.avgCost * 100) / 100,
        ]),
      },
    ],
  };
}

function KardexTable({ k }: { k: KardexView }) {
  if (!k.rows.length) {
    return (
      <p className="rounded-xl border p-6 text-center text-muted-foreground text-sm">
        Sin movimientos en el período. Saldo: {num(k.start.qty)}{" "}
        {k.product.unit} por {money(k.start.value)}.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-muted-foreground text-xs">
          <tr>
            <th className="px-3 py-2 text-left font-medium">Fecha</th>
            <th className="px-3 py-2 text-left font-medium">Movimiento</th>
            <th className="px-3 py-2 text-left font-medium">Comprobante</th>
            <th className="px-3 py-2 text-right font-medium">Entrada</th>
            <th className="px-3 py-2 text-right font-medium">Salida</th>
            <th className="px-3 py-2 text-right font-medium">Costo unit.</th>
            <th className="px-3 py-2 text-right font-medium">Importe</th>
            <th className="px-3 py-2 text-right font-medium">Saldo</th>
            <th className="px-3 py-2 text-right font-medium">Valor saldo</th>
            <th className="px-3 py-2 text-right font-medium">Costo prom.</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-t bg-muted/20 text-muted-foreground">
            <td className="px-3 py-2" colSpan={7}>
              Saldo al empezar el período
            </td>
            <td className="px-3 py-2 text-right tabular-nums">
              {num(k.start.qty)}
            </td>
            <td className="px-3 py-2 text-right tabular-nums">
              {money(k.start.value)}
            </td>
            <td />
          </tr>
          {k.rows.map((r) => (
            <tr className="border-t" key={r.id}>
              <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                {dateTime(r.date)}
              </td>
              <td className="px-3 py-2">
                {KIND_LABELS[r.kind]}
                {r.warehouse ? (
                  <span className="block text-muted-foreground text-xs">
                    {r.warehouse}
                  </span>
                ) : null}
              </td>
              <td
                className="max-w-64 truncate px-3 py-2 text-muted-foreground text-xs"
                title={r.document ?? ""}
              >
                {r.document}
              </td>
              <td className="px-3 py-2 text-right text-emerald-700 tabular-nums dark:text-emerald-400">
                {r.qtyIn ? num(r.qtyIn) : ""}
              </td>
              <td className="px-3 py-2 text-right text-rose-700 tabular-nums dark:text-rose-400">
                {r.qtyOut ? num(r.qtyOut) : ""}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {moneyCents(r.unitCost)}
                {r.estimated ? (
                  <span
                    className="text-amber-600"
                    title="No viene de una compra: se usó el costo del stock o el de lista"
                  >
                    *
                  </span>
                ) : null}
              </td>
              <td
                className={cn(
                  "px-3 py-2 text-right tabular-nums",
                  r.qtyOut ? "text-rose-700 dark:text-rose-400" : ""
                )}
              >
                {money(r.qtyIn ? r.valueIn : -r.valueOut)}
              </td>
              <td
                className={cn(
                  "px-3 py-2 text-right font-medium tabular-nums",
                  r.balanceQty < 0 ? "text-rose-700" : ""
                )}
              >
                {num(r.balanceQty)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {money(r.balanceValue)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {moneyCents(r.avgCost)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function costNote(k: KardexView): string {
  if (k.product.replacementCost !== null) {
    return `reponer hoy: ${moneyCents(k.product.replacementCost)}`;
  }
  return k.method === "PPP" ? "promedio ponderado" : "PEPS";
}

function KardexSummary({ k: kardex }: { k: KardexView }) {
  return (
    <>
      <div>
        <p className="font-semibold text-lg">{kardex.product.name}</p>
        <p className="text-muted-foreground text-sm">
          {[
            kardex.product.sku,
            kardex.product.category,
            kardex.product.supplier,
          ]
            .filter(Boolean)
            .join(" · ")}
          {kardex.product.listCost !== null
            ? ` · costo de lista ${moneyCents(kardex.product.listCost)}${kardex.product.listCurrency && kardex.product.listCurrency !== "ARS" ? ` ${kardex.product.listCurrency}` : ""}`
            : ""}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile
          label="Saldo inicial"
          note={money(kardex.start.value)}
          value={`${num(kardex.start.qty)} ${kardex.product.unit}`}
        />
        <Tile
          label="Entradas"
          note={money(kardex.totals.valueIn)}
          value={num(kardex.totals.qtyIn)}
        />
        <Tile
          label="Salidas (costo)"
          note={money(kardex.totals.valueOut)}
          value={num(kardex.totals.qtyOut)}
        />
        <Tile
          label="Saldo final"
          note={money(kardex.end.value)}
          value={`${num(kardex.end.qty)} ${kardex.product.unit}`}
        />
        <Tile
          label="Costo unitario"
          note={costNote(kardex)}
          value={moneyCents(kardex.end.unitCost)}
        />
      </div>
    </>
  );
}

export function KardexTab({
  orgSlug,
  orgName,
  range,
  method,
}: {
  orgSlug: string;
  orgName: string;
  range: Range;
  method: CostMethod;
}) {
  const [product, setProduct] = useState<ProductOption | null>(null);
  const [kardex, setKardex] = useState<KardexView | null>(null);
  const [loading, setLoading] = useState(false);
  const [viewMethod, setViewMethod] = useState<CostMethod>(method);

  useEffect(() => setViewMethod(method), [method]);

  useEffect(() => {
    if (!product) {
      return;
    }
    let alive = true;
    setLoading(true);
    getKardexAction(orgSlug, {
      productId: product.id,
      from: range.from,
      to: range.to,
      method: viewMethod,
    }).then((res) => {
      if (!alive) {
        return;
      }
      setLoading(false);
      if (res.success) {
        setKardex(res.kardex);
      } else {
        toast.error(res.error);
      }
    });
    return () => {
      alive = false;
    };
  }, [orgSlug, product, range, viewMethod]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <ProductPicker onPick={setProduct} orgSlug={orgSlug} value={product} />
        <select
          aria-label="Método de valuación"
          className="h-9 rounded-md border bg-background px-2 text-sm"
          onChange={(e) => setViewMethod(e.target.value as CostMethod)}
          value={viewMethod}
        >
          <option value="PPP">Promedio ponderado</option>
          <option value="PEPS">PEPS</option>
        </select>
        <div className="ml-auto flex gap-2">
          <Button
            disabled={!kardex}
            onClick={() =>
              kardex && downloadExcel(exportDoc(kardex, range, orgName))
            }
            variant="outline"
          >
            <FileXlsIcon /> Excel
          </Button>
          <Button
            disabled={!kardex}
            onClick={() =>
              kardex &&
              downloadPdf(exportDoc(kardex, range, orgName)).catch(() =>
                toast.error("No pude armar el PDF.")
              )
            }
            variant="outline"
          >
            <FilePdfIcon /> PDF
          </Button>
        </div>
      </div>

      {product ? null : (
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground text-sm">
          Elegí un producto para ver cada entrada y salida con su costo y el
          saldo valuado.
        </p>
      )}
      {loading ? <Skeleton className="h-64 w-full" /> : null}
      {kardex && !loading ? (
        <>
          <KardexSummary k={kardex} />
          <KardexTable k={kardex} />
          {kardex.estimatedRows ? (
            <p className="text-muted-foreground text-xs">
              * {kardex.estimatedRows} movimientos sin costo propio
              (devoluciones, reingresos, ajustes o stock inicial): se valuaron
              al costo del stock en ese momento.
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
