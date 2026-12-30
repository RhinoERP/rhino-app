/*
 * Costos: costo de compra, valorización, costo de lo vendido (CMV) y
 * alertas. Lógica pura y testeada; el Kardex está en kardex.ts.
 */

import type { CostMethod, KardexResult } from "./kardex";
import { DEFAULT_PROFIT_SETTINGS, type ProfitSettings } from "./profitability";

export type CostSettings = {
  method: CostMethod;
  /** Suma flete y gastos de la compra, repartidos por valor. */
  includeExtraCosts: boolean;
  /** Impuestos de la compra que no se recuperan y van al costo. */
  nonRecoverableTaxIds: string[];
  /** Al recibir una compra, el costo del producto pasa a ser el del Kardex. */
  autoUpdateCost: boolean;
  /** % de diferencia entre compras que dispara la alerta de salto. */
  costJumpPct: number;
  /** Impuestos sobre la venta y costo financiero (rentabilidad). */
  profit: ProfitSettings;
};

export const DEFAULT_COST_SETTINGS: CostSettings = {
  method: "PPP",
  includeExtraCosts: false,
  nonRecoverableTaxIds: [],
  autoUpdateCost: true,
  costJumpPct: 15,
  profit: DEFAULT_PROFIT_SETTINGS,
};

export const METHOD_LABELS: Record<CostMethod, string> = {
  PPP: "Promedio ponderado",
  PEPS: "PEPS (primero en entrar, primero en salir)",
};

const pct = (value: number | null | undefined) =>
  Math.min(Math.max(Number(value) || 0, 0), 100) / 100;

/** Precio neto de una línea de compra: con descuento de línea y global. */
export function netPurchaseCost(input: {
  unitCost: number;
  itemDiscountPct: number | null;
  globalDiscountPct: number | null;
}): number {
  return (
    (Number(input.unitCost) || 0) *
    (1 - pct(input.itemDiscountPct)) *
    (1 - pct(input.globalDiscountPct))
  );
}

/**
 * Costo unitario en pesos de lo recibido. `extraRatio` = gastos e impuestos
 * de la compra que se reparten por valor, sobre el neto total de la compra.
 * Devuelve null si la compra es en otra moneda y no hay cotización.
 */
export function purchaseUnitCost(input: {
  net: number;
  currency: string | null;
  exchangeRate: number | null;
  extraRatio: number;
  taxPerUnit: number;
}): number | null {
  const foreign = input.currency && input.currency !== "ARS";
  const rate = foreign ? Number(input.exchangeRate) || 0 : 1;
  if (rate <= 0) {
    return null;
  }
  return (
    input.net * rate * (1 + Math.max(input.extraRatio, 0)) +
    Math.max(input.taxPerUnit, 0) * rate
  );
}

// ─── Valorización ──────────────────────────────────────────────────────────

export type ValuationRow = {
  productId: string;
  product: string;
  sku: string | null;
  category: string;
  supplier: string;
  unit: string;
  qty: number;
  value: number;
  unitCost: number;
  listCost: number | null;
  /** Costo de reposición unitario (null = desconocido). */
  replacementCost: number | null;
};

export type GroupTotal = {
  key: string;
  qty: number;
  value: number;
  share: number;
};

export function groupValuation(
  rows: ValuationRow[],
  by: "category" | "supplier"
): GroupTotal[] {
  const map = new Map<string, { qty: number; value: number }>();
  for (const row of rows) {
    const key = row[by] || "Sin dato";
    const acc = map.get(key) ?? { qty: 0, value: 0 };
    acc.qty += row.qty;
    acc.value += row.value;
    map.set(key, acc);
  }
  const total = rows.reduce((s, r) => s + Math.max(r.value, 0), 0);
  return [...map.entries()]
    .map(([key, v]) => ({
      key,
      qty: v.qty,
      value: v.value,
      share: total > 0 ? v.value / total : 0,
    }))
    .sort((a, b) => b.value - a.value);
}

// ─── Costo de lo vendido y margen ──────────────────────────────────────────

export type SaleLine = {
  date: string;
  productId: string;
  product: string;
  category: string;
  customer: string;
  seller: string;
  channel: string;
  brand?: string;
  supplier?: string;
  qty: number;
  /** Neto vendido en pesos (negativo en notas de crédito). */
  amount: number;
  /** Nota de crédito comercial: resta venta y margen, sin costo. */
  creditNote?: boolean;
};

export type CostedLine = SaleLine & {
  unitCost: number | null;
  cost: number;
  margin: number;
  /** Costo de reponer lo vendido (si no se conoce, el del Kardex). */
  replacement: number;
  /** Ingresos Brutos + impuesto al cheque sobre la venta. */
  taxes?: number;
  /** Costo financiero de los plazos (cobro − pago a proveedores). */
  financial?: number;
};

export function costSales(
  lines: SaleLine[],
  lookups: Map<string, (day: string) => number | null>,
  replacement: Map<string, number | null> = new Map()
): CostedLine[] {
  return lines.map((line) => {
    if (line.creditNote) {
      return {
        ...line,
        unitCost: 0,
        cost: 0,
        margin: line.amount,
        replacement: 0,
      };
    }
    const unitCost =
      lookups.get(line.productId)?.(line.date.slice(0, 10)) ?? null;
    const cost = unitCost === null ? 0 : unitCost * line.qty;
    const repo = replacement.get(line.productId) ?? unitCost;
    return {
      ...line,
      unitCost,
      cost,
      margin: unitCost === null ? 0 : line.amount - cost,
      replacement: unitCost === null || repo === null ? 0 : repo * line.qty,
    };
  });
}

export type MarginRow = {
  key: string;
  qty: number;
  amount: number;
  cost: number;
  margin: number;
  marginPct: number | null;
  /** Ventas sin costo conocido (no entran al margen). */
  uncostedAmount: number;
  /** Lo que costaría reponer lo vendido hoy. */
  replacement: number;
  replacementMarginPct: number | null;
  /** Notas de crédito comerciales (negativo). */
  creditNotes: number;
  taxes: number;
  financial: number;
  /** Margen − impuestos sobre la venta. */
  economic: number;
  economicPct: number | null;
  /** Rentabilidad económica − costo financiero de los plazos. */
  adjusted: number;
  adjustedPct: number | null;
};

export type MarginDimension =
  | "product"
  | "category"
  | "customer"
  | "seller"
  | "channel"
  | "brand"
  | "supplier";

const EMPTY_MARGIN: Omit<MarginRow, "key"> = {
  qty: 0,
  amount: 0,
  cost: 0,
  margin: 0,
  marginPct: null,
  uncostedAmount: 0,
  replacement: 0,
  replacementMarginPct: null,
  creditNotes: 0,
  taxes: 0,
  financial: 0,
  economic: 0,
  economicPct: null,
  adjusted: 0,
  adjustedPct: null,
};

function addLine(acc: MarginRow, line: CostedLine) {
  acc.qty += line.qty;
  if (line.unitCost === null) {
    acc.uncostedAmount += line.amount;
    return;
  }
  acc.amount += line.amount;
  acc.cost += line.cost;
  acc.margin += line.margin;
  acc.replacement += line.replacement;
  acc.taxes += line.taxes ?? 0;
  acc.financial += line.financial ?? 0;
  if (line.creditNote) {
    acc.creditNotes += line.amount;
  }
}

export function marginBy(
  lines: CostedLine[],
  by: MarginDimension
): MarginRow[] {
  const map = new Map<string, MarginRow>();
  for (const line of lines) {
    const key = line[by] || "Sin dato";
    const acc = map.get(key) ?? { key, ...EMPTY_MARGIN };
    addLine(acc, line);
    map.set(key, acc);
  }
  return [...map.values()]
    .map((row) => ({
      ...row,
      marginPct: row.amount > 0 ? row.margin / row.amount : null,
      replacementMarginPct:
        row.amount > 0 ? (row.amount - row.replacement) / row.amount : null,
      economic: row.margin - row.taxes,
      economicPct:
        row.amount > 0 ? (row.margin - row.taxes) / row.amount : null,
      adjusted: row.margin - row.taxes - row.financial,
      adjustedPct:
        row.amount > 0
          ? (row.margin - row.taxes - row.financial) / row.amount
          : null,
    }))
    .sort(
      (a, b) => b.amount + b.uncostedAmount - (a.amount + a.uncostedAmount)
    );
}

export function marginTotals(lines: CostedLine[]): Omit<MarginRow, "key"> {
  const [row] = marginBy(
    lines.map((l) => ({ ...l, channel: "total" })),
    "channel"
  );
  return row ?? EMPTY_MARGIN;
}

// ─── Alertas ───────────────────────────────────────────────────────────────

export type CostAlert = {
  id: string;
  level: "urgente" | "revisar" | "info";
  title: string;
  detail: string;
  items: { label: string; value: string }[];
};

export type ProductCostState = {
  productId: string;
  product: string;
  qty: number;
  unitCost: number;
  listCost: number | null;
  listCurrency: string | null;
  /** Costo de reponer hoy (lista nueva o última compra). */
  replacement: number | null;
  kardex: KardexResult;
  /** Costos de compra en orden: fecha y costo unitario. */
  purchases: { date: string; cost: number }[];
};

const money = (n: number) =>
  `$ ${n.toLocaleString("es-AR", { maximumFractionDigits: 0 })}`;
const percent = (n: number) =>
  `${(n * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 })}%`;
const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;
const TOP = 8;

function belowCost(lines: CostedLine[]): CostAlert | null {
  const map = new Map<string, { count: number; loss: number }>();
  for (const l of lines) {
    if (l.unitCost !== null && l.qty > 0 && l.margin < 0) {
      const acc = map.get(l.product) ?? { count: 0, loss: 0 };
      acc.count += 1;
      acc.loss += -l.margin;
      map.set(l.product, acc);
    }
  }
  if (!map.size) {
    return null;
  }
  const rows = [...map.entries()].sort((a, b) => b[1].loss - a[1].loss);
  const loss = rows.reduce((s, [, v]) => s + v.loss, 0);
  return {
    id: "bajo-costo",
    level: "urgente",
    title: `${plural(rows.length, "producto vendido", "productos vendidos")} debajo del costo: ${money(loss)} perdidos`,
    detail:
      "Ventas del período con precio neto menor al costo del Kardex en ese día.",
    items: rows.slice(0, TOP).map(([label, v]) => ({
      label,
      value: `${plural(v.count, "venta", "ventas")} · −${money(v.loss)}`,
    })),
  };
}

function staleList(states: ProductCostState[], jump: number): CostAlert | null {
  const rows = states.filter(
    (s) =>
      s.qty > 0 &&
      s.purchases.length > 0 &&
      s.listCost !== null &&
      s.listCost > 0 &&
      Math.abs(s.unitCost - s.listCost) / s.listCost > jump
  );
  if (!rows.length) {
    return null;
  }
  return {
    id: "costo-desactualizado",
    level: "revisar",
    title: `${plural(rows.length, "producto tiene", "productos tienen")} el costo de lista distinto al real`,
    detail:
      "El costo cargado en la lista del proveedor no coincide con el del Kardex. Afecta el precio de venta calculado por margen.",
    items: rows.slice(0, TOP).map((s) => ({
      label: s.product,
      value: `lista ${money(s.listCost ?? 0)}${s.listCurrency && s.listCurrency !== "ARS" ? ` ${s.listCurrency}` : ""} · real ${money(s.unitCost)}`,
    })),
  };
}

function costJumps(states: ProductCostState[], jump: number): CostAlert | null {
  const rows: { label: string; change: number; from: number; to: number }[] =
    [];
  for (const s of states) {
    const [prev, last] = s.purchases.slice(-2);
    if (prev && last && prev.cost > 0) {
      const change = (last.cost - prev.cost) / prev.cost;
      if (Math.abs(change) > jump) {
        rows.push({ label: s.product, change, from: prev.cost, to: last.cost });
      }
    }
  }
  if (!rows.length) {
    return null;
  }
  rows.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  return {
    id: "salto-costo",
    level: "revisar",
    title: `${plural(rows.length, "producto cambió", "productos cambiaron")} mucho de costo en la última compra`,
    detail: `Diferencia de más de ${percent(jump)} contra la compra anterior. Revisá precios de venta.`,
    items: rows.slice(0, TOP).map((r) => ({
      label: r.label,
      value: `${money(r.from)} → ${money(r.to)} (${r.change > 0 ? "+" : ""}${percent(r.change)})`,
    })),
  };
}

function noCost(states: ProductCostState[]): CostAlert | null {
  const rows = states.filter((s) => s.qty > 0 && s.unitCost <= 0);
  if (!rows.length) {
    return null;
  }
  return {
    id: "sin-costo",
    level: "revisar",
    title: `${plural(rows.length, "producto con stock no tiene", "productos con stock no tienen")} costo`,
    detail:
      "No hay compras ni costo de lista: el stock se valúa en cero y el margen sale inflado.",
    items: rows
      .slice(0, TOP)
      .map((s) => ({ label: s.product, value: `${s.qty} en stock` })),
  };
}

function negativeStock(states: ProductCostState[]): CostAlert | null {
  const rows = states.filter((s) =>
    s.kardex.issues.some((i) => i.kind === "stock_negativo")
  );
  if (!rows.length) {
    return null;
  }
  return {
    id: "stock-negativo",
    level: "info",
    title: `${plural(rows.length, "producto quedó", "productos quedaron")} con stock negativo en algún momento`,
    detail:
      "Se vendió antes de registrar la entrada: esas salidas se valuaron al último costo conocido.",
    items: rows
      .slice(0, TOP)
      .map((s) => ({ label: s.product, value: `hoy ${s.qty}` })),
  };
}

export function costAlerts(input: {
  states: ProductCostState[];
  lines: CostedLine[];
  settings: CostSettings;
  purchasesWithoutRate: number;
}): CostAlert[] {
  const jump = Math.max(input.settings.costJumpPct, 1) / 100;
  const list = [
    belowCost(input.lines),
    staleList(input.states, jump),
    costJumps(input.states, jump),
    noCost(input.states),
    negativeStock(input.states),
  ].filter((a): a is CostAlert => a !== null);
  if (input.purchasesWithoutRate > 0) {
    list.push({
      id: "sin-cotizacion",
      level: "revisar",
      title: `${plural(input.purchasesWithoutRate, "compra en moneda extranjera no tiene", "compras en moneda extranjera no tienen")} cotización`,
      detail:
        "Sin la factura del proveedor con cotización no se puede pasar a pesos: esas entradas se valuaron al costo del stock.",
      items: [],
    });
  }
  return list;
}

// ─── Merma y ajustes ───────────────────────────────────────────────────────

const MOTIVES: { label: string; match: RegExp }[] = [
  { label: "Vencido", match: /venc/i },
  { label: "Rotura o daño", match: /rot|romp|da[ñn]|golpe|roto/i },
  { label: "Faltante o robo", match: /falt|robo|hurto|perdid/i },
  {
    label: "Diferencia de inventario",
    match: /inventario|conteo|recuento|diferencia|ajuste/i,
  },
  { label: "Degustación o muestra", match: /degust|muestra|promo/i },
  { label: "Consumo interno", match: /consumo|interno|uso propio/i },
  {
    label: "Calidad o devolución a proveedor",
    match: /calidad|proveedor|devol/i,
  },
];

/** Agrupa el motivo escrito a mano en una categoría. */
export function shrinkageMotive(reason: string | null): string {
  const text = (reason ?? "").trim();
  if (!text) {
    return "Sin motivo";
  }
  return MOTIVES.find((m) => m.match.test(text))?.label ?? "Otros";
}

export type ShrinkageRow = {
  id: string;
  date: string;
  productId: string;
  product: string;
  category: string;
  warehouse: string;
  motive: string;
  detail: string | null;
  /** normal / evitable, según el motivo (null = sin clasificar). */
  kind?: "normal" | "anormal" | null;
  /** Quién la cargó. */
  user?: string | null;
  /** + sobrante / ingreso manual, − merma. */
  qty: number;
  /** Valor al costo del Kardex en ese momento (con el signo de qty). */
  value: number;
};

export type ShrinkageGroup = {
  key: string;
  loss: number;
  gain: number;
  count: number;
};

function groupShrinkage(
  rows: ShrinkageRow[],
  key: (r: ShrinkageRow) => string
): ShrinkageGroup[] {
  const map = new Map<string, ShrinkageGroup>();
  for (const r of rows) {
    const k = key(r) || "Sin dato";
    const acc = map.get(k) ?? { key: k, loss: 0, gain: 0, count: 0 };
    if (r.value < 0) {
      acc.loss += -r.value;
    } else {
      acc.gain += r.value;
    }
    acc.count += 1;
    map.set(k, acc);
  }
  return [...map.values()].sort((a, b) => b.loss - a.loss || b.gain - a.gain);
}

export type ShrinkageView = {
  totals: { loss: number; gain: number; net: number; count: number };
  byMotive: ShrinkageGroup[];
  byProduct: ShrinkageGroup[];
  byWarehouse: ShrinkageGroup[];
  byMonth: ShrinkageGroup[];
  byKind: ShrinkageGroup[];
  byUser: ShrinkageGroup[];
  /** Cantidad perdida (unidades o kilos). */
  qtyLost: number;
  rows: ShrinkageRow[];
};

const KIND_NAMES = { normal: "Normal", anormal: "Evitable" } as const;

export function shrinkageView(rows: ShrinkageRow[]): ShrinkageView {
  const loss = rows.reduce((s, r) => s + (r.value < 0 ? -r.value : 0), 0);
  const gain = rows.reduce((s, r) => s + (r.value > 0 ? r.value : 0), 0);
  return {
    totals: { loss, gain, net: gain - loss, count: rows.length },
    byMotive: groupShrinkage(rows, (r) => r.motive),
    byProduct: groupShrinkage(rows, (r) => r.product),
    byWarehouse: groupShrinkage(rows, (r) => r.warehouse),
    byMonth: groupShrinkage(rows, (r) => r.date.slice(0, 7)).sort((a, b) =>
      a.key.localeCompare(b.key)
    ),
    byKind: groupShrinkage(rows, (r) =>
      r.kind ? KIND_NAMES[r.kind] : "Sin clasificar"
    ),
    byUser: groupShrinkage(rows, (r) => r.user ?? "Sin dato"),
    qtyLost: rows.reduce((s, r) => s + (r.qty < 0 ? -r.qty : 0), 0),
    rows: [...rows].sort((a, b) => b.date.localeCompare(a.date)),
  };
}

// ─── Costo de reposición ───────────────────────────────────────────────────

/**
 * Lo que cuesta reponer hoy: lo más nuevo entre la última compra y la lista
 * del proveedor. Si la lista la pisó el Kardex (costo promedio), no cuenta
 * como precio del proveedor y vale la última compra.
 */
export function replacementCost(input: {
  listCost: number | null;
  listDate: string | null;
  listWrittenByKardex: boolean;
  lastPurchase: { date: string; cost: number } | null;
}): number | null {
  const list =
    input.listCost && input.listCost > 0 && !input.listWrittenByKardex
      ? { date: input.listDate ?? "", cost: input.listCost }
      : null;
  const buy = input.lastPurchase;
  if (list && buy) {
    return list.date.slice(0, 10) >= buy.date.slice(0, 10)
      ? list.cost
      : buy.cost;
  }
  return (
    list?.cost ??
    buy?.cost ??
    (input.listCost && input.listCost > 0 ? input.listCost : null)
  );
}
