import { describe, expect, it } from "vitest";
import {
  capturedListCost,
  resolveStoredLotCost,
  type StoredLotCost,
} from "./lot-cost-adapter";

const stored: StoredLotCost = {
  snapshot: {
    quantity: 10,
    receiptUnitCost: 90,
    receiptCurrency: "ARS",
    receivedAt: "2026-12-01T12:00:00Z",
    listAtEntry: {
      unitCost: 80,
      currency: "ARS",
      capturedAt: "2026-12-01T12:00:00Z",
    },
  },
  confirmation: null,
  invoiceRate: null,
  receiptRate: null,
  hasLinkedInvoice: false,
};

describe("stored lot cost resolution", () => {
  it("keeps an unconfirmed lot at its receipt price", () => {
    expect(resolveStoredLotCost(stored)).toMatchObject({
      unitCost: 90,
      source: "COMPRA",
      reconciled: false,
    });
  });

  it("recalculates from actual saved invoice amounts when confirmed or corrected", () => {
    const confirmed: StoredLotCost = {
      ...stored,
      confirmation: {
        netAmount: 1000,
        vatAmount: 210,
        internalTaxAmount: 100,
        currency: "ARS",
        confirmedAt: "2026-12-05T12:00:00Z",
      },
      hasLinkedInvoice: true,
    };
    expect(resolveStoredLotCost(confirmed)).toMatchObject({
      unitCost: 110,
      source: "CONSOLIDADO",
      reconciled: true,
    });
    expect(
      resolveStoredLotCost({
        ...confirmed,
        confirmation: {
          ...confirmed.confirmation,
          netAmount: 1200,
          vatAmount: 210,
          internalTaxAmount: 100,
          currency: "ARS",
          confirmedAt: "2026-12-05T12:00:00Z",
        },
      })
    ).toMatchObject({ unitCost: 130 });
  });

  it("uses only a genuinely captured list when no receipt cost is available", () => {
    expect(
      resolveStoredLotCost({
        ...stored,
        snapshot: stored.snapshot
          ? { ...stored.snapshot, receiptUnitCost: Number.NaN }
          : null,
      })
    ).toMatchObject({ unitCost: 80, source: "LISTA", estimated: true });
  });
});

describe("snapshot list cost", () => {
  it("reads only a real historical list reference, never the live list", () => {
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
