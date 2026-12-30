import type { KardexCostSource, KardexMethod } from "./kardex-engine";

export const KARDEX_METHOD_LABELS: Record<KardexMethod, string> = {
  LOTE: "Costo por lote",
  PPP: "Promedio ponderado",
  PEPS: "PEPS",
};

export const PENDING_VALUATION = "Pendiente de valorizar";

export const KARDEX_SOURCE_LABELS: Record<KardexCostSource, string> = {
  CONSOLIDADO: "Consolidado",
  FACTURA: "Factura",
  COMPRA: "Recepción de compra",
  LISTA: "Lista registrada",
  APERTURA: "Apertura",
  CALCULADO: "Costo del stock",
  COSTO_PREVIO: "Costo previo",
  COSTO_ORIGINAL: "Costo de la salida original",
  COSTO_INFORMADO: "Costo informado",
  TRANSFERENCIA: "Costo de origen",
  SIN_COSTO: PENDING_VALUATION,
};

const currency = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
});

export function formatKardexAmount(value: number | null): string {
  return value === null ? PENDING_VALUATION : currency.format(value);
}

export function formatKardexSubtotal(
  value: number | null,
  pending: number
): string {
  const amount = formatKardexAmount(value);
  return pending > 0 && value !== null ? `${amount} · Parcial` : amount;
}

export function kardexMovementLabel(kind: string): string {
  const lower = kind.toLocaleLowerCase("es-AR").replaceAll("_", " ");
  return lower.charAt(0).toLocaleUpperCase("es-AR") + lower.slice(1);
}
