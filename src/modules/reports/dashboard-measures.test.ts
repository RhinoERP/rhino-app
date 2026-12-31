import { describe, expect, it } from "vitest";
import { salesLineMeasures } from "./dashboard-measures";

describe("cantidades del tablero por presentación", () => {
  it("usa el peso real para KG, sin confundir litros ni unidades", () => {
    expect(
      salesLineMeasures({
        product: { unit: "KG", weightPerUnit: 5, tracksStockUnits: true },
        quantity: 2,
        unitQuantity: 12.5,
      })
    ).toMatchObject({ kilos: 12.5, litros: 0, estimated: false });
    expect(
      salesLineMeasures({
        product: { unit: "LT" },
        quantity: 4,
        unitQuantity: 8,
      })
    ).toMatchObject({ kilos: 0, litros: 8, estimated: false });
  });

  it("usa la ficha solo para líneas sin equivalencia guardada", () => {
    const line = {
      product: { unit: "UN", weightPerUnit: 0.4 },
      quantity: 48,
      unitQuantity: null,
    };
    const legacy = salesLineMeasures(line);
    expect(legacy.kilos).toBeCloseTo(19.2);
    expect(legacy).toMatchObject({ litros: 0, estimated: true });

    expect(
      salesLineMeasures({
        ...line,
        product: { unit: "LT", weightPerUnit: 0.75 },
        snapshot: { unit: "UN", weightPerUnit: 0.25 },
      })
    ).toMatchObject({ unit: "UN", kilos: 12, litros: 0, estimated: false });
    expect(
      salesLineMeasures({ ...line, snapshot: { unit: "UN", weightPerUnit: 0 } })
    ).toMatchObject({ kilos: 0, litros: 0, estimated: false });
  });

  it("no trata cada pieza como un litro cuando hay doble seguimiento", () => {
    const product = { unit: "LT", tracksStockUnits: true, weightPerUnit: 0.75 };
    expect(
      salesLineMeasures({ product, quantity: 4, unitQuantity: null })
    ).toMatchObject({ kilos: 0, litros: 3, estimated: true });
    expect(
      salesLineMeasures({
        product: { ...product, weightPerUnit: null },
        quantity: 4,
        unitQuantity: null,
      })
    ).toMatchObject({ kilos: 0, litros: 0, estimated: false });
    expect(
      salesLineMeasures({ product, quantity: 4, unitQuantity: 0 })
    ).toMatchObject({ kilos: 0, litros: 0, estimated: false });
  });

  it("cuenta cajas completas de las unidades base sin inventar cajas sin presentación", () => {
    expect(
      salesLineMeasures({
        product: { unit: "CAJA", unitsPerBox: 6 },
        quantity: 14,
        unitQuantity: null,
      })
    ).toMatchObject({ kilos: 0, cajas: 2 });
    expect(
      salesLineMeasures({
        product: { unit: "CAJA" },
        quantity: 14,
        unitQuantity: null,
      })
    ).toMatchObject({ kilos: 0, cajas: 0 });
  });
});
