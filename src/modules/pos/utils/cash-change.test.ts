import { describe, expect, it } from "vitest";
import { cashChange } from "./cash-change";

describe("vuelto de caja", () => {
  it("calcula la diferencia entre dinero entregado y total", () => {
    expect(cashChange(121, 200)).toBe(79);
    expect(cashChange(121, 121)).toBe(0);
  });

  it("rechaza entregas insuficientes y valores inválidos", () => {
    expect(cashChange(121, 100)).toBeNull();
    expect(cashChange(121, Number.NaN)).toBeNull();
  });
});
