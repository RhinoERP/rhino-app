/*
 * Desarrollo comercial: retención, clientes nuevos / perdidos / recuperados,
 * cobertura territorial, distribución del portfolio y productividad.
 * Puro (sin base de datos) para poder testearlo.
 */

import type { FactRow } from "./aggregate";
import { addDays, lastMonths } from "./collections";

const s = (v: unknown) => (v == null ? "" : String(v));
const n = (v: unknown) => Number(v) || 0;

export type DevMonth = {
  month: string;
  activos: number;
  nuevos: number;
  recuperados: number;
  perdidos: number;
  /** % de los activos del mes anterior que volvieron a comprar. */
  retencion: number | null;
  venta: number;
};

/** Mes a mes: activos, nuevos, recuperados, perdidos y retención. */
function monthIndex(sales: FactRow[]) {
  const byMonth = new Map<string, Set<string>>();
  const venta = new Map<string, number>();
  for (const r of sales) {
    const m = s(r.fecha).slice(0, 7);
    const c = s(r.cliente_id);
    if (!(m && c)) {
      continue;
    }
    const set = byMonth.get(m) ?? new Set<string>();
    set.add(c);
    byMonth.set(m, set);
    venta.set(m, (venta.get(m) ?? 0) + n(r.neto));
  }
  return { byMonth, venta };
}

function splitMonth(cur: Set<string>, prev: Set<string>, seen: Set<string>) {
  let nuevos = 0;
  let recuperados = 0;
  let retenidos = 0;
  for (const c of cur) {
    if (prev.has(c)) {
      retenidos += 1;
    } else if (seen.has(c)) {
      recuperados += 1;
    } else {
      nuevos += 1;
    }
  }
  return { nuevos, recuperados, retenidos };
}

export function monthlyCustomers(
  sales: FactRow[],
  today: string,
  months = 12
): DevMonth[] {
  const { byMonth, venta } = monthIndex(sales);
  const all = lastMonths(today, months + 1);
  const seen = new Set<string>(byMonth.get(all[0]) ?? []);
  const out: DevMonth[] = [];
  for (let i = 1; i < all.length; i++) {
    const prev = byMonth.get(all[i - 1]) ?? new Set<string>();
    const cur = byMonth.get(all[i]) ?? new Set<string>();
    const { nuevos, recuperados, retenidos } = splitMonth(cur, prev, seen);
    for (const c of cur) {
      seen.add(c);
    }
    out.push({
      month: all[i],
      activos: cur.size,
      nuevos,
      recuperados,
      perdidos: [...prev].filter((c) => !cur.has(c)).length,
      retencion: prev.size ? retenidos / prev.size : null,
      venta: venta.get(all[i]) ?? 0,
    });
  }
  return out;
}

type Window = { from: string; to: string };

function customersIn(sales: FactRow[], w: Window): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of sales) {
    const d = s(r.fecha);
    const c = s(r.cliente_id);
    if (c && d >= w.from && d <= w.to) {
      map.set(c, (map.get(c) ?? 0) + n(r.neto));
    }
  }
  return map;
}

export type LostCustomer = {
  customerId: string;
  cliente: string;
  vendedor: string;
  zona: string;
  ultimaCompra: string;
  ventaAnterior: number;
};

export type RetentionSummary = {
  /** Clientes de los 90 días anteriores que compraron en los últimos 90. */
  retencion: number | null;
  activos90: number;
  activosPrevios: number;
  retenidos: number;
  perdidos: number;
  nuevos90: number;
  recuperados90: number;
  ventaPerdida: number;
  lost: LostCustomer[];
};

function customerInfo(sales: FactRow[]) {
  const info = new Map<string, FactRow>();
  const last = new Map<string, string>();
  for (const r of sales) {
    const c = s(r.cliente_id);
    info.set(c, r);
    if (s(r.fecha) > (last.get(c) ?? "")) {
      last.set(c, s(r.fecha));
    }
  }
  return { info, last };
}

function newcomers(
  now: Map<string, number>,
  before: Map<string, number>,
  older: Map<string, number>
) {
  let nuevos90 = 0;
  let recuperados90 = 0;
  for (const c of now.keys()) {
    if (before.has(c)) {
      continue;
    }
    if (older.has(c)) {
      recuperados90 += 1;
    } else {
      nuevos90 += 1;
    }
  }
  return { nuevos90, recuperados90 };
}

export function retentionSummary(
  sales: FactRow[],
  today: string
): RetentionSummary {
  const recent = { from: addDays(today, -89), to: today };
  const previous = { from: addDays(today, -179), to: addDays(today, -90) };
  const now = customersIn(sales, recent);
  const before = customersIn(sales, previous);
  const older = customersIn(sales, {
    from: "0000-01-01",
    to: addDays(today, -180),
  });
  const { info, last } = customerInfo(sales);
  let retenidos = 0;
  const lost: LostCustomer[] = [];
  for (const [c, v] of before) {
    if (now.has(c)) {
      retenidos += 1;
      continue;
    }
    const r = info.get(c);
    lost.push({
      customerId: c,
      cliente: s(r?.cliente) || "Cliente",
      vendedor: s(r?.vendedor) || "Sin asignar",
      zona: s(r?.localidad) || "Sin zona",
      ultimaCompra: last.get(c) ?? "",
      ventaAnterior: v,
    });
  }
  const { nuevos90, recuperados90 } = newcomers(now, before, older);
  lost.sort((a, b) => b.ventaAnterior - a.ventaAnterior);
  return {
    retencion: before.size ? retenidos / before.size : null,
    activos90: now.size,
    activosPrevios: before.size,
    retenidos,
    perdidos: lost.length,
    nuevos90,
    recuperados90,
    ventaPerdida: lost.reduce((t, l) => t + l.ventaAnterior, 0),
    lost: lost.slice(0, 50),
  };
}

export type CoverageRow = {
  key: string;
  cartera: number;
  activos: number;
  cobertura: number | null;
  venta: number;
};

/** Cobertura: clientes de la cartera que compraron en los últimos 90 días. */
export function coverage(
  customers: FactRow[],
  sales: FactRow[],
  today: string,
  field: "localidad" | "vendedor"
): CoverageRow[] {
  const active = customersIn(sales, { from: addDays(today, -89), to: today });
  const map = new Map<string, CoverageRow>();
  const label = (r: FactRow) =>
    s(r[field]) || (field === "localidad" ? "Sin zona" : "Sin asignar");
  for (const c of customers) {
    const key = label(c);
    const row = map.get(key) ?? {
      key,
      cartera: 0,
      activos: 0,
      cobertura: null,
      venta: 0,
    };
    row.cartera += 1;
    const v = active.get(s(c.cliente_id));
    if (v !== undefined) {
      row.activos += 1;
      row.venta += v;
    }
    map.set(key, row);
  }
  return [...map.values()]
    .map((r) => ({ ...r, cobertura: r.cartera ? r.activos / r.cartera : null }))
    .sort((a, b) => b.cartera - a.cartera);
}

export type PenetrationRow = {
  key: string;
  clientes: number;
  /** % de los clientes activos que lo compran (distribución numérica). */
  penetracion: number | null;
  importe: number;
  productos: number;
};

/** Distribución del portfolio por marca, categoría o proveedor. */
export function penetration(
  lines: FactRow[],
  field: "marca" | "categoria" | "proveedor"
): { rows: PenetrationRow[]; activos: number; skusPorCliente: number | null } {
  const activos = new Set<string>();
  const skus = new Map<string, Set<string>>();
  const map = new Map<
    string,
    { clientes: Set<string>; productos: Set<string>; importe: number }
  >();
  for (const r of lines) {
    const c = s(r.cliente_id);
    if (!c) {
      continue;
    }
    activos.add(c);
    const own = skus.get(c) ?? new Set<string>();
    own.add(s(r.producto_id) || s(r.producto));
    skus.set(c, own);
    const key = s(r[field]) || "Sin dato";
    const g = map.get(key) ?? {
      clientes: new Set<string>(),
      productos: new Set<string>(),
      importe: 0,
    };
    g.clientes.add(c);
    g.productos.add(s(r.producto_id) || s(r.producto));
    g.importe += n(r.importe);
    map.set(key, g);
  }
  const total = [...skus.values()].reduce((t, x) => t + x.size, 0);
  return {
    activos: activos.size,
    skusPorCliente: activos.size ? total / activos.size : null,
    rows: [...map.entries()]
      .map(([key, g]) => ({
        key,
        clientes: g.clientes.size,
        penetracion: activos.size ? g.clientes.size / activos.size : null,
        importe: g.importe,
        productos: g.productos.size,
      }))
      .sort((a, b) => b.importe - a.importe),
  };
}

export type ProductivityRow = {
  key: string;
  venta: number;
  ventas: number;
  clientes: number;
  cartera: number;
  cobertura: number | null;
  ventaPorCliente: number | null;
  ticket: number | null;
  acciones: number;
  ventaPorAccion: number | null;
};

/** Productividad por vendedor o zona en una ventana de fechas. */
export function productivity(input: {
  sales: FactRow[];
  customers: FactRow[];
  activity: FactRow[];
  from: string;
  to: string;
  field: "vendedor" | "localidad";
}): ProductivityRow[] {
  const { field } = input;
  const keyOf = (r: FactRow) =>
    s(r[field]) || (field === "localidad" ? "Sin zona" : "Sin asignar");
  const map = new Map<
    string,
    {
      venta: number;
      ventas: number;
      clientes: Set<string>;
      cartera: number;
      acciones: number;
    }
  >();
  const get = (key: string) => {
    const g = map.get(key) ?? {
      venta: 0,
      ventas: 0,
      clientes: new Set<string>(),
      cartera: 0,
      acciones: 0,
    };
    map.set(key, g);
    return g;
  };
  for (const r of input.sales) {
    const d = s(r.fecha);
    if (d < input.from || d > input.to) {
      continue;
    }
    const g = get(keyOf(r));
    g.venta += n(r.neto);
    g.ventas += 1;
    g.clientes.add(s(r.cliente_id));
  }
  for (const c of input.customers) {
    get(keyOf(c)).cartera += 1;
  }
  if (field === "vendedor") {
    for (const a of input.activity) {
      const d = s(a.fecha);
      if (d >= input.from && d <= input.to && map.has(keyOf(a))) {
        get(keyOf(a)).acciones += 1;
      }
    }
  }
  return [...map.entries()]
    .filter(([, g]) => g.venta > 0 || g.cartera > 0)
    .map(([key, g]) => ({
      key,
      venta: g.venta,
      ventas: g.ventas,
      clientes: g.clientes.size,
      cartera: g.cartera,
      cobertura: g.cartera ? Math.min(1, g.clientes.size / g.cartera) : null,
      ventaPorCliente: g.clientes.size ? g.venta / g.clientes.size : null,
      ticket: g.ventas ? g.venta / g.ventas : null,
      acciones: g.acciones,
      ventaPorAccion: g.acciones ? g.venta / g.acciones : null,
    }))
    .sort((a, b) => b.venta - a.venta);
}
