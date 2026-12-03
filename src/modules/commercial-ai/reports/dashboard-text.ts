import {
  formatShort,
  formatValue,
} from "@/components/commercial-ai/reports/report-format";
import {
  BUYER_STATUS_LABELS,
  BUYER_STATUSES,
  type BuyerRow,
  type DashboardResult,
  monthShort,
  type Progress,
  type ZoneRow,
} from "./dashboard";

/** El tablero en texto de WhatsApp (lo que recibe cada vendedor por día). */

const MONTH_LONG = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const units = (n: number) => formatValue(n, "number");
const pct = (n: number | null) => (n === null ? "" : `${Math.round(n)}%`);

function light(value: number | null): string {
  if (value === null) {
    return "";
  }
  if (value >= 100) {
    return "🟢";
  }
  return value >= 85 ? "🟡" : "🔴";
}

/** "1.490 de 2.000 (75%)" o solo el número si no hay objetivo. */
export function progressText(
  p: Progress,
  format: (n: number) => string = units
): string {
  if (!p.target) {
    return `*${format(p.actual)}*`;
  }
  return `*${format(p.actual)}* de ${format(p.target)} (${pct(p.pct)})`;
}

function trendLine(p: Progress, format: (n: number) => string): string | null {
  if (!p.target || p.trend === null) {
    return null;
  }
  const parts = [
    `   tendencia ${format(p.trend)} (${pct(p.trendPct)}) ${light(p.trendPct)}`,
  ];
  if (p.dailyPace !== null && p.dailyPace > 0) {
    parts.push(`· ritmo ${format(p.dailyPace)}/día`);
  }
  return parts.join(" ");
}

function buyerLine(row: BuyerRow): string {
  const last = row.lastBuys[0];
  const detail = last
    ? ` · últ.: ${last.product} (${monthShort(last.month)}, ${units(last.units)})`
    : "";
  return `• ${row.name}${detail}`;
}

const money = (n: number) => formatShort(n, "money");

export function dashboardToWhatsApp(
  data: DashboardResult,
  options: { title: string; link: string | null; supplier?: string | null }
): string {
  const [, month, day] = data.today.split("-").map(Number);
  const { calendar } = data;
  const lines = [
    `📈 *${options.title}*`,
    `_${MONTH_LONG[month - 1]} · al ${day}/${month} · día hábil ${calendar.worked} de ${calendar.total} (quedan ${calendar.remaining})_`,
    "",
    `• Unidades: ${progressText(data.units)}`,
  ];
  const unitTrend = trendLine(data.units, units);
  if (unitTrend) {
    lines.push(unitTrend);
  }
  lines.push(`• Puntos de venta: ${progressText(data.outlets)}`);
  lines.push(`• Facturación neta: ${progressText(data.revenue, money)}`);
  const revenueTrend = trendLine(data.revenue, money);
  if (revenueTrend) {
    lines.push(revenueTrend);
  }
  if (data.avgPrice) {
    lines.push(`• Precio promedio: ${formatValue(data.avgPrice, "money")}`);
  }

  for (const supplier of data.suppliers) {
    lines.push(
      "",
      `*${supplier.name}* · clientes ${progressText(supplier.customers)}`
    );
    for (const brand of supplier.brands) {
      lines.push(
        `   ${brand.ref}: ${progressText(brand.customers)} cl. · ${progressText(brand.units)} u.`
      );
    }
  }

  const { buyers } = data;
  lines.push(
    "",
    `*Comprador / no comprador${options.supplier ? ` · ${options.supplier}` : ""}*`
  );
  lines.push(
    BUYER_STATUSES.map(
      (s) => `${BUYER_STATUS_LABELS[s]}: ${buyers.counts[s]}`
    ).join(" · ")
  );
  const toRecover = buyers.customers
    .filter(
      (c) =>
        !c.volumetric &&
        (c.status === "no_compro_mes" || c.status === "dejo_de_comprar")
    )
    .slice(0, 5);
  if (toRecover.length) {
    lines.push("", "_Para ir a buscar:_", ...toRecover.map(buyerLine));
  }
  if (options.link) {
    lines.push("", `Abrilo en RhinosApp: ${options.link}`);
  }
  return lines.join("\n");
}

/** Resumen de todas las zonas (para el gerente). */
export function zonesToWhatsApp(
  zones: ZoneRow[],
  options: { today: string; link: string | null }
): string {
  const [, month, day] = options.today.split("-").map(Number);
  const lines = [`🗺️ *Resumen por zona* · al ${day}/${month}`, ""];
  for (const zone of zones) {
    lines.push(
      `*${zone.name}*`,
      `   u. ${progressText(zone.units)} · PDV ${progressText(zone.outlets)} · ${progressText(zone.revenue, money)}`
    );
  }
  if (options.link) {
    lines.push("", `Abrilo en RhinosApp: ${options.link}`);
  }
  return lines.join("\n");
}

/** Mostrador del mes (para el gerente). */
export function counterToWhatsApp(counter: {
  total: number;
  tickets: number;
  avgTicket: number;
  previousTotal: number;
  top: { name: string; total: number }[];
}): string {
  const change = counter.previousTotal
    ? ` (${counter.total >= counter.previousTotal ? "+" : ""}${Math.round(((counter.total - counter.previousTotal) / counter.previousTotal) * 100)}% vs. mes pasado)`
    : "";
  const lines = [
    "🏪 *Mostrador del mes*",
    `Vendido: *${money(counter.total)}*${change}`,
    `Tickets: ${units(counter.tickets)} · promedio ${formatValue(counter.avgTicket, "money")}`,
  ];
  if (counter.top.length) {
    lines.push(
      `Lo más vendido: ${counter.top
        .slice(0, 3)
        .map((p) => p.name)
        .join(", ")}`
    );
  }
  return lines.join("\n");
}
