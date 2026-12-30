"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { getDevelopmentAction } from "@/modules/commercial-ai/actions/collections.actions";
import type {
  CoverageRow,
  DevMonth,
  PenetrationRow,
  ProductivityRow,
} from "@/modules/commercial-ai/reports/development";
import type { DevelopmentData } from "@/modules/commercial-ai/reports/development.service";
import { formatDate, SectionCard, useCommercialAi } from "../shared";
import { money, pct, Stat } from "./collections-parts";

/* Desarrollo comercial: retención, nuevos / perdidos / recuperados,
 * cobertura, distribución del portfolio y productividad. */

const ALL = "__todos__";
const SKELETONS = ["a", "b", "c", "d", "e", "f", "g", "h"];
const MONTH_SHORT = new Intl.DateTimeFormat("es-AR", {
  month: "short",
  timeZone: "UTC",
});
const monthLabel = (m: string) =>
  MONTH_SHORT.format(new Date(`${m}-15T00:00:00Z`)).replace(".", "");
const num = (v: number | null, digits = 0) =>
  v === null
    ? "—"
    : v.toLocaleString("es-AR", { maximumFractionDigits: digits });

function Switch<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { key: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-md bg-muted p-0.5">
      {options.map((o) => (
        <button
          className={cn(
            "rounded px-2 py-1 text-xs",
            value === o.key ? "bg-background font-medium shadow-sm" : ""
          )}
          key={o.key}
          onClick={() => onChange(o.key)}
          type="button"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function CustomersChart({ months }: { months: DevMonth[] }) {
  const data = months.map((m) => ({
    mes: monthLabel(m.month),
    nuevos: m.nuevos,
    recuperados: m.recuperados,
    perdidos: -m.perdidos,
    retencion: m.retencion === null ? null : Math.round(m.retencion * 100),
  }));
  return (
    <div className="h-72 px-2 pb-3">
      <ResponsiveContainer height="100%" width="100%">
        <ComposedChart data={data} margin={{ top: 10, right: 10, left: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="mes" fontSize={12} tickLine={false} />
          <YAxis fontSize={11} tickLine={false} width={36} yAxisId="c" />
          <YAxis
            domain={[0, 100]}
            fontSize={11}
            orientation="right"
            tickFormatter={(v) => `${v}%`}
            tickLine={false}
            width={40}
            yAxisId="p"
          />
          <Tooltip
            formatter={(value, name) => {
              if (name === "Retención") {
                return [`${value}%`, name];
              }
              return [Math.abs(Number(value)), name];
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar
            dataKey="nuevos"
            fill="#0ea5a4"
            name="Nuevos"
            stackId="a"
            yAxisId="c"
          />
          <Bar
            dataKey="recuperados"
            fill="#6366f1"
            name="Recuperados"
            stackId="a"
            yAxisId="c"
          />
          <Bar
            dataKey="perdidos"
            fill="#e11d48"
            fillOpacity={0.7}
            name="Dejaron de comprar"
            yAxisId="c"
          />
          <Line
            dataKey="retencion"
            dot={{ r: 3 }}
            name="Retención"
            stroke="var(--foreground)"
            strokeWidth={2}
            type="monotone"
            yAxisId="p"
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function Bars({
  rows,
  label,
  activos,
}: {
  rows: PenetrationRow[];
  label: string;
  activos: number;
}) {
  if (!rows.length) {
    return (
      <p className="px-4 pb-4 text-muted-foreground text-sm">Sin datos.</p>
    );
  }
  return (
    <div className="max-h-[420px] overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-muted text-muted-foreground text-xs">
          <tr>
            <th className="px-3 py-2 text-left font-medium">{label}</th>
            <th className="px-3 py-2 text-left font-medium">
              Clientes que lo compran (de {activos})
            </th>
            <th className="px-3 py-2 text-right font-medium">Productos</th>
            <th className="px-3 py-2 text-right font-medium">
              Vendido 90 días
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr className="border-t" key={r.key}>
              <td className="px-3 py-2">{r.key}</td>
              <td className="px-3 py-2">
                <div className="flex items-center gap-2 whitespace-nowrap">
                  <div className="h-2 w-24 shrink-0 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-teal-500"
                      style={{
                        width: `${Math.round((r.penetracion ?? 0) * 100)}%`,
                      }}
                    />
                  </div>
                  <span className="tabular-nums">
                    {pct(r.penetracion)} · {r.clientes}
                  </span>
                </div>
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {r.productos}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {money(r.importe)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CoverageTable({
  rows,
  label,
}: {
  rows: CoverageRow[];
  label: string;
}) {
  return (
    <div className="max-h-[360px] overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-muted text-muted-foreground text-xs">
          <tr>
            <th className="px-3 py-2 text-left font-medium">{label}</th>
            <th className="px-3 py-2 text-right font-medium">Cartera</th>
            <th className="px-3 py-2 text-right font-medium">
              Compraron (90 días)
            </th>
            <th className="px-3 py-2 text-right font-medium">Cobertura</th>
            <th className="px-3 py-2 text-right font-medium">Venta 90 días</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr className="border-t" key={r.key}>
              <td className="px-3 py-2">{r.key}</td>
              <td className="px-3 py-2 text-right tabular-nums">{r.cartera}</td>
              <td className="px-3 py-2 text-right tabular-nums">{r.activos}</td>
              <td
                className={cn(
                  "px-3 py-2 text-right tabular-nums",
                  (r.cobertura ?? 0) < 0.5 && "text-rose-700 dark:text-rose-400"
                )}
              >
                {pct(r.cobertura)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {money(r.venta)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ProductivityTable({
  rows,
  label,
  withActions,
}: {
  rows: ProductivityRow[];
  label: string;
  withActions: boolean;
}) {
  return (
    <div className="max-h-[420px] overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-muted text-muted-foreground text-xs">
          <tr>
            <th className="px-3 py-2 text-left font-medium">{label}</th>
            <th className="px-3 py-2 text-right font-medium">Venta neta</th>
            <th className="px-3 py-2 text-right font-medium">
              Clientes que compraron
            </th>
            <th className="px-3 py-2 text-right font-medium">
              Cobertura de cartera
            </th>
            <th className="px-3 py-2 text-right font-medium">
              Venta por cliente
            </th>
            <th className="px-3 py-2 text-right font-medium">Ticket</th>
            {withActions ? (
              <>
                <th className="px-3 py-2 text-right font-medium">Acciones</th>
                <th className="px-3 py-2 text-right font-medium">
                  Venta por acción
                </th>
              </>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr className="border-t" key={r.key}>
              <td className="px-3 py-2">{r.key}</td>
              <td className="px-3 py-2 text-right tabular-nums">
                {money(r.venta)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {r.clientes}{" "}
                <span className="text-muted-foreground">/ {r.cartera}</span>
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {pct(r.cobertura)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {r.ventaPorCliente === null ? "—" : money(r.ventaPorCliente)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {r.ticket === null ? "—" : money(r.ticket)}
              </td>
              {withActions ? (
                <>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {r.acciones}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {r.ventaPorAccion === null ? "—" : money(r.ventaPorAccion)}
                  </td>
                </>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Dist = "marca" | "categoria" | "proveedor";
type Cover = "zona" | "vendedor";
type Prod = "mes" | "90" | "zona";

export function DevelopmentView() {
  const { snapshot, openCustomer, isManager } = useCommercialAi();
  const orgSlug = snapshot.orgSlug;
  const [data, setData] = useState<DevelopmentData | null>(null);
  const [seller, setSeller] = useState(ALL);
  const [dist, setDist] = useState<Dist>("marca");
  const [cover, setCover] = useState<Cover>("zona");
  const [prod, setProd] = useState<Prod>("mes");

  const load = useCallback(async () => {
    const res = await getDevelopmentAction(orgSlug, {
      sellerId: seller === ALL ? null : seller,
    });
    if (res.success) {
      setData(res.data);
    } else {
      toast.error(res.error);
    }
  }, [orgSlug, seller]);

  useEffect(() => {
    load();
  }, [load]);

  if (!data) {
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {SKELETONS.map((k) => (
          <Skeleton className="h-24" key={k} />
        ))}
      </div>
    );
  }

  const r = data.retention;
  const current = data.months.at(-1);
  const year = data.months.slice(-12);
  const yearSale = year.reduce((t, m) => t + m.venta, 0);
  const distRows = {
    marca: data.brands,
    categoria: data.categories,
    proveedor: data.suppliers,
  }[dist];
  const prodRows = {
    mes: data.sellersMonth,
    "90": data.sellers90,
    zona: data.zones90,
  }[prod];

  return (
    <div className="space-y-4">
      {isManager ? (
        <Select onValueChange={setSeller} value={seller}>
          <SelectTrigger className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos los vendedores</SelectItem>
            {snapshot.sellers.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
      {data.notes.map((n) => (
        <p className="text-muted-foreground text-sm" key={n}>
          {n}
        </p>
      ))}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Retención de clientes"
          note={`${r.retenidos} de ${r.activosPrevios} siguieron comprando (90 días vs. los 90 anteriores)`}
          tone={(r.retencion ?? 1) < 0.8 ? "bad" : "good"}
          value={pct(r.retencion)}
        />
        <Stat
          label="Puntos de venta activos"
          note={`compraron en los últimos 90 días · cartera ${data.cartera}`}
          value={num(r.activos90)}
        />
        <Stat
          label="Nuevos / recuperados"
          note="últimos 90 días"
          value={`${r.nuevos90} / ${r.recuperados90}`}
        />
        <Stat
          label="Dejaron de comprar"
          note={`compraban ${money(r.ventaPerdida)} en los 90 días anteriores`}
          tone={r.perdidos ? "bad" : null}
          value={num(r.perdidos)}
        />
        <Stat
          label="Activos este mes"
          note={`${current?.nuevos ?? 0} nuevos · ${current?.recuperados ?? 0} recuperados`}
          value={num(current?.activos ?? 0)}
        />
        <Stat
          label="Productos por cliente"
          note="productos distintos que compra cada cliente (90 días)"
          value={num(data.skusPorCliente, 1)}
        />
        <Stat
          label="Venta de 12 meses"
          note={`este mes ${money(current?.venta ?? 0)}`}
          value={money(yearSale)}
        />
        <Stat
          label="Venta por cliente activo"
          note="últimos 90 días"
          value={
            r.activos90
              ? money(
                  data.sellers90.reduce((t, x) => t + x.venta, 0) / r.activos90
                )
              : "—"
          }
        />
      </div>

      <SectionCard
        description="Nuevos, recuperados y los que dejaron de comprar cada mes, con la retención"
        title="Evolución de la cartera"
      >
        <CustomersChart months={data.months} />
      </SectionCard>

      <div className="grid gap-4 2xl:grid-cols-2">
        <SectionCard
          description="Qué % de los clientes activos compra cada uno"
          right={
            <Switch
              onChange={setDist}
              options={[
                { key: "marca", label: "Marca" },
                { key: "categoria", label: "Categoría" },
                { key: "proveedor", label: "Proveedor" },
              ]}
              value={dist}
            />
          }
          title="Distribución del portfolio"
        >
          <Bars
            activos={data.activos90}
            label={
              {
                marca: "Marca",
                categoria: "Categoría",
                proveedor: "Proveedor",
              }[dist]
            }
            rows={distRows}
          />
        </SectionCard>
        <SectionCard
          description="Clientes de la cartera que compraron en 90 días"
          right={
            <Switch
              onChange={setCover}
              options={[
                { key: "zona", label: "Zona" },
                { key: "vendedor", label: "Vendedor" },
              ]}
              value={cover}
            />
          }
          title="Cobertura territorial"
        >
          <CoverageTable
            label={cover === "zona" ? "Zona" : "Vendedor"}
            rows={
              cover === "zona" ? data.coverageByZone : data.coverageBySeller
            }
          />
        </SectionCard>
      </div>

      <SectionCard
        right={
          <Switch
            onChange={setProd}
            options={[
              { key: "mes", label: "Vendedor · este mes" },
              { key: "90", label: "Vendedor · 90 días" },
              { key: "zona", label: "Zona · 90 días" },
            ]}
            value={prod}
          />
        }
        title="Productividad"
      >
        <ProductivityTable
          label={prod === "zona" ? "Zona" : "Vendedor"}
          rows={prodRows}
          withActions={prod !== "zona"}
        />
      </SectionCard>

      <SectionCard
        description="Compraban en los 90 días anteriores y en los últimos 90 no: a recuperar"
        title="Clientes perdidos"
      >
        {r.lost.length ? (
          <div className="max-h-[400px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted text-muted-foreground text-xs">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Cliente</th>
                  <th className="px-3 py-2 text-left font-medium">Vendedor</th>
                  <th className="px-3 py-2 text-left font-medium">Zona</th>
                  <th className="px-3 py-2 text-left font-medium">
                    Última compra
                  </th>
                  <th className="px-3 py-2 text-right font-medium">
                    Compraba (90 días)
                  </th>
                </tr>
              </thead>
              <tbody>
                {r.lost.map((l) => (
                  <tr className="border-t" key={l.customerId}>
                    <td className="px-3 py-2">
                      <button
                        className="text-left hover:underline"
                        onClick={() => openCustomer(l.customerId)}
                        type="button"
                      >
                        {l.cliente}
                      </button>
                    </td>
                    <td className="px-3 py-2">{l.vendedor}</td>
                    <td className="px-3 py-2">{l.zona}</td>
                    <td className="px-3 py-2">{formatDate(l.ultimaCompra)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {money(l.ventaAnterior)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-4 pb-4 text-muted-foreground text-sm">
            No se perdió ningún cliente. 🎉
          </p>
        )}
      </SectionCard>
    </div>
  );
}
