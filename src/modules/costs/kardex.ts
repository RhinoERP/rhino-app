/*
 * Kardex: entradas y salidas de un producto valuadas por promedio ponderado
 * (PPP) o por PEPS (lo primero que entra es lo primero que sale).
 * Lógica pura y testeada: no lee la base.
 */

export type CostMethod = "PPP" | "PEPS";

export type MovementKind =
  | "compra"
  | "venta"
  | "venta_mostrador"
  | "devolucion"
  | "reingreso"
  | "transferencia"
  | "ajuste"
  | "stock_inicial"
  | "otro";

export const KIND_LABELS: Record<MovementKind, string> = {
  compra: "Compra",
  venta: "Venta",
  venta_mostrador: "Venta mostrador",
  devolucion: "Devolución",
  reingreso: "Reingreso de venta",
  transferencia: "Transferencia",
  ajuste: "Ajuste",
  stock_inicial: "Stock inicial",
  otro: "Movimiento",
};

export type KardexMovement = {
  id: string;
  /** ISO con hora. */
  date: string;
  productId: string;
  warehouseId: string;
  /** + entra, − sale (stock nuevo − stock anterior). */
  delta: number;
  kind: MovementKind;
  document: string | null;
  /** Costo unitario conocido (compras), en pesos y con lo que se sume. */
  unitCost: number | null;
  transferId: string | null;
};

export type KardexRow = {
  id: string;
  date: string;
  kind: MovementKind;
  document: string | null;
  warehouseId: string | null;
  qtyIn: number;
  qtyOut: number;
  unitCost: number;
  valueIn: number;
  valueOut: number;
  balanceQty: number;
  balanceValue: number;
  /** Costo unitario del saldo después del movimiento. */
  avgCost: number;
  /** El costo no salió de una compra (se usó el del stock o el de lista). */
  estimated: boolean;
};

export type KardexIssue =
  | { kind: "stock_negativo"; date: string; qty: number }
  | { kind: "sin_costo"; date: string };

export type KardexOptions = {
  method: CostMethod;
  /** Stock que había antes del primer movimiento registrado. */
  openingQty: number;
  /** Costo con el que se valúa ese stock inicial (null = desconocido). */
  openingCost: number | null;
  /** Último recurso cuando no hay ningún costo: el de lista. */
  fallbackCost: number | null;
};

export type KardexResult = {
  rows: KardexRow[];
  final: { qty: number; value: number; unitCost: number };
  issues: KardexIssue[];
};

type Layer = { qty: number; cost: number };

const EPS = 1e-9;

function round(value: number, decimals = 6): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

/** Estado del inventario de un producto mientras se recorren los movimientos. */
class Stock {
  private readonly method: CostMethod;
  private layers: Layer[] = [];
  private qty = 0;
  private value = 0;
  /** Último costo unitario conocido (para stock en cero o negativo). */
  lastCost: number | null;

  constructor(method: CostMethod, fallback: number | null) {
    this.method = method;
    this.lastCost = fallback;
  }

  get balanceQty(): number {
    return this.qty;
  }

  get balanceValue(): number {
    return this.value;
  }

  /** Costo unitario del stock actual. */
  unitCost(): number | null {
    if (this.qty > EPS) {
      return this.value / this.qty;
    }
    return this.lastCost;
  }

  add(qty: number, cost: number): void {
    if (this.method === "PPP") {
      this.addAverage(qty, cost);
    } else {
      this.addLayer(qty, cost);
    }
    this.lastCost = cost;
  }

  /** Saca `qty` y devuelve el valor que salió. */
  remove(qty: number): number {
    return this.method === "PPP"
      ? this.removeAverage(qty)
      : this.removeLayers(qty);
  }

  private addAverage(qty: number, cost: number): void {
    const next = this.qty + qty;
    // Con stock en cero o negativo el promedio arranca de nuevo.
    this.value = this.qty <= EPS ? next * cost : this.value + qty * cost;
    this.qty = next;
    if (Math.abs(this.qty) <= EPS) {
      this.qty = 0;
      this.value = 0;
    }
  }

  private removeAverage(qty: number): number {
    const cost = this.unitCost() ?? 0;
    const out = qty * cost;
    this.qty -= qty;
    this.value -= out;
    if (Math.abs(this.qty) <= EPS) {
      this.qty = 0;
      this.value = 0;
    }
    if (this.qty < 0) {
      // Stock negativo: se valúa al último costo para no perder el rastro.
      this.value = this.qty * cost;
    }
    return out;
  }

  private addLayer(qty: number, cost: number): void {
    let rest = qty;
    // Primero tapa lo que quedó en negativo.
    while (rest > EPS && this.layers.length && this.layers[0].qty < 0) {
      const layer = this.layers[0];
      const cover = Math.min(rest, -layer.qty);
      layer.qty += cover;
      rest -= cover;
      if (Math.abs(layer.qty) <= EPS) {
        this.layers.shift();
      }
    }
    if (rest > EPS) {
      this.layers.push({ qty: rest, cost });
    }
    this.sync();
  }

  private removeLayers(qty: number): number {
    let rest = qty;
    let out = 0;
    while (rest > EPS && this.layers.length && this.layers[0].qty > 0) {
      const layer = this.layers[0];
      const take = Math.min(rest, layer.qty);
      out += take * layer.cost;
      layer.qty -= take;
      rest -= take;
      this.lastCost = layer.cost;
      if (layer.qty <= EPS) {
        this.layers.shift();
      }
    }
    if (rest > EPS) {
      const cost = this.lastCost ?? 0;
      out += rest * cost;
      const last = this.layers.at(-1);
      if (last && last.qty < 0 && last.cost === cost) {
        last.qty -= rest;
      } else {
        this.layers.push({ qty: -rest, cost });
      }
    }
    this.sync();
    return out;
  }

  private sync(): void {
    this.qty = this.layers.reduce((s, l) => s + l.qty, 0);
    this.value = this.layers.reduce((s, l) => s + l.qty * l.cost, 0);
    if (Math.abs(this.qty) <= EPS) {
      this.qty = 0;
      this.value = 0;
      this.layers = [];
    }
  }
}

function sortMovements(movements: KardexMovement[]): KardexMovement[] {
  return [...movements].sort((a, b) =>
    a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date)
  );
}

function openingRow(
  date: string,
  qty: number,
  cost: number,
  estimated: boolean
): KardexRow {
  return {
    id: "saldo-inicial",
    date,
    kind: "stock_inicial",
    document: "Saldo inicial (stock sin movimiento registrado)",
    warehouseId: null,
    qtyIn: qty,
    qtyOut: 0,
    unitCost: cost,
    valueIn: qty * cost,
    valueOut: 0,
    balanceQty: qty,
    balanceValue: qty * cost,
    avgCost: cost,
    estimated,
  };
}

function addOpening(
  sorted: KardexMovement[],
  options: KardexOptions,
  stock: Stock,
  out: { rows: KardexRow[]; issues: KardexIssue[] }
): void {
  const { rows, issues } = out;
  if (options.openingQty <= EPS) {
    return;
  }
  const cost = options.openingCost ?? options.fallbackCost;
  const date = sorted[0]?.date ?? new Date(0).toISOString();
  stock.add(options.openingQty, cost ?? 0);
  rows.push(
    openingRow(
      date,
      options.openingQty,
      cost ?? 0,
      options.openingCost === null
    )
  );
  if (cost === null) {
    issues.push({ kind: "sin_costo", date });
  }
}

/** Arma el Kardex de un producto (todas las sucursales juntas). */
export function buildKardex(
  movements: KardexMovement[],
  options: KardexOptions
): KardexResult {
  const sorted = sortMovements(movements);
  const stock = new Stock(options.method, options.fallbackCost);
  const rows: KardexRow[] = [];
  const issues: KardexIssue[] = [];
  const transferCost = new Map<string, number>();

  addOpening(sorted, options, stock, { rows, issues });

  for (const m of sorted) {
    if (Math.abs(m.delta) <= EPS) {
      continue;
    }
    const row =
      m.delta > 0
        ? entry(m, stock, transferCost)
        : exit(m, stock, transferCost);
    if (row.qtyIn > 0 && row.estimated && stock.lastCost === null) {
      issues.push({ kind: "sin_costo", date: m.date });
    }
    rows.push(row);
    if (row.balanceQty < -EPS) {
      issues.push({
        kind: "stock_negativo",
        date: m.date,
        qty: row.balanceQty,
      });
    }
  }

  const unitCost = stock.unitCost() ?? 0;
  return {
    rows,
    final: {
      qty: round(stock.balanceQty),
      value: round(stock.balanceValue, 2),
      unitCost: round(unitCost, 4),
    },
    issues,
  };
}

function entry(
  m: KardexMovement,
  stock: Stock,
  transferCost: Map<string, number>
): KardexRow {
  const qty = m.delta;
  const fromTransfer = m.transferId
    ? transferCost.get(m.transferId)
    : undefined;
  const known = m.unitCost ?? fromTransfer ?? null;
  const cost = known ?? stock.unitCost() ?? 0;
  stock.add(qty, cost);
  return {
    id: m.id,
    date: m.date,
    kind: m.kind,
    document: m.document,
    warehouseId: m.warehouseId,
    qtyIn: qty,
    qtyOut: 0,
    unitCost: cost,
    valueIn: qty * cost,
    valueOut: 0,
    balanceQty: stock.balanceQty,
    balanceValue: stock.balanceValue,
    avgCost: stock.unitCost() ?? cost,
    estimated: known === null,
  };
}

function exit(
  m: KardexMovement,
  stock: Stock,
  transferCost: Map<string, number>
): KardexRow {
  const qty = -m.delta;
  const value = stock.remove(qty);
  const cost = qty > 0 ? value / qty : 0;
  if (m.transferId) {
    // La entrada en el otro depósito lleva el mismo costo que salió.
    transferCost.set(m.transferId, cost);
  }
  return {
    id: m.id,
    date: m.date,
    kind: m.kind,
    document: m.document,
    warehouseId: m.warehouseId,
    qtyIn: 0,
    qtyOut: qty,
    unitCost: cost,
    valueIn: 0,
    valueOut: value,
    balanceQty: stock.balanceQty,
    balanceValue: stock.balanceValue,
    avgCost: stock.unitCost() ?? cost,
    estimated: false,
  };
}

/** Saldo (cantidad, valor y costo unitario) al cierre de un día. */
export function balanceAt(
  result: KardexResult,
  day: string
): { qty: number; value: number; unitCost: number | null } {
  let last: KardexRow | null = null;
  for (const row of result.rows) {
    if (row.date.slice(0, 10) > day) {
      break;
    }
    last = row;
  }
  if (!last) {
    return { qty: 0, value: 0, unitCost: null };
  }
  return {
    qty: round(last.balanceQty),
    value: round(last.balanceValue, 2),
    unitCost: last.avgCost,
  };
}

/**
 * Costo unitario de lo vendido en un día: el de las salidas de ese día si
 * hubo; si no, el costo del stock al cierre de ese día.
 */
export function costLookup(
  result: KardexResult
): (day: string) => number | null {
  const outByDay = new Map<string, { qty: number; value: number }>();
  for (const row of result.rows) {
    if (row.qtyOut > 0) {
      const day = row.date.slice(0, 10);
      const acc = outByDay.get(day) ?? { qty: 0, value: 0 };
      acc.qty += row.qtyOut;
      acc.value += row.valueOut;
      outByDay.set(day, acc);
    }
  }
  return (day) => {
    const out = outByDay.get(day);
    if (out && out.qty > 0) {
      return out.value / out.qty;
    }
    const firstDay = result.rows[0]?.date.slice(0, 10);
    if (firstDay && day < firstDay) {
      return result.rows[0].unitCost || null;
    }
    return balanceAt(result, day).unitCost;
  };
}

/** Clasifica un movimiento de stock según cómo lo guarda la app. */
export function movementKind(input: {
  type: string;
  source: string | null;
  reason: string | null;
  transferId: string | null;
  hasReceipt: boolean;
}): MovementKind {
  const reason = (input.reason ?? "").trim();
  if (input.hasReceipt || input.source === "PURCHASE") {
    return "compra";
  }
  if (input.type === "POS_SALE" || input.source === "POS") {
    return "venta_mostrador";
  }
  if (input.transferId || input.type === "TRANSFER") {
    return "transferencia";
  }
  if (reason.startsWith("Reingreso")) {
    return "reingreso";
  }
  if (reason.startsWith("Devolución") || input.source === "RETURN") {
    return "devolucion";
  }
  if (reason.startsWith("Venta") || reason.startsWith("Pedido")) {
    return "venta";
  }
  if (reason.startsWith("Stock inicial")) {
    return "stock_inicial";
  }
  if (input.source === "MANUAL" || input.type === "ADJUSTMENT") {
    return "ajuste";
  }
  return "otro";
}
