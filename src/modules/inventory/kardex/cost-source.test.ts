import { describe, expect, it } from "vitest";
import {
  type ConfirmedLotInvoice,
  type CostEvidence,
  confirmedInvoiceCost,
  receivedLotCost,
  resolveConfirmedLotCost,
  resolveLotCost,
} from "./cost-source";

const price = (unitCost: number): CostEvidence => ({
  unitCost,
  currency: "ARS",
  capturedAt: "2026-12-01T12:00:00Z",
});

const invoice: ConfirmedLotInvoice = {
  netAmount: 1000,
  vatAmount: 210,
  internalTaxAmount: 100,
  receivedQuantity: 10,
  currency: "ARS",
  exchangeRate: null,
  confirmedAt: "2026-12-05T12:00:00Z",
};

describe("cost source precedence", () => {
  it("uses confirmed Consolidado before purchase and list", () => {
    expect(
      resolveLotCost({
        consolidated: price(120),
        purchase: price(110),
        listAtEntry: price(100),
        hasLinkedInvoice: true,
      })
    ).toEqual({
      unitCost: 120,
      source: "CONSOLIDADO",
      reconciled: true,
      estimated: false,
    });
  });

  it("does not mistake a linked invoice for a confirmed lot allocation", () => {
    expect(
      resolveLotCost({
        purchase: price(110),
        listAtEntry: price(100),
        hasLinkedInvoice: true,
      })
    ).toMatchObject({ unitCost: 110, source: "COMPRA", reconciled: false });
  });

  it("uses captured list cost as an explicitly unreconciled estimate", () => {
    expect(
      resolveLotCost({ listAtEntry: price(100), hasLinkedInvoice: false })
    ).toEqual({
      unitCost: 100,
      source: "LISTA",
      reconciled: false,
      estimated: true,
    });
  });

  it("does not turn missing or unconverted costs into zero", () => {
    expect(
      resolveLotCost({
        consolidated: { ...price(120), currency: "USD" },
        hasLinkedInvoice: true,
      })
    ).toEqual({
      unitCost: null,
      source: "SIN_COSTO",
      reconciled: false,
      estimated: true,
    });
  });

  it("accepts a real zero-cost allocation as known cost", () => {
    expect(
      resolveLotCost({ consolidated: price(0), hasLinkedInvoice: true })
    ).toMatchObject({ unitCost: 0, source: "CONSOLIDADO", reconciled: true });
  });
});

describe("confirmed invoice cost", () => {
  it("takes saved net and internal taxes; never adds VAT or simulated discounts", () => {
    expect(confirmedInvoiceCost(invoice)).toEqual({
      unitCost: 110,
      currency: "ARS",
      capturedAt: invoice.confirmedAt,
    });
  });

  it("recalculates the lot from the new confirmation instead of its receipt cost", () => {
    const fallback = { purchase: price(90), hasLinkedInvoice: true };
    expect(resolveConfirmedLotCost(null, fallback)).toMatchObject({
      unitCost: 90,
      source: "COMPRA",
      reconciled: false,
    });
    expect(resolveConfirmedLotCost(invoice, fallback)).toMatchObject({
      unitCost: 110,
      source: "CONSOLIDADO",
      reconciled: true,
    });
    expect(
      resolveConfirmedLotCost({ ...invoice, netAmount: 1200 }, fallback)
    ).toMatchObject({ unitCost: 130, source: "CONSOLIDADO" });
  });

  it("requires the saved rate for a USD invoice", () => {
    expect(
      confirmedInvoiceCost({ ...invoice, currency: "USD", exchangeRate: 1000 })
    ).toMatchObject({ unitCost: 110_000, currency: "ARS" });
    expect(
      resolveConfirmedLotCost(
        { ...invoice, currency: "USD" },
        { purchase: price(90), hasLinkedInvoice: true }
      )
    ).toMatchObject({ unitCost: null, reconciled: false });
  });

  it("rejects invalid allocations rather than inventing a historical cost", () => {
    expect(
      confirmedInvoiceCost({ ...invoice, receivedQuantity: 0 })
    ).toBeNull();
    expect(
      confirmedInvoiceCost({ ...invoice, vatAmount: Number.NaN })
    ).toBeNull();
  });
});

describe("receipt cost", () => {
  it("uses the captured receipt price until an invoice allocation is confirmed", () => {
    const receipt = receivedLotCost({
      unitCost: 90,
      currency: "ARS",
      exchangeRate: null,
      receivedAt: "2026-12-01T12:00:00Z",
    });
    expect(
      resolveConfirmedLotCost(null, {
        purchase: receipt,
        listAtEntry: price(80),
        hasLinkedInvoice: false,
      })
    ).toMatchObject({ unitCost: 90, source: "COMPRA", reconciled: false });
  });

  it("does not silently treat USD as ARS", () => {
    const receipt = {
      unitCost: 2,
      currency: "USD",
      exchangeRate: null,
      receivedAt: "2026-12-01T12:00:00Z",
    };
    expect(receivedLotCost(receipt)).toBeNull();
    expect(receivedLotCost({ ...receipt, exchangeRate: 1000 })).toMatchObject({
      unitCost: 2000,
      currency: "ARS",
    });
  });
});
