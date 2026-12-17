/*
 * Balanza en la caja (cálculos puros, sin navegador ni base):
 *  - etiquetas de balanza: EAN-13 que empieza con 2 y trae el código del
 *    producto (PLU) y el peso o el importe adentro;
 *  - lectura de una balanza conectada por USB/serie (el texto que manda);
 *  - listas de precio de la caja (F3).
 */

export type ScaleLabelKind = "peso" | "precio";

export type ScaleLabelConfig = {
  enabled: boolean;
  /** Con qué empieza el código de la etiqueta (habitual: "2" o "20"). */
  prefix: string;
  /** Posición (desde 0) y largo del código del producto. */
  pluStart: number;
  pluLength: number;
  /** Posición y largo del peso o importe. */
  valueStart: number;
  valueLength: number;
  kind: ScaleLabelKind;
  /** Decimales del valor: 3 = gramos → kg; 2 = centavos. */
  decimals: number;
};

export const DEFAULT_SCALE_LABEL: ScaleLabelConfig = {
  enabled: true,
  prefix: "2",
  pluStart: 2,
  pluLength: 5,
  valueStart: 7,
  valueLength: 5,
  kind: "peso",
  decimals: 3,
};

const EAN13 = /^\d{13}$/;
const DIGITS = /^\d*$/;
const LEADING_ZEROS = /^0+/;

const clampInt = (
  value: unknown,
  min: number,
  max: number,
  fallback: number
) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

export function sanitizeScaleLabel(input: unknown): ScaleLabelConfig {
  const raw = (input && typeof input === "object" ? input : {}) as Record<
    string,
    unknown
  >;
  const d = DEFAULT_SCALE_LABEL;
  const prefix = String(raw.prefix ?? d.prefix).trim();
  return {
    enabled: raw.enabled !== false,
    prefix:
      DIGITS.test(prefix) && prefix.length > 0 && prefix.length <= 3
        ? prefix
        : d.prefix,
    pluStart: clampInt(raw.pluStart, 0, 11, d.pluStart),
    pluLength: clampInt(raw.pluLength, 1, 8, d.pluLength),
    valueStart: clampInt(raw.valueStart, 1, 11, d.valueStart),
    valueLength: clampInt(raw.valueLength, 1, 6, d.valueLength),
    kind: raw.kind === "precio" ? "precio" : "peso",
    decimals: clampInt(raw.decimals, 0, 3, d.decimals),
  };
}

export function ean13CheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10;
}

export type ScaleLabel = {
  /** El código tal cual y sin ceros adelante, para buscar el producto. */
  pluCandidates: string[];
  kind: ScaleLabelKind;
  /** Kilos (peso) o pesos (precio). */
  value: number;
};

export function scaleLabelLayoutValid(config: ScaleLabelConfig): boolean {
  return Boolean(
    config.prefix &&
      config.pluStart + config.pluLength <= 12 &&
      config.valueStart + config.valueLength <= 12 &&
      (config.pluStart >= config.valueStart + config.valueLength ||
        config.valueStart >= config.pluStart + config.pluLength)
  );
}

/** Lee una etiqueta de balanza; `null` si el código no es de balanza. */
export function parseScaleLabel(
  code: string,
  config: ScaleLabelConfig
): ScaleLabel | null {
  const clean = code.trim();
  if (
    !(config.enabled && EAN13.test(clean) && clean.startsWith(config.prefix))
  ) {
    return null;
  }
  if (!scaleLabelLayoutValid(config)) {
    return null;
  }
  if (ean13CheckDigit(clean.slice(0, 12)) !== Number(clean[12])) {
    return null;
  }
  const plu = clean.slice(config.pluStart, config.pluStart + config.pluLength);
  const rawValue = clean.slice(
    config.valueStart,
    config.valueStart + config.valueLength
  );
  if (!(plu && rawValue)) {
    return null;
  }
  const value = Number(rawValue) / 10 ** config.decimals;
  if (!(Number.isFinite(value) && value > 0)) {
    return null;
  }
  const trimmed = plu.replace(LEADING_ZEROS, "") || "0";
  return {
    pluCandidates: [...new Set([plu, trimmed])],
    kind: config.kind,
    value,
  };
}

/** Kilos de una etiqueta de importe, según el precio por kilo de la caja. */
export function kilosFromLabel(label: ScaleLabel, pricePerKg: number): number {
  if (label.kind === "peso") {
    return label.value;
  }
  return pricePerKg > 0
    ? Math.round((label.value / pricePerKg) * 1000) / 1000
    : 0;
}

/* ============ Balanza conectada ============ */

export type ScaleReading = { kg: number; stable: boolean };

const READING = /([-+]?\s*\d+(?:[.,]\d+)?)\s*(kg|g|lb)?/i;
const UNSTABLE = /\b(US|M|MOTION|INESTABLE)\b|\?/i;

/**
 * Interpreta una línea que manda la balanza (cada marca usa su formato:
 * "ST,GS,+0001.235kg", "  1.235 kg", "W 1235 g", "001235"…). Sin unidad y sin
 * decimales se toma como gramos.
 */
export function parseScaleReading(line: string): ScaleReading | null {
  const match = READING.exec(line);
  if (!match) {
    return null;
  }
  const numberText = (match[1] ?? "").replace(/\s/g, "").replace(",", ".");
  const value = Number(numberText);
  if (!Number.isFinite(value)) {
    return null;
  }
  const unit = (match[2] ?? "").toLowerCase();
  let kg = value;
  if (unit === "g" || !(unit || numberText.includes("."))) {
    kg = value / 1000;
  } else if (unit === "lb") {
    kg = value * 0.453_592;
  }
  return {
    kg: Math.max(0, Math.round(kg * 1000) / 1000),
    stable: !UNSTABLE.test(line),
  };
}

/* ============ Listas de precio de la caja (F3) ============ */

export type PosPriceList = {
  id: string;
  position: number;
  name: string;
  /** % sobre el precio general cuando el producto no tiene precio propio. */
  adjustmentPercent: number;
  prices: Record<string, number>;
};

/** Precio del producto en la lista; `null` = lista general. */
export function priceInList(
  list: PosPriceList | null,
  productId: string,
  generalPrice: number
): number {
  if (!list) {
    return generalPrice;
  }
  const own = list.prices[productId];
  if (typeof own === "number" && Number.isFinite(own) && own > 0) {
    return Math.round(own * 100) / 100;
  }
  return (
    Math.round(generalPrice * (1 + list.adjustmentPercent / 100) * 100) / 100
  );
}

/** Los precios propios de productos CAJA se configuran por caja, no por unidad. */
export function unitPriceInList(
  list: PosPriceList | null,
  productId: string,
  generalUnitPrice: number,
  unitsPerBox: number | null
): number {
  if (!(unitsPerBox && Number.isSafeInteger(unitsPerBox)) || unitsPerBox < 1) {
    return priceInList(list, productId, generalUnitPrice);
  }
  const own = list?.prices[productId];
  if (typeof own === "number" && Number.isFinite(own) && own > 0) {
    return own / unitsPerBox;
  }
  return priceInList(list, productId, generalUnitPrice);
}

/** Peso facturable de una unidad cerrada, coherente con el descuento de stock. */
export function wholeUnitWeight(
  count: number,
  weightPerUnit: number | null
): number | null {
  if (
    !Number.isSafeInteger(count) ||
    count < 1 ||
    weightPerUnit === null ||
    !Number.isFinite(weightPerUnit) ||
    weightPerUnit <= 0
  ) {
    return null;
  }
  return Math.round(count * weightPerUnit * 1_000_000) / 1_000_000;
}

/** F3: general → lista 2 → lista 3 → … → general. */
export function nextListIndex(current: number, count: number): number {
  return count <= 0 ? -1 : ((current + 2) % (count + 1)) - 1;
}
