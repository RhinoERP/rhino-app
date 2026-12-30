import { describe, expect, it } from "vitest";
import { costSales, marginTotals } from "./costs";
import { applyProfitability, weightedDays } from "./profitability";

const line = {
  date: "2026-12-10",
  productId: "p",
  product: "Queso",
  category: "Quesos",
  customer: "Ana",
  seller: "Brian",
  channel: "Distribución",
  qty: 10,
  amount: 1000,
};

describe("rentabilidad", () => {
  it("resta notas de crédito, impuestos y costo financiero", () => {
    const lookups = new Map([["p", () => 60]]);
    const costed = costSales(
      [line, { ...line, qty: 0, amount: -100, creditNote: true }],
      lookups
    );
    const lines = applyProfitability(
      costed,
      { iibbPct: 3, bankTaxPct: 1, monthlyRatePct: 3, supplierDays: 15 },
      {
        customerDays: new Map([["Ana", 30]]),
        defaultCustomerDays: 20,
        supplierDays: 15,
      }
    );
    const t = marginTotals(lines);
    expect(t.amount).toBe(900);
    expect(t.cost).toBe(600);
    expect(t.margin).toBe(300);
    expect(t.creditNotes).toBe(-100);
    expect(t.taxes).toBeCloseTo(36);
    // 0,1% diario × (1000×30 − 600×15) + 0,1% × (−100×30) = 21 − 3 = 18
    expect(t.financial).toBeCloseTo(18);
    expect(t.economic).toBeCloseTo(264);
    expect(t.adjusted).toBeCloseTo(246);
    expect(t.adjustedPct).toBeCloseTo(246 / 900);
  });

  it("el mostrador cobra en el momento", () => {
    const [l] = applyProfitability(
      costSales(
        [{ ...line, channel: "Mostrador" }],
        new Map([["p", () => 60]])
      ),
      { iibbPct: 0, bankTaxPct: 0, monthlyRatePct: 3, supplierDays: 30 },
      { customerDays: new Map(), defaultCustomerDays: 30, supplierDays: 30 }
    );
    expect(l.financial).toBeCloseTo(-18);
  });

  it("días ponderados", () => {
    expect(
      weightedDays([
        { issued: "2026-12-01", paid: "2026-12-11", amount: 100 },
        { issued: "2026-12-01", paid: "2026-12-31", amount: 300 },
      ])
    ).toBe(25);
  });
});
