/*
 * Rentabilidad: impuestos sobre la venta (Ingresos Brutos e impuesto al
 * cheque) y costo financiero de los plazos de cobro y de pago. Puro.
 */

import type { CostedLine } from "./costs";

export type ProfitSettings = {
  /** % de Ingresos Brutos sobre la venta neta. */
  iibbPct: number;
  /** % del impuesto a los débitos y créditos (efectivo sobre lo cobrado). */
  bankTaxPct: number;
  /** Tasa de referencia mensual (%), ej. 3. */
  monthlyRatePct: number;
  /** Días de pago a proveedores; null = los reales. */
  supplierDays: number | null;
};

export const DEFAULT_PROFIT_SETTINGS: ProfitSettings = {
  iibbPct: 0,
  bankTaxPct: 0,
  monthlyRatePct: 0,
  supplierDays: null,
};

export type FinanceDays = {
  /** Días reales de cobro de cada cliente (por nombre). */
  customerDays: Map<string, number>;
  /** Para clientes sin historia. */
  defaultCustomerDays: number;
  supplierDays: number;
};

/** Mostrador y consumidor final cobran en el momento. */
const CASH_CUSTOMERS = new Set(["Consumidor final"]);

/**
 * Agrega a cada línea los impuestos y el costo financiero:
 * financiero = tasa diaria × (venta × días de cobro − costo × días de pago).
 * Positivo = financiamos al cliente más de lo que nos financia el proveedor.
 */
export function applyProfitability(
  lines: CostedLine[],
  settings: ProfitSettings,
  days: FinanceDays
): CostedLine[] {
  const taxRate = (settings.iibbPct + settings.bankTaxPct) / 100;
  const daily = settings.monthlyRatePct / 100 / 30;
  return lines.map((line) => {
    if (line.unitCost === null) {
      return { ...line, taxes: 0, financial: 0 };
    }
    const collect =
      line.channel === "Mostrador" || CASH_CUSTOMERS.has(line.customer)
        ? 0
        : (days.customerDays.get(line.customer) ?? days.defaultCustomerDays);
    return {
      ...line,
      taxes: line.amount * taxRate,
      financial:
        daily * (line.amount * collect - line.cost * days.supplierDays),
    };
  });
}

/** Promedio ponderado de días entre emisión y pago. */
export function weightedDays(
  rows: { issued: string; paid: string; amount: number }[]
): number | null {
  let weight = 0;
  let total = 0;
  for (const r of rows) {
    if (!(r.amount > 0 && r.issued && r.paid)) {
      continue;
    }
    const d = Math.max(
      0,
      (Date.parse(`${r.paid.slice(0, 10)}T00:00:00Z`) -
        Date.parse(`${r.issued.slice(0, 10)}T00:00:00Z`)) /
        86_400_000
    );
    total += d * r.amount;
    weight += r.amount;
  }
  return weight > 0 ? total / weight : null;
}
