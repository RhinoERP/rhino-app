/* Formatos y fechas de la pantalla de Costos. */

const MONEY = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});
const MONEY_CENTS = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const NUMBER = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });
const PERCENT = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const AR_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires",
});
const AR_DATE_TIME = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const DAY_MS = 86_400_000;

export const money = (n: number) => MONEY.format(n);
export const moneyCents = (n: number) => MONEY_CENTS.format(n);
export const num = (n: number) => NUMBER.format(n);
/** 0,125 → "12,5%". */
export const share = (n: number | null) =>
  n === null ? "—" : `${PERCENT.format(n * 100)}%`;
export const dateTime = (iso: string) => AR_DATE_TIME.format(new Date(iso));

export function today(): string {
  return AR_DAY.format(new Date());
}

export function shiftDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

export type Range = { from: string; to: string };

export const PRESETS: { key: string; label: string; range: () => Range }[] = [
  {
    key: "mes",
    label: "Este mes",
    range: () => ({ from: `${today().slice(0, 7)}-01`, to: today() }),
  },
  {
    key: "mes-pasado",
    label: "Mes pasado",
    range: () => {
      const last = shiftDays(`${today().slice(0, 7)}-01`, -1);
      return { from: `${last.slice(0, 7)}-01`, to: last };
    },
  },
  {
    key: "90",
    label: "90 días",
    range: () => ({ from: shiftDays(today(), -89), to: today() }),
  },
  {
    key: "anio",
    label: "Este año",
    range: () => ({ from: `${today().slice(0, 4)}-01-01`, to: today() }),
  },
];

export function marginTone(pct: number | null): string {
  if (pct === null) {
    return "text-muted-foreground";
  }
  if (pct < 0) {
    return "font-medium text-rose-700 dark:text-rose-400";
  }
  return pct < 0.15 ? "text-amber-700 dark:text-amber-400" : "";
}
