import { describe, expect, it } from "vitest";
import { paymentLabel } from "./payment-label";

describe("paymentLabel", () => {
  it("traduce los códigos que guarda la caja", () => {
    expect(paymentLabel("CASH")).toBe("Efectivo");
    expect(paymentLabel("DEBIT_CARD")).toBe("Tarjeta de débito");
    expect(paymentLabel("TRANSFER")).toBe("Transferencia");
    expect(paymentLabel("efectivo")).toBe("Efectivo");
  });
  it("deja igual lo que no conoce", () => {
    expect(paymentLabel("Bitcoin")).toBe("Bitcoin");
  });
});
