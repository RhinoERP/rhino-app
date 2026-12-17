import { describe, expect, it } from "vitest";
import {
  DEFAULT_SCALE_LABEL,
  ean13CheckDigit,
  kilosFromLabel,
  nextListIndex,
  parseScaleLabel,
  parseScaleReading,
  priceInList,
  sanitizeScaleLabel,
  scaleLabelLayoutValid,
  unitPriceInList,
  wholeUnitWeight,
} from "./scale";

function withCheck(first12: string): string {
  return `${first12}${ean13CheckDigit(first12)}`;
}

describe("etiqueta de balanza", () => {
  it("lee PLU y peso en gramos", () => {
    const code = withCheck("200012301235");
    const label = parseScaleLabel(code, DEFAULT_SCALE_LABEL);
    expect(label).toEqual({
      pluCandidates: ["00123", "123"],
      kind: "peso",
      value: 1.235,
    });
  });

  it("rechaza códigos comunes o con dígito verificador mal", () => {
    expect(parseScaleLabel("7790001234567", DEFAULT_SCALE_LABEL)).toBeNull();
    expect(parseScaleLabel("2000123012350", DEFAULT_SCALE_LABEL)).toBeNull();
    expect(
      parseScaleLabel(withCheck("200012301235"), {
        ...DEFAULT_SCALE_LABEL,
        valueStart: 10,
        valueLength: 5,
      })
    ).toBeNull();
    expect(sanitizeScaleLabel({ prefix: "" }).prefix).toBe("2");
    expect(scaleLabelLayoutValid(DEFAULT_SCALE_LABEL)).toBe(true);
    expect(
      scaleLabelLayoutValid({
        ...DEFAULT_SCALE_LABEL,
        valueStart: 5,
      })
    ).toBe(false);
  });

  it("etiqueta de importe → kilos con el precio por kilo", () => {
    const config = sanitizeScaleLabel({ kind: "precio", decimals: 0 });
    const label = parseScaleLabel(withCheck("200012303000"), config);
    expect(label?.value).toBe(3000);
    expect(kilosFromLabel(label as NonNullable<typeof label>, 12_000)).toBe(
      0.25
    );
  });
});

describe("lectura de balanza conectada", () => {
  it("entiende formatos comunes", () => {
    expect(parseScaleReading("ST,GS,+0001.235kg")).toEqual({
      kg: 1.235,
      stable: true,
    });
    expect(parseScaleReading("  0,850 kg")).toEqual({ kg: 0.85, stable: true });
    expect(parseScaleReading("W 1235 g")?.kg).toBe(1.235);
    expect(parseScaleReading("001235")?.kg).toBe(1.235);
    expect(parseScaleReading("US,GS,+0000.500kg")?.stable).toBe(false);
    expect(parseScaleReading("hola")).toBeNull();
  });
});

describe("listas de precio de la caja", () => {
  const list = {
    id: "l2",
    position: 2,
    name: "Horma entera",
    adjustmentPercent: -10,
    prices: { p1: 9000 },
  };

  it("usa el precio propio o el ajuste sobre el general", () => {
    expect(priceInList(null, "p1", 10_000)).toBe(10_000);
    expect(priceInList(list, "p1", 10_000)).toBe(9000);
    expect(priceInList(list, "p2", 10_000)).toBe(9000);
    expect(priceInList({ ...list, adjustmentPercent: 5 }, "p2", 100)).toBe(105);
  });

  it("F3 recorre general → listas → general", () => {
    expect(nextListIndex(-1, 2)).toBe(0);
    expect(nextListIndex(0, 2)).toBe(1);
    expect(nextListIndex(1, 2)).toBe(-1);
    expect(nextListIndex(-1, 0)).toBe(-1);
  });

  it("precio propio por caja se divide en unidades, sin redondeo prematuro", () => {
    expect(unitPriceInList(list, "p1", 1000, 12)).toBe(750);
    expect(unitPriceInList(list, "p2", 1000, 12)).toBe(900);
    expect(unitPriceInList(null, "p1", 1000, 12)).toBe(1000);
    expect(
      unitPriceInList({ ...list, prices: { p1: 100 } }, "p1", 10, 3)
    ).toBeCloseTo(100 / 3);
  });
});

describe("unidades cerradas pesables", () => {
  it("factura el peso total y no el peso anterior del carrito", () => {
    expect(wholeUnitWeight(3, 1.25)).toBe(3.75);
    expect(wholeUnitWeight(1, null)).toBeNull();
    expect(wholeUnitWeight(0, 1.25)).toBeNull();
    expect(wholeUnitWeight(1.5, 1.25)).toBeNull();
  });
});
