import { describe, expect, it } from "vitest";
import { billingProgressState } from "./billing-progress";

describe("colores del avance de facturación", () => {
  it("usa rojo debajo de 35%, amarillo entre 35% y 65%, y verde sobre 65%", () => {
    expect(billingProgressState(34, 100)?.tone).toBe("red");
    expect(billingProgressState(35, 100)?.tone).toBe("yellow");
    expect(billingProgressState(65, 100)?.tone).toBe("yellow");
    expect(billingProgressState(66, 100)?.tone).toBe("green");
    expect(billingProgressState(34.9, 100)).toMatchObject({
      tone: "red",
      percentage: 34,
    });
    expect(billingProgressState(65.1, 100)).toMatchObject({
      tone: "green",
      percentage: 66,
    });
  });

  it("no inventa porcentaje sin meta y limita solo el ancho visual", () => {
    expect(billingProgressState(30, 0)).toBeNull();
    expect(billingProgressState(0, 0)).toBeNull();
    expect(billingProgressState(150, 100)).toEqual({
      percentage: 150,
      fill: 100,
      tone: "green",
    });
  });
});
