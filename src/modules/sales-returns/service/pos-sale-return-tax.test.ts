import { describe, expect, it } from "vitest";
import {
  calculatePosSaleReturnableAmount,
  calculatePosSaleReturnTaxAmount,
  calculatePosSaleReturnTotalAmount,
} from "./pos-sale-return-tax";

describe("calculatePosSaleReturnTaxAmount", () => {
  it("includes the full item tax in a full return", () => {
    expect(
      calculatePosSaleReturnTaxAmount({
        taxSnapshots: [{ tax_amount: 9765 }],
        soldQuantity: 1,
        previouslyReturnedQuantity: 0,
        returnQuantity: 1,
      })
    ).toBe(9765);
  });

  it("shows the full tax-inclusive amount as returnable", () => {
    expect(
      calculatePosSaleReturnableAmount({
        netAmount: 46_500,
        taxSnapshots: [{ tax_amount: 9765 }],
        soldQuantity: 1,
        previouslyReturnedQuantity: 0,
        availableQuantity: 1,
      })
    ).toBe(56_265);
    expect(calculatePosSaleReturnTotalAmount(46_500, 9765)).toBe(56_265);
  });

  it("allocates tax proportionally for partial returns", () => {
    expect(
      calculatePosSaleReturnTaxAmount({
        taxSnapshots: [{ tax_amount: 9765 }],
        soldQuantity: 1,
        previouslyReturnedQuantity: 0,
        returnQuantity: 0.5,
      })
    ).toBe(4882.5);
  });

  it("preserves all cents when the same item is returned in multiple parts", () => {
    const firstPart = calculatePosSaleReturnTaxAmount({
      taxSnapshots: [{ tax_amount: 0.01 }],
      soldQuantity: 3,
      previouslyReturnedQuantity: 0,
      returnQuantity: 1,
    });
    const secondPart = calculatePosSaleReturnTaxAmount({
      taxSnapshots: [{ tax_amount: 0.01 }],
      soldQuantity: 3,
      previouslyReturnedQuantity: 1,
      returnQuantity: 1,
    });
    const finalPart = calculatePosSaleReturnTaxAmount({
      taxSnapshots: [{ tax_amount: 0.01 }],
      soldQuantity: 3,
      previouslyReturnedQuantity: 2,
      returnQuantity: 1,
    });

    expect(firstPart + secondPart + finalPart).toBe(0.01);
  });

  it("adds separate tax snapshots and caps the allocation at the sold quantity", () => {
    expect(
      calculatePosSaleReturnTaxAmount({
        taxSnapshots: [{ tax_amount: 21 }, { tax_amount: 3 }],
        soldQuantity: 2,
        previouslyReturnedQuantity: 1,
        returnQuantity: 4,
      })
    ).toBe(12);
  });
});
