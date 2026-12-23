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
  purchase_receipt_item_id: null,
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
      openingCosts: new Map(),
      receiptCosts: new Map(),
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

  it("keeps opening stock out of period entries when there are no movements", () => {
    const result = calculateReport({
      productId: "product-1",
      method: "LOTE",
      openings: [opening],
      lots: [lot],
      captures: [],
      movements: [],
      openingCosts: new Map(),
      receiptCosts: new Map(),
      transferItems: [],
    });
    const ranged = rangeKardex({
      rows: result.rows,
      from: "2026-12-01",
      to: "2026-12-31",
      warehouseId: lot.warehouse_id,
      page: 1,
      incomplete: false,
    });
    expect(ranged.opening).toEqual({ quantity: 10, value: 500 });
    expect(ranged.ending).toEqual({ quantity: 10, value: 500 });
    expect(ranged.totals.quantityIn).toBe(0);
    expect(ranged.rowCount).toBe(0);
  });

  it("applies a confirmed invoice to its receipt, not the opening or other entries", () => {
    const receiptCapture = {
      ...capture,
      movement_id: "receipt-1",
      purchase_receipt_item_id: "receipt-item-1",
      captured_at: "2026-12-20T13:00:00Z",
    } as Capture;
    const receiptMovement = {
      ...movement,
      id: "receipt-1",
      previous_stock: 10,
      new_stock: 20,
      unit_quantity: 0,
      source: "PURCHASE",
      type: "INBOUND",
      purchase_receipt_id: "receipt-header-1",
    } as Movement;
    const common = {
      productId: "product-1",
      method: "LOTE" as const,
      openings: [opening],
      lots: [lot],
      captures: [receiptCapture, capture],
      movements: [
        receiptMovement,
        { ...movement, previous_stock: 20, new_stock: 10 } as Movement,
      ],
      transferItems: [],
    };
    const receiptCosts = new Map([
      [
        "receipt-item-1",
        {
          receiptItemId: "receipt-item-1",
          purchaseOrderId: "purchase-1",
          receiptId: "receipt-1",
          purchaseLabel: "Compra 1",
          receivedQuantity: 10,
          unitCost: 60,
          source: "FACTURA" as const,
          reconciled: true,
          estimated: false,
          snapshotId: null,
          confirmedAt: at,
        },
      ],
    ]);
    const rows = calculateReport({
      ...common,
      openingCosts: new Map(),
      receiptCosts,
    }).rows;
    expect(rows[1]).toMatchObject({ valueIn: 600, balanceValue: 1100 });
    expect(rows[2]).toMatchObject({ valueOut: 550, balanceValue: 550 });
  });

  it("keeps separate receipt costs in one lot and shares one item cost across variants", () => {
    const emptyOpening = {
      ...opening,
      quantity: 0,
      unit_quantity: 0,
      list_unit_cost: null,
    } as Opening;
    const receiptEvent = (
      id: string,
      itemId: string,
      lotId: string,
      previous: number
    ) => ({
      capture: {
        ...capture,
        movement_id: id,
        lot_id: lotId,
        purchase_receipt_item_id: itemId,
        captured_at: `2026-12-21T${String(12 + previous / 10).padStart(2, "0")}:00:00Z`,
      } as Capture,
      movement: {
        ...movement,
        id,
        lot_id: lotId,
        previous_stock: previous,
        new_stock: previous + 10,
        unit_quantity: 0,
        source: "PURCHASE",
        type: "INBOUND",
        purchase_receipt_id: "receipt-header",
      } as Movement,
    });
    const first = receiptEvent("receipt-one", "item-one", lot.id, 0);
    const secondLot = {
      ...lot,
      id: "lot-variant-b",
      product_variant_id: "variant-b",
    } as Lot;
    const sharedVariant = receiptEvent(
      "receipt-variant",
      "item-one",
      secondLot.id,
      0
    );
    const second = receiptEvent("receipt-two", "item-two", lot.id, 10);
    const receiptCosts = new Map([
      [
        "item-one",
        {
          receiptItemId: "item-one",
          purchaseOrderId: "purchase-one",
          receiptId: "receipt-one",
          purchaseLabel: "Compra 1",
          receivedQuantity: 10,
          unitCost: 60,
          source: "FACTURA" as const,
          reconciled: true,
          estimated: false,
          snapshotId: null,
          confirmedAt: at,
        },
      ],
      [
        "item-two",
        {
          receiptItemId: "item-two",
          purchaseOrderId: "purchase-two",
          receiptId: "receipt-two",
          purchaseLabel: "Compra 2",
          receivedQuantity: 10,
          unitCost: 80,
          source: "FACTURA" as const,
          reconciled: true,
          estimated: false,
          snapshotId: null,
          confirmedAt: at,
        },
      ],
    ]);
    const result = calculateReport({
      productId: "product-1",
      method: "LOTE",
      openings: [
        emptyOpening,
        {
          ...emptyOpening,
          id: "lot-variant-b",
          lot_id: secondLot.id,
          product_variant_id: "variant-b",
        } as Opening,
      ],
      lots: [lot, secondLot],
      captures: [first.capture, sharedVariant.capture, second.capture],
      movements: [first.movement, sharedVariant.movement, second.movement],
      openingCosts: new Map(),
      receiptCosts,
      transferItems: [],
    });
    expect(result.rows.map((row) => row.valueIn)).toEqual([600, 600, 800]);
    expect(result.final.value).toBe(2000);
  });

  it("does not label a confirmed but unconvertible invoice as a priced entry", () => {
    const openingCosts = new Map([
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
      openingCosts,
      receiptCosts: new Map(),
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
        openingCosts: new Map(),
        receiptCosts: new Map(),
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
