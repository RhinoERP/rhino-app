"use client";

import { FilePdfIcon, FileXlsIcon } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { MarginDimension, MarginRow } from "@/modules/costs/costs";
import type { CostsOverview } from "@/modules/costs/costs.actions";
import {
  downloadExcel,
  downloadPdf,
  type ExportDoc,
  MONEY_FMT,
  MONEY2_FMT,
  NUM_FMT,
  PCT_FMT,
} from "./costs-export";
import {
  marginTone,
  money,
  moneyCents,
  num,
  type Range,
  share,
} from "./costs-format";
import { AlertCard, GroupBars, Tile } from "./costs-parts";

const METHOD = { PPP: "promedio ponderado", PEPS: "PEPS" } as const;

function ExportButtons({ build }: { build: () => ExportDoc }) {
  return (
    <div className="flex gap-2">
      <Button onClick={() => downloadExcel(build())} variant="outline">
        <FileXlsIcon /> Excel
      </Button>
      <Button
        onClick={() =>
          downloadPdf(build()).catch(() => toast.error("No pude armar el PDF."))
        }
        variant="outline"
      >
        <FilePdfIcon /> PDF
      </Button>
    </div>
  );
}

// ─── Valorización ──────────────────────────────────────────────────────────

export function ValuationTab({
  overview,
  orgName,
  warehouses,
  warehouseId,
  onWarehouse,
  asOf,
  onAsOf,
}: {
  overview: CostsOverview;
  orgName: string;
  warehouses: { id: string; name: string }[];
  warehouseId: string | null;
  onWarehouse: (id: string | null) => void;
  asOf: string;
  onAsOf: (day: string) => void;
}) {
  const v = overview.valuation;
  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? v.rows.filter(
          (r) =>
            r.product.toLowerCase().includes(q) ||
            (r.sku ?? "").toLowerCase().includes(q)
        )
      : v.rows;
    return list.slice(0, 200);
  }, [v.rows, query]);
  const warehouseName = warehouses.find((w) => w.id === warehouseId)?.name;

  const build = (): ExportDoc => ({
    title: "Valorización de stock",
    subtitle: `Al ${asOf} · ${warehouseName ?? "todos los depósitos"} · ${METHOD[overview.method]}`,
    orgName,
    file: `valorizacion-stock-${asOf}`,
    tiles: [
      ["Valor del stock", money(v.total.value)],
      ["Productos con stock", num(v.total.products)],
      ["Unidades", num(v.total.qty)],
    ],
    tables: [
      {
        name: "Por producto",
        head: [
          "Producto",
          "Código",
          "Categoría",
          "Proveedor",
          "Cantidad",
          "Costo unit.",
          "Valor",
          "Costo de lista",
          "Costo reposición",
          "Valor a reposición",
        ],
        widths: [3, 1.2, 1.6, 1.6, 1, 1.2, 1.3, 1.2, 1.2, 1.3],
        formats: {
          4: NUM_FMT,
          5: MONEY2_FMT,
          6: MONEY_FMT,
          7: MONEY2_FMT,
          8: MONEY2_FMT,
          9: MONEY_FMT,
        },
        rows: v.rows.map((r) => [
          r.product,
          r.sku,
          r.category,
          r.supplier,
          r.qty,
          Math.round(r.unitCost * 100) / 100,
          Math.round(r.value),
          r.listCost,
          r.replacementCost,
          Math.round(r.qty * (r.replacementCost ?? r.unitCost)),
        ]),
      },
      {
        name: "Por categoría",
        head: ["Categoría", "Cantidad", "Valor", "% del total"],
        formats: { 1: NUM_FMT, 2: MONEY_FMT, 3: PCT_FMT },
        rows: v.byCategory.map((g) => [
          g.key,
          g.qty,
          Math.round(g.value),
          g.share,
        ]),
      },
      {
        name: "Por proveedor",
        head: ["Proveedor", "Cantidad", "Valor", "% del total"],
        formats: { 1: NUM_FMT, 2: MONEY_FMT, 3: PCT_FMT },
        rows: v.bySupplier.map((g) => [
          g.key,
          g.qty,
          Math.round(g.value),
          g.share,
        ]),
      },
      {
        name: "Por depósito",
        head: ["Depósito", "Cantidad", "Valor", "% del total"],
        formats: { 1: NUM_FMT, 2: MONEY_FMT, 3: PCT_FMT },
        rows: v.byWarehouse.map((g) => [
          g.key,
          g.qty,
          Math.round(g.value),
          g.share,
        ]),
      },
    ],
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 text-sm">
          Stock al
          <Input
            aria-label="Stock al"
            className="w-40"
            onChange={(e) => e.target.value && onAsOf(e.target.value)}
            type="date"
            value={asOf}
          />
        </div>
        <select
          aria-label="Depósito"
          className="h-9 rounded-md border bg-background px-2 text-sm"
          onChange={(e) => onWarehouse(e.target.value || null)}
          value={warehouseId ?? ""}
        >
          <option value="">Todos los depósitos</option>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
        <div className="ml-auto">
          <ExportButtons build={build} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Tile
          label="Valor del stock"
          note={`Costo ${METHOD[overview.method]}`}
          value={money(v.total.value)}
        />
        <Tile
          label="A costo de reposición"
          note={`${v.total.replacementValue >= v.total.value ? "+" : ""}${money(v.total.replacementValue - v.total.value)} contra el Kardex`}
          value={money(v.total.replacementValue)}
        />
        <Tile
          label="Productos con stock"
          note={`${num(v.total.qty)} unidades y kilos`}
          value={num(v.total.products)}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <GroupBars rows={v.byCategory} title="Por categoría" />
        <GroupBars rows={v.bySupplier} title="Por proveedor" />
        <GroupBars rows={v.byWarehouse} title="Por depósito" />
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium text-sm">
          Por producto (de mayor a menor valor)
        </p>
        <Input
          className="max-w-xs"
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filtrar producto"
          value={query}
        />
      </div>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-muted-foreground text-xs">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Producto</th>
              <th className="px-3 py-2 text-left font-medium">Categoría</th>
              <th className="px-3 py-2 text-right font-medium">Cantidad</th>
              <th className="px-3 py-2 text-right font-medium">Costo unit.</th>
              <th className="px-3 py-2 text-right font-medium">Valor</th>
              <th className="px-3 py-2 text-right font-medium">Reposición</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr className="border-t" key={r.productId}>
                <td className="px-3 py-2">
                  {r.product}
                  {r.sku ? (
                    <span className="ml-2 text-muted-foreground text-xs">
                      {r.sku}
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2 text-muted-foreground">
                  {r.category}
                </td>
                <td
                  className={cn(
                    "px-3 py-2 text-right tabular-nums",
                    r.qty < 0 ? "text-rose-700" : ""
                  )}
                >
                  {num(r.qty)} {r.unit}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {moneyCents(r.unitCost)}
                </td>
                <td className="px-3 py-2 text-right font-medium tabular-nums">
                  {money(r.value)}
                </td>
                <td className="px-3 py-2 text-right text-muted-foreground tabular-nums">
                  {r.replacementCost === null
                    ? "—"
                    : moneyCents(r.replacementCost)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {v.rows.length > rows.length && !query ? (
        <p className="text-muted-foreground text-xs">
          Se muestran los 200 de mayor valor; el Excel y el PDF traen los{" "}
          {num(v.rows.length)}.
        </p>
      ) : null}
    </div>
  );
}

// ─── Costo de lo vendido y margen ──────────────────────────────────────────

const DIMENSIONS: {
  key: MarginDimension;
  label: string;
  field: keyof CostsOverview["margin"];
}[] = [
  { key: "product", label: "Producto", field: "byProduct" },
  { key: "category", label: "Categoría", field: "byCategory" },
  { key: "customer", label: "Cliente", field: "byCustomer" },
  { key: "seller", label: "Vendedor", field: "bySeller" },
  { key: "channel", label: "Canal", field: "byChannel" },
  { key: "brand", label: "Marca", field: "byBrand" },
  { key: "supplier", label: "Proveedor", field: "bySupplier" },
];

function marginTable(name: string, rows: MarginRow[]) {
  return {
    name,
    head: [
      name,
      "Cantidad",
      "Venta neta",
      "Costo",
      "Margen",
      "Margen %",
      "Margen a reposición %",
      "Venta sin costo",
      "Notas de crédito",
      "Impuestos",
      "Rentabilidad económica %",
      "Costo financiero",
      "Rentabilidad ajustada %",
    ],
    widths: [3, 1, 1.3, 1.3, 1.3, 1, 1.2, 1.3, 1.2, 1.2, 1.2, 1.2, 1.2],
    formats: {
      1: NUM_FMT,
      2: MONEY_FMT,
      3: MONEY_FMT,
      4: MONEY_FMT,
      5: PCT_FMT,
      6: PCT_FMT,
      7: MONEY_FMT,
      8: MONEY_FMT,
      9: MONEY_FMT,
      10: PCT_FMT,
      11: MONEY_FMT,
      12: PCT_FMT,
    },
    rows: rows.map((r) => [
      r.key,
      r.qty,
      Math.round(r.amount),
      Math.round(r.cost),
      Math.round(r.margin),
      r.marginPct,
      r.replacementMarginPct,
      Math.round(r.uncostedAmount),
      Math.round(r.creditNotes),
      Math.round(r.taxes),
      r.economicPct,
      Math.round(r.financial),
      r.adjustedPct,
    ]),
  };
}

export function MarginTab({
  overview,
  orgName,
  range,
}: {
  overview: CostsOverview;
  orgName: string;
  range: Range;
}) {
  const m = overview.margin;
  const [dim, setDim] = useState<MarginDimension>("product");
  const current = DIMENSIONS.find((d) => d.key === dim) ?? DIMENSIONS[0];
  const rows = m[current.field] as MarginRow[];

  const build = (): ExportDoc => ({
    title: "Costo de lo vendido y margen",
    subtitle: `Del ${range.from} al ${range.to} · costo ${METHOD[overview.method]}`,
    orgName,
    file: `costo-vendido-margen-${range.from}-${range.to}`,
    tiles: [
      ["Venta neta", money(m.total.amount)],
      ["Costo de lo vendido", money(m.total.cost)],
      ["Margen bruto", money(m.total.margin)],
      ["Margen %", share(m.total.marginPct)],
      ["Margen a reposición", share(m.total.replacementMarginPct)],
      ["Notas de crédito comerciales", money(m.total.creditNotes)],
      ["Impuestos sobre la venta", money(m.total.taxes)],
      ["Rentabilidad económica", share(m.total.economicPct)],
      ["Costo financiero", money(m.total.financial)],
      ["Rentabilidad ajustada por financiación", share(m.total.adjustedPct)],
    ],
    tables: DIMENSIONS.map((d) =>
      marginTable(d.label, m[d.field] as MarginRow[])
    ),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-lg border p-1">
          {DIMENSIONS.map((d) => (
            <button
              className={cn(
                "rounded-md px-3 py-1 text-sm",
                d.key === dim
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-muted"
              )}
              key={d.key}
              onClick={() => setDim(d.key)}
              type="button"
            >
              {d.label}
            </button>
          ))}
        </div>
        <div className="ml-auto">
          <ExportButtons build={build} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile
          label="Venta neta"
          note="sin impuestos, con costo conocido"
          value={money(m.total.amount)}
        />
        <Tile
          label="Costo de lo vendido"
          note={`a costo ${METHOD[overview.method]}`}
          value={money(m.total.cost)}
        />
        <Tile
          label="Margen bruto"
          tone={m.total.margin < 0 ? "text-rose-700" : ""}
          value={money(m.total.margin)}
        />
        <Tile
          label="Margen %"
          note={`a reposición: ${share(m.total.replacementMarginPct)}`}
          tone={marginTone(m.total.marginPct)}
          value={share(m.total.marginPct)}
        />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile
          label="Notas de crédito comerciales"
          note="bonificaciones y ajustes, sin devoluciones"
          tone={m.total.creditNotes < 0 ? "text-rose-700" : ""}
          value={money(m.total.creditNotes)}
        />
        <Tile
          label="Rentabilidad económica"
          note={`margen − Ingresos Brutos e imp. al cheque (${money(m.total.taxes)})`}
          tone={marginTone(m.total.economicPct)}
          value={`${money(m.total.economic)} · ${share(m.total.economicPct)}`}
        />
        <Tile
          label="Costo financiero de los plazos"
          note="días de cobro a clientes − días de pago a proveedores"
          tone={m.total.financial > 0 ? "text-rose-700" : "text-emerald-700"}
          value={money(m.total.financial)}
        />
        <Tile
          label="Rentabilidad ajustada por financiación"
          note="económica − costo financiero"
          tone={marginTone(m.total.adjustedPct)}
          value={`${money(m.total.adjusted)} · ${share(m.total.adjustedPct)}`}
        />
      </div>
      {m.total.taxes === 0 && m.total.financial === 0 ? (
        <p className="text-muted-foreground text-xs">
          Cargá Ingresos Brutos, impuesto al cheque y la tasa de referencia en
          Configuración para ver la rentabilidad económica y la ajustada.
        </p>
      ) : null}
      {m.total.uncostedAmount > 0 ? (
        <p className="text-muted-foreground text-xs">
          {money(m.total.uncostedAmount)} vendidos en productos sin costo
          conocido no entran en el margen.
        </p>
      ) : null}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-muted-foreground text-xs">
            <tr>
              <th className="px-3 py-2 text-left font-medium">
                {current.label}
              </th>
              <th className="px-3 py-2 text-right font-medium">Cantidad</th>
              <th className="px-3 py-2 text-right font-medium">Venta neta</th>
              <th className="px-3 py-2 text-right font-medium">Costo</th>
              <th className="px-3 py-2 text-right font-medium">Margen</th>
              <th className="px-3 py-2 text-right font-medium">Margen %</th>
              <th className="px-3 py-2 text-right font-medium">A reposición</th>
              <th className="px-3 py-2 text-right font-medium">NC</th>
              <th className="px-3 py-2 text-right font-medium">
                Rent. económica
              </th>
              <th className="px-3 py-2 text-right font-medium">Financiero</th>
              <th className="px-3 py-2 text-right font-medium">
                Rent. ajustada
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 200).map((r) => (
              <tr className="border-t" key={r.key}>
                <td className="px-3 py-2">{r.key}</td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {num(r.qty)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {money(r.amount)}
                  {r.uncostedAmount > 0 ? (
                    <span className="block text-muted-foreground text-xs">
                      +{money(r.uncostedAmount)} sin costo
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {money(r.cost)}
                </td>
                <td
                  className={cn(
                    "px-3 py-2 text-right tabular-nums",
                    r.margin < 0 ? "text-rose-700 dark:text-rose-400" : ""
                  )}
                >
                  {money(r.margin)}
                </td>
                <td
                  className={cn(
                    "px-3 py-2 text-right tabular-nums",
                    marginTone(r.marginPct)
                  )}
                >
                  {share(r.marginPct)}
                </td>
                <td
                  className={cn(
                    "px-3 py-2 text-right tabular-nums",
                    marginTone(r.replacementMarginPct)
                  )}
                >
                  {share(r.replacementMarginPct)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {r.creditNotes ? money(r.creditNotes) : "—"}
                </td>
                <td
                  className={cn(
                    "px-3 py-2 text-right tabular-nums",
                    marginTone(r.economicPct)
                  )}
                >
                  {share(r.economicPct)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {money(r.financial)}
                </td>
                <td
                  className={cn(
                    "px-3 py-2 text-right tabular-nums",
                    marginTone(r.adjustedPct)
                  )}
                >
                  {share(r.adjustedPct)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Alertas ───────────────────────────────────────────────────────────────

export function AlertsTab({ overview }: { overview: CostsOverview }) {
  if (!overview.alerts.length) {
    return (
      <p className="rounded-xl border p-8 text-center text-muted-foreground text-sm">
        No hay alertas de costo para el período.
      </p>
    );
  }
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {overview.alerts.map((a) => (
        <AlertCard alert={a} key={a.id} />
      ))}
    </div>
  );
}
