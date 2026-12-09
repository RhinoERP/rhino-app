import { describe, expect, it } from "vitest";
import { cashRefundAmount } from "./cash-refund";

describe("cashRefundAmount", () => {
  it("reintegro en efectivo sale de la caja", () => {
    expect(cashRefundAmount("cash", 500, [])).toBe(500);
  });
  it("medio original de venta en efectivo sale de la caja", () => {
    expect(
      cashRefundAmount("original_payment", 2702.7, [
        { payment_method: "efectivo", amount: 16_256.9 },
      ])
    ).toBe(2702.7);
  });
  it("medio original de venta con tarjeta no toca la caja", () => {
    expect(
      cashRefundAmount("original_payment", 100, [
        { payment_method: "tarjeta_debito", amount: 100 },
      ])
    ).toBe(0);
  });
  it("pago mixto: solo hasta lo cobrado en efectivo", () => {
    expect(
      cashRefundAmount("original_payment", 800, [
        { payment_method: "Efectivo", amount: 300 },
        { payment_method: "card", amount: 700 },
      ])
    ).toBe(300);
  });
  it("cuenta corriente o transferencia no tocan la caja", () => {
    expect(cashRefundAmount("accounts_receivable", 100, [])).toBe(0);
    expect(cashRefundAmount("bank_transfer", 100, [])).toBe(0);
  });
});
