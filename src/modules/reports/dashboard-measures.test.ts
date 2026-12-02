import { describe, expect, it } from "vitest";
import { salesLineMeasures } from "./dashboard-measures";

describe("cantidades del tablero por presentación", () => {
  it("usa el peso real para KG, sin confundir litros ni unidades", () => {
    expect(
      salesLineMeasures({
        unit: "KG",
        quantity: 2,
        unitQuantity: 12.5,
        unitsPerBox: null,
      })
    ).toEqual({ kilos: 12.5, cajas: 0 });
    expect(
      salesLineMeasures({
        unit: "LT",
        quantity: 4,
        unitQuantity: 8,
        unitsPerBox: null,
      })
    ).toEqual({ kilos: 0, cajas: 0 });
  });

  it("cuenta cajas completas de las unidades base sin inventar cajas sin presentación", () => {
    expect(
      salesLineMeasures({
        unit: "CAJA",
        quantity: 14,
        unitQuantity: null,
        unitsPerBox: 6,
      })
    ).toEqual({ kilos: 0, cajas: 2 });
    expect(
      salesLineMeasures({
        unit: "CAJA",
        quantity: 14,
        unitQuantity: null,
        unitsPerBox: null,
      })
    ).toEqual({ kilos: 0, cajas: 0 });
  });
});
