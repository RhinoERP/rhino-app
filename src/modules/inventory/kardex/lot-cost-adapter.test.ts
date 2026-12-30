import { describe, expect, it } from "vitest";
import { capturedListCost } from "./lot-cost-adapter";

describe("captured list reference", () => {
  it("reads only a genuine historical ARS list reference", () => {
    expect(
      capturedListCost({
        listReference: { net_price: 35, currency: "ARS" },
        capturedAt: "2026-12-01T12:00:00Z",
      })
    ).toEqual({
      unitCost: 35,
      currency: "ARS",
      capturedAt: "2026-12-01T12:00:00Z",
    });
    expect(
      capturedListCost({ listReference: null, capturedAt: "2026-12-01" })
    ).toBeNull();
    expect(
      capturedListCost({
        listReference: { net_price: 1, currency: "USD" },
        capturedAt: "2026-12-01",
      })
    ).toBeNull();
  });
});
