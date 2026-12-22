import { describe, expect, it } from "vitest";
import type { Capture, Lot, Movement, Opening } from "./kardex-data.service";
import { calculateReport, ledgerEvents, rangeKardex } from "./kardex-report";

const at = "2026-12-20T12:00:00Z";
const lot = {
  id: "lot-1",
  lot_number: "A",
  product_variant_id: null,
  warehouse_id: "warehouse-1",
  quantity_available: 8,
} as Lot;
const opening = {
  lot_id: lot.id,
  product_id: "product-1",
  product_variant_id: null,
  warehouse_id: lot.warehouse_id,
  quantity: 10,
  unit_quantity: 2,
  list_unit_cost: 50,
  list_currency: "ARS",
  captured_at: at,
} as Opening;
const capture = {
  movement_id: "sale-1",
  lot_id: lot.id,
  organization_id: "org-1",
  captured_at: "2026-12-21T12:00:00Z",
  receipt_unit_cost: null,
  receipt_currency: null,
  list_unit_cost: null,
  list_currency: null,
} as Capture;
const movement = {
  id: "sale-1",
  lot_id: lot.id,
  warehouse_id: lot.warehouse_id,
  new_stock: 8,
  previous_stock: 10,
  unit_quantity: -1,
  source: "SALE",
  type: "OUTBOUND",
  reason: "Venta 1",
} as Movement;

describe("Kardex report from captured movements", () => {
  it("replays opening + sale without reusing today's list price", () => {
    const input = {
      productId: "product-1",
      method: "LOTE" as const,
      openings: [opening],
      lots: [lot],
      captures: [capture],
      movements: [movement],
      costs: new Map(),
      transferItems: [],
    };
    const result = calculateReport(input);
    expect(result.final).toEqual({ quantity: 8, value: 400, unitCost: 50 });
    expect(result.rows.at(-1)).toMatchObject({
      valueOut: 100,
      balanceUnitQuantity: 1,
      warehouseBalanceQuantity: 8,
    });
    const ranged = rangeKardex({
      rows: result.rows,
      from: "2026-12-21",
      to: "2026-12-21",
      warehouseId: lot.warehouse_id,
      page: 1,
      incomplete: false,
    });
    expect(ranged.opening).toEqual({ quantity: 10, value: 500 });
    expect(ranged.ending).toEqual({ quantity: 8, value: 400 });
    expect(ranged.totals.valueOut).toBe(100);
  });

  it("recalculates prior sales from the confirmed lot invoice", () => {
    const common = {
      productId: "product-1",
      method: "LOTE" as const,
      openings: [opening],
      lots: [lot],
      captures: [capture],
      movements: [movement],
      transferItems: [],
    };
    const costs = new Map([
      [
        lot.id,
        {
          lotId: lot.id,
          unitCost: 60,
          source: "CONSOLIDADO" as const,
          reconciled: true,
          estimated: false,
          snapshotId: null,
          purchaseOrderId: "purchase-1",
          confirmedAt: at,
        },
      ],
    ]);
    expect(calculateReport({ ...common, costs }).rows.at(-1)).toMatchObject({
      valueOut: 120,
      balanceValue: 480,
    });
  });

  it("does not label a confirmed but unconvertible invoice as a priced entry", () => {
    const costs = new Map([
      [
        lot.id,
        {
          lotId: lot.id,
          unitCost: null,
          source: "SIN_COSTO" as const,
          reconciled: false,
          estimated: true,
          snapshotId: null,
          purchaseOrderId: "purchase-1",
          confirmedAt: at,
        },
      ],
    ]);
    const input = {
      productId: "product-1",
      method: "LOTE" as const,
      openings: [opening],
      lots: [lot],
      captures: [capture],
      movements: [movement],
      transferItems: [],
      costs,
    };
    expect(ledgerEvents(input).openings[0].unitCost).toBeNull();
    expect(calculateReport(input).final.value).toBeNull();
  });

  it("hides monetary totals when any stock movement has no cost", () => {
    const result = rangeKardex({
      rows: calculateReport({
        productId: "product-1",
        method: "LOTE",
        openings: [opening],
        lots: [lot],
        captures: [capture],
        movements: [movement],
        costs: new Map(),
        transferItems: [],
      }).rows,
      from: "2026-12-21",
      to: "2026-12-21",
      warehouseId: null,
      page: 1,
      incomplete: true,
    });
    expect(result.opening.value).toBeNull();
    expect(result.ending.value).toBeNull();
    expect(result.ending.quantity).toBe(8);
  });
});
