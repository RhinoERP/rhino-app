/*
 * Reportes del local (venta directa / mostrador). Cálculos puros: reciben los
 * tickets, líneas, cobros, cierres de caja y productos ya leídos y arman el
 * tablero, el mapa de calor, productos, caja y alertas.
 */

export type PosTicket = {
  id: string;
  /** ISO con zona. */
  date: string;
  total: number;
  /** Sin impuestos. */
  net: number;
  discount: number;
  voided: boolean;
  cashier: string;
  register: string;
};

export type PosLine = {
  saleId: string;
  productId: string | null;
  quantity: number;
  /** Neto sin impuestos, con el descuento de la línea. */
  net: number;
};

export type PosPayment = { saleId: string; method: string; amount: number };

export type PosClosing = {
  id: string;
  register: string;
  cashier: string;
  openedAt: string;
  closedAt: string | null;
  expected: number | null;
  real: number | null;
  difference: number | null;
};

export type PosProduct = {
  id: string;
  name: string;
  category: string;
  supplier: string;
  cost: number | null;
  /** Desde cuándo rige el precio de venta actual (AAAA-MM-DD…). */
  priceSince: string | null;
};

export type PosReturn = { date: string; amount: number };

export type PosPeriodData = {
  tickets: PosTicket[];
  lines: PosLine[];
  payments: PosPayment[];
  returns?: PosReturn[];
};

/* ============ Utilidades ============ */

const AR_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Argentina/Buenos_Aires",
  weekday: "short",
  hour: "2-digit",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const WEEKDAY: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

export const WEEKDAY_LABELS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

/** Día de la semana (0 = lunes), hora y fecha en hora argentina. */
export function argentinaSlot(value: string): {
  weekday: number;
  hour: number;
  day: string;
} | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const p = Object.fromEntries(
    AR_PARTS.formatToParts(date).map((x) => [x.type, x.value])
  );
  return {
    weekday: WEEKDAY[p.weekday as string] ?? 0,
    hour: Number(p.hour),
    day: `${p.year}-${p.month}-${p.day}`,
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function change(
  current: number,
  previous: number | null
): number | null {
  if (previous === null || previous === 0) {
    return null;
  }
  return ((current - previous) / Math.abs(previous)) * 100;
}

function sumBy<T>(rows: T[], pick: (row: T) => number): number {
  let total = 0;
  for (const row of rows) {
    total += pick(row);
  }
  return total;
}

/* ============ Tarjetas ============ */

export type PosKpis = {
  total: number;
  net: number;
  tickets: number;
  avgTicket: number;
  itemsPerTicket: number;
  units: number;
  distinctProducts: number;
  discounts: number;
  discountPct: number;
  /** Margen bruto % sobre neto, con el costo actual (null si no hay costos). */
  marginPct: number | null;
  marginAmount: number | null;
  /** % del neto vendido que tiene costo cargado. */
  costCoverage: number;
  voidedCount: number;
  voidedAmount: number;
  collected: number;
  returnsCount: number;
  returnsAmount: number;
};

function costOf(lines: PosLine[], products: Map<string, PosProduct>) {
  let costed = 0;
  let cost = 0;
  for (const line of lines) {
    const unitCost = line.productId ? products.get(line.productId)?.cost : null;
    if (unitCost && unitCost > 0) {
      costed += line.net;
      cost += unitCost * line.quantity;
    }
  }
  return { costed, cost };
}

function share(part: number, whole: number): number {
  return whole > 0 ? (part / whole) * 100 : 0;
}

export function kpis(
  data: PosPeriodData,
  products: Map<string, PosProduct>
): PosKpis {
  const valid = data.tickets.filter((t) => !t.voided);
  const ids = new Set(valid.map((t) => t.id));
  const lines = data.lines.filter((l) => ids.has(l.saleId));
  const voided = data.tickets.filter((t) => t.voided);
  const total = sumBy(valid, (t) => t.total);
  const net = sumBy(valid, (t) => t.net);
  const discounts = sumBy(valid, (t) => t.discount);
  const units = sumBy(lines, (l) => l.quantity);
  const { costed, cost } = costOf(lines, products);
  const linesNet = sumBy(lines, (l) => l.net);
  const marginAmount = costed > 0 ? costed - cost : null;
  return {
    total: round2(total),
    net: round2(net),
    tickets: valid.length,
    avgTicket: valid.length ? total / valid.length : 0,
    itemsPerTicket: valid.length ? lines.length / valid.length : 0,
    units,
    distinctProducts: new Set(lines.map((l) => l.productId ?? "")).size,
    discounts: round2(discounts),
    discountPct:
      total + discounts > 0 ? (discounts / (total + discounts)) * 100 : 0,
    marginPct:
      marginAmount !== null && costed > 0
        ? (marginAmount / costed) * 100
        : null,
    marginAmount: marginAmount === null ? null : round2(marginAmount),
    costCoverage: share(costed, linesNet),
    voidedCount: voided.length,
    voidedAmount: round2(sumBy(voided, (t) => t.total)),
    collected: round2(
      sumBy(
        data.payments.filter((p) => ids.has(p.saleId)),
        (p) => p.amount
      )
    ),
    returnsCount: data.returns?.length ?? 0,
    returnsAmount: round2(sumBy(data.returns ?? [], (r) => r.amount)),
  };
}

/* ============ Cuándo se vende ============ */

export type HeatCell = { total: number; tickets: number };

export type TimeView = {
  /** [día 0-6][hora 0-23] */
  heat: HeatCell[][];
  byHour: HeatCell[];
  byDay: { day: string; total: number; tickets: number }[];
  peakHour: number | null;
  /** Franja de 3 horas que más vende. */
  bestWindow: { from: number; to: number; share: number } | null;
  bestWeekday: number | null;
};

const emptyCell = (): HeatCell => ({ total: 0, tickets: 0 });

function bestWindowOf(byHour: HeatCell[], total: number) {
  if (total <= 0) {
    return null;
  }
  let best = { from: 0, sum: -1 };
  for (let h = 0; h <= 21; h++) {
    const sum = byHour[h].total + byHour[h + 1].total + byHour[h + 2].total;
    if (sum > best.sum) {
      best = { from: h, sum };
    }
  }
  return {
    from: best.from,
    to: best.from + 3,
    share: (best.sum / total) * 100,
  };
}

function argMax(values: number[]): number | null {
  let index: number | null = null;
  values.forEach((v, i) => {
    if (v > 0 && (index === null || v > (values[index] ?? 0))) {
      index = i;
    }
  });
  return index;
}

export function timeView(tickets: PosTicket[]): TimeView {
  const heat = WEEKDAY_LABELS.map(() => Array.from({ length: 24 }, emptyCell));
  const byHour = Array.from({ length: 24 }, emptyCell);
  const days = new Map<string, HeatCell>();
  for (const t of tickets) {
    const slot = t.voided ? null : argentinaSlot(t.date);
    if (!slot) {
      continue;
    }
    const cell = heat[slot.weekday][slot.hour];
    cell.total += t.total;
    cell.tickets += 1;
    byHour[slot.hour].total += t.total;
    byHour[slot.hour].tickets += 1;
    const day = days.get(slot.day) ?? emptyCell();
    day.total += t.total;
    day.tickets += 1;
    days.set(slot.day, day);
  }
  const total = sumBy(byHour, (c) => c.total);
  return {
    heat,
    byHour,
    byDay: [...days]
      .map(([day, c]) => ({ day, ...c }))
      .sort((a, b) => a.day.localeCompare(b.day)),
    peakHour: argMax(byHour.map((c) => c.total)),
    bestWindow: bestWindowOf(byHour, total),
    bestWeekday: argMax(heat.map((row) => sumBy(row, (c) => c.total))),
  };
}

/* ============ Productos ============ */

export type ProductRow = {
  id: string;
  name: string;
  category: string;
  quantity: number;
  net: number;
  marginPct: number | null;
  share: number;
};

export type CategoryRow = {
  name: string;
  net: number;
  quantity: number;
  marginPct: number | null;
  share: number;
};

export type ProductsView = {
  products: ProductRow[];
  categories: CategoryRow[];
  /** Cuántos productos hacen el 80 % del neto. */
  pareto: { count: number; of: number };
};

type Acc = { net: number; quantity: number; costedNet: number; cost: number };

function marginOf(acc: Acc): number | null {
  return acc.costedNet > 0
    ? ((acc.costedNet - acc.cost) / acc.costedNet) * 100
    : null;
}

function addLine(acc: Acc, line: PosLine, unitCost: number | null | undefined) {
  acc.net += line.net;
  acc.quantity += line.quantity;
  if (unitCost && unitCost > 0) {
    acc.costedNet += line.net;
    acc.cost += unitCost * line.quantity;
  }
}

const newAcc = (): Acc => ({ net: 0, quantity: 0, costedNet: 0, cost: 0 });

export function productsView(
  data: PosPeriodData,
  products: Map<string, PosProduct>
): ProductsView {
  const valid = new Set(data.tickets.filter((t) => !t.voided).map((t) => t.id));
  const byProduct = new Map<string, Acc>();
  const byCategory = new Map<string, Acc>();
  for (const line of data.lines) {
    if (!valid.has(line.saleId)) {
      continue;
    }
    const id = line.productId ?? "sin-producto";
    const product = products.get(id);
    const pAcc = byProduct.get(id) ?? newAcc();
    addLine(pAcc, line, product?.cost);
    byProduct.set(id, pAcc);
    const category = product?.category || "Sin familia";
    const cAcc = byCategory.get(category) ?? newAcc();
    addLine(cAcc, line, product?.cost);
    byCategory.set(category, cAcc);
  }
  const total = sumBy([...byProduct.values()], (a) => a.net);
  const shareOf = (n: number) => share(n, total);
  const rows = [...byProduct]
    .map(([id, acc]) => ({
      id,
      name: products.get(id)?.name ?? "Sin nombre",
      category: products.get(id)?.category || "Sin familia",
      quantity: acc.quantity,
      net: round2(acc.net),
      marginPct: marginOf(acc),
      share: shareOf(acc.net),
    }))
    .sort((a, b) => b.net - a.net);
  let running = 0;
  let count = 0;
  for (const row of rows) {
    if (running >= total * 0.8) {
      break;
    }
    running += row.net;
    count += 1;
  }
  return {
    products: rows,
    categories: [...byCategory]
      .map(([name, acc]) => ({
        name,
        net: round2(acc.net),
        quantity: acc.quantity,
        marginPct: marginOf(acc),
        share: shareOf(acc.net),
      }))
      .sort((a, b) => b.net - a.net),
    pareto: { count, of: rows.length },
  };
}

/* ============ Medios de pago y cajeros ============ */

export type ShareRow = {
  name: string;
  amount: number;
  count: number;
  share: number;
};

function shares(
  entries: Map<string, { amount: number; count: number }>
): ShareRow[] {
  const total = sumBy([...entries.values()], (e) => e.amount);
  return [...entries]
    .map(([name, e]) => ({
      name,
      amount: round2(e.amount),
      count: e.count,
      share: total > 0 ? (e.amount / total) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export function paymentsView(data: PosPeriodData): ShareRow[] {
  const valid = new Set(data.tickets.filter((t) => !t.voided).map((t) => t.id));
  const map = new Map<string, { amount: number; count: number }>();
  for (const p of data.payments) {
    if (!valid.has(p.saleId)) {
      continue;
    }
    const e = map.get(p.method) ?? { amount: 0, count: 0 };
    e.amount += p.amount;
    e.count += 1;
    map.set(p.method, e);
  }
  return shares(map);
}

export function groupTickets(
  tickets: PosTicket[],
  key: "cashier" | "register"
): ShareRow[] {
  const map = new Map<string, { amount: number; count: number }>();
  for (const t of tickets) {
    if (t.voided) {
      continue;
    }
    const e = map.get(t[key]) ?? { amount: 0, count: 0 };
    e.amount += t.total;
    e.count += 1;
    map.set(t[key], e);
  }
  return shares(map);
}

/* ============ Caja ============ */

export type CashView = {
  closings: PosClosing[];
  shortage: number;
  surplus: number;
  byCashier: {
    cashier: string;
    closings: number;
    shortage: number;
    surplus: number;
  }[];
  open: number;
};

export function cashView(closings: PosClosing[]): CashView {
  const byCashier = new Map<
    string,
    { closings: number; shortage: number; surplus: number }
  >();
  let shortage = 0;
  let surplus = 0;
  for (const c of closings) {
    const entry = byCashier.get(c.cashier) ?? {
      closings: 0,
      shortage: 0,
      surplus: 0,
    };
    if (c.closedAt) {
      entry.closings += 1;
    }
    const diff = c.difference ?? 0;
    if (diff < 0) {
      shortage += -diff;
      entry.shortage += -diff;
    } else if (diff > 0) {
      surplus += diff;
      entry.surplus += diff;
    }
    byCashier.set(c.cashier, entry);
  }
  return {
    closings: [...closings].sort((a, b) =>
      b.openedAt.localeCompare(a.openedAt)
    ),
    shortage: round2(shortage),
    surplus: round2(surplus),
    byCashier: [...byCashier]
      .map(([cashier, e]) => ({ cashier, ...e }))
      .sort((a, b) => b.shortage - a.shortage),
    open: closings.filter((c) => !c.closedAt).length,
  };
}

/* ============ Alertas ============ */

export type AlertLevel = "alta" | "media" | "info";

export type PosAlert = {
  id: string;
  level: AlertLevel;
  title: string;
  detail: string;
  items: string[];
};

export type AlertInput = {
  current: PosKpis;
  previous: PosKpis | null;
  productsView: ProductsView;
  products: Map<string, PosProduct>;
  cash: CashView;
  /** Productos vendidos en el período anterior. */
  previousProducts: ProductsView | null;
  today: string;
  /** Días sin cambiar el precio para avisar. */
  staleDays?: number;
};

const money = (n: number) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(n);

const pct = (n: number) => `${Math.round(n)}%`;

/** "1 producto se vendió" / "3 productos se vendieron". */
const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;
const DAY_MS = 86_400_000;
const TOP_ITEMS = 8;

function belowCost(input: AlertInput): PosAlert | null {
  const losing = input.productsView.products.filter(
    (p) => p.marginPct !== null && p.marginPct < 0
  );
  if (!losing.length) {
    return null;
  }
  return {
    id: "bajo-costo",
    level: "alta",
    title: `${plural(losing.length, "producto se vendió", "productos se vendieron")} por debajo del costo`,
    detail:
      "El precio de venta (sin IVA) quedó abajo del costo cargado: o el precio está viejo o el costo está mal.",
    items: losing
      .slice(0, TOP_ITEMS)
      .map((p) => `${p.name} · margen ${pct(p.marginPct ?? 0)}`),
  };
}

function missingCost(input: AlertInput): PosAlert | null {
  const missing = input.productsView.products.filter(
    (p) => p.marginPct === null
  );
  if (!missing.length || input.current.costCoverage >= 95) {
    return null;
  }
  return {
    id: "sin-costo",
    level: "media",
    title: `${plural(missing.length, "producto vendido no tiene", "productos vendidos no tienen")} costo cargado`,
    detail: `Solo el ${pct(input.current.costCoverage)} de lo vendido tiene costo: el margen no es confiable hasta cargarlos.`,
    items: missing.slice(0, TOP_ITEMS).map((p) => p.name),
  };
}

function stalePrices(input: AlertInput): PosAlert | null {
  const limit = Date.parse(input.today) - (input.staleDays ?? 30) * DAY_MS;
  const stale = input.productsView.products.filter((p) => {
    const since = input.products.get(p.id)?.priceSince;
    return since ? Date.parse(since) < limit : false;
  });
  if (!stale.length) {
    return null;
  }
  return {
    id: "precios-viejos",
    level: "media",
    title: `${plural(stale.length, "producto vendido tiene", "productos vendidos tienen")} el precio sin actualizar hace más de ${input.staleDays ?? 30} días`,
    detail:
      "Con inflación, un precio viejo es margen que se pierde en cada venta.",
    items: stale.slice(0, TOP_ITEMS).map((p) => p.name),
  };
}

function cashShortage(input: AlertInput): PosAlert | null {
  if (input.cash.shortage <= 0) {
    return null;
  }
  const who = input.cash.byCashier.filter((c) => c.shortage > 0);
  return {
    id: "faltantes",
    level: "alta",
    title: `Faltantes de caja por ${money(input.cash.shortage)}`,
    detail:
      "Diferencia entre lo que tenía que haber en la caja y lo que se contó al cerrar.",
    items: who.map((c) => `${c.cashier}: ${money(c.shortage)}`),
  };
}

function salesDrop(input: AlertInput): PosAlert | null {
  const delta = change(input.current.total, input.previous?.total ?? null);
  if (delta === null || delta > -15) {
    return null;
  }
  return {
    id: "caida",
    level: "media",
    title: `La venta cayó ${pct(-delta)} contra el período anterior`,
    detail: `Tickets ${input.current.tickets} (antes ${input.previous?.tickets ?? 0}), ticket promedio ${money(input.current.avgTicket)} (antes ${money(input.previous?.avgTicket ?? 0)}).`,
    items: [],
  };
}

function stoppedSelling(input: AlertInput): PosAlert | null {
  if (!input.previousProducts) {
    return null;
  }
  const now = new Set(input.productsView.products.map((p) => p.id));
  const gone = input.previousProducts.products
    .filter((p) => !now.has(p.id) && p.share >= 0.5)
    .slice(0, TOP_ITEMS);
  if (!gone.length) {
    return null;
  }
  return {
    id: "dejaron",
    level: "info",
    title: `${plural(gone.length, "producto que se vendía bien no se vendió", "productos que se vendían bien no se vendieron")} en este período`,
    detail:
      "¿Falta de stock o dejaron de pedirlos? Conviene revisar la góndola.",
    items: gone.map((p) => `${p.name} · antes ${money(p.net)}`),
  };
}

function highDiscounts(input: AlertInput): PosAlert | null {
  if (input.current.discountPct < 5) {
    return null;
  }
  return {
    id: "descuentos",
    level: "info",
    title: `Los descuentos son el ${pct(input.current.discountPct)} de lo vendido`,
    detail: `${money(input.current.discounts)} en descuentos y promos en el período.`,
    items: [],
  };
}

export function alerts(input: AlertInput): PosAlert[] {
  const order: Record<AlertLevel, number> = { alta: 0, media: 1, info: 2 };
  return [
    belowCost(input),
    cashShortage(input),
    salesDrop(input),
    missingCost(input),
    stalePrices(input),
    stoppedSelling(input),
    highDiscounts(input),
  ]
    .filter((a): a is PosAlert => a !== null)
    .sort((a, b) => order[a.level] - order[b.level]);
}

/* ============ Rangos ============ */

export type PosRange = { from: string; to: string };

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Mismo largo, justo antes. */
export function previousRange(range: PosRange): PosRange {
  const from = Date.parse(`${range.from}T12:00:00Z`);
  const to = Date.parse(`${range.to}T12:00:00Z`);
  const days = Math.round((to - from) / DAY_MS) + 1;
  return {
    from: iso(new Date(from - days * DAY_MS)),
    to: iso(new Date(from - DAY_MS)),
  };
}

/** Las mismas fechas un año antes. */
export function lastYearRange(range: PosRange): PosRange {
  const shift = (s: string) => {
    const d = new Date(`${s}T12:00:00Z`);
    d.setUTCFullYear(d.getUTCFullYear() - 1);
    return iso(d);
  };
  return { from: shift(range.from), to: shift(range.to) };
}
