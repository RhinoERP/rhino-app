/*
 * Precios de la competencia: comparamos nuestro precio de lista contra lo
 * relevado (el último precio de cada competidor por producto). Puro.
 */

export type CompetitorObservation = {
  id: string;
  productId: string;
  competitor: string;
  price: number;
  date: string;
  place: string | null;
  note: string | null;
  createdBy: string;
};

export type ProductComparison = {
  productId: string;
  product: string;
  brand: string | null;
  ourPrice: number | null;
  competitors: {
    competitor: string;
    price: number;
    date: string;
    place: string | null;
  }[];
  minPrice: number;
  avgPrice: number;
  /** (nuestro − promedio competencia) ÷ promedio. + = somos más caros. */
  diffPct: number | null;
  position: "mas_caro" | "parejo" | "mas_barato" | null;
};

export type CompetitorSummary = {
  competitor: string;
  products: number;
  /** Promedio de cuánto más caros (+) o baratos (−) somos que él. */
  avgDiffPct: number | null;
  weCheaper: number;
  weMoreExpensive: number;
  lastDate: string;
};

/** Dentro de ±3% decimos que estamos parejos. */
export const EVEN_BAND = 0.03;

const SPACES = /\s+/g;
const ACCENTS = /[\u0300-\u036f]/g;

export const normalizeCompetitor = (name: string) =>
  name.trim().replace(SPACES, " ");

const key = (s: string) =>
  s.normalize("NFD").replace(ACCENTS, "").toLowerCase().trim();

function positionOf(diff: number | null): ProductComparison["position"] {
  if (diff === null) {
    return null;
  }
  if (diff > EVEN_BAND) {
    return "mas_caro";
  }
  return diff < -EVEN_BAND ? "mas_barato" : "parejo";
}

/** El último precio de cada competidor para cada producto. */
export function latestByProduct(
  rows: CompetitorObservation[]
): Map<string, Map<string, CompetitorObservation>> {
  const out = new Map<string, Map<string, CompetitorObservation>>();
  for (const r of rows) {
    const byComp =
      out.get(r.productId) ?? new Map<string, CompetitorObservation>();
    const k = key(r.competitor);
    const prev = byComp.get(k);
    if (!prev || r.date > prev.date) {
      byComp.set(k, r);
    }
    out.set(r.productId, byComp);
  }
  return out;
}

export function compareProducts(
  rows: CompetitorObservation[],
  products: Map<
    string,
    { name: string; brand: string | null; price: number | null }
  >
): ProductComparison[] {
  const latest = latestByProduct(rows);
  const out: ProductComparison[] = [];
  for (const [productId, byComp] of latest) {
    const list = [...byComp.values()].sort((a, b) => a.price - b.price);
    const info = products.get(productId);
    const avg = list.reduce((t, r) => t + r.price, 0) / list.length;
    const ours = info?.price ?? null;
    const diff = ours && avg > 0 ? (ours - avg) / avg : null;
    out.push({
      productId,
      product: info?.name ?? "Producto",
      brand: info?.brand ?? null,
      ourPrice: ours,
      competitors: list.map((r) => ({
        competitor: r.competitor,
        price: r.price,
        date: r.date,
        place: r.place,
      })),
      minPrice: list[0]?.price ?? 0,
      avgPrice: avg,
      diffPct: diff,
      position: positionOf(diff),
    });
  }
  return out.sort((a, b) => (b.diffPct ?? -9) - (a.diffPct ?? -9));
}

type SummaryAcc = {
  name: string;
  diffs: number[];
  cheaper: number;
  pricier: number;
  products: number;
  last: string;
};

function addToSummary(
  map: Map<string, SummaryAcc>,
  k: string,
  r: CompetitorObservation,
  ours: number | null
) {
  const g = map.get(k) ?? {
    name: r.competitor,
    diffs: [],
    cheaper: 0,
    pricier: 0,
    products: 0,
    last: "",
  };
  g.products += 1;
  g.last = r.date > g.last ? r.date : g.last;
  if (ours && r.price > 0) {
    const d = (ours - r.price) / r.price;
    g.diffs.push(d);
    g.cheaper += d < -EVEN_BAND ? 1 : 0;
    g.pricier += d > EVEN_BAND ? 1 : 0;
  }
  map.set(k, g);
}

export function competitorSummary(
  rows: CompetitorObservation[],
  products: Map<string, { price: number | null }>
): CompetitorSummary[] {
  const latest = latestByProduct(rows);
  const map = new Map<string, SummaryAcc>();
  for (const [productId, byComp] of latest) {
    const ours = products.get(productId)?.price ?? null;
    for (const [k, r] of byComp) {
      addToSummary(map, k, r, ours);
    }
  }
  return [...map.values()]
    .map((g) => ({
      competitor: g.name,
      products: g.products,
      avgDiffPct: g.diffs.length
        ? g.diffs.reduce((t, x) => t + x, 0) / g.diffs.length
        : null,
      weCheaper: g.cheaper,
      weMoreExpensive: g.pricier,
      lastDate: g.last,
    }))
    .sort((a, b) => b.products - a.products);
}

/** Índice de precio: 100 = parejo; 110 = somos 10% más caros en promedio. */
export function priceIndex(comparisons: ProductComparison[]): number | null {
  const diffs = comparisons
    .map((c) => c.diffPct)
    .filter((d): d is number => d !== null);
  if (!diffs.length) {
    return null;
  }
  return 100 * (1 + diffs.reduce((t, x) => t + x, 0) / diffs.length);
}
