import { describe, expect, it } from "vitest";
import type { Capture, Lot, Movement, Opening } from "./kardex-data.service";
import { replayHistoricalOpenings } from "./kardex-history";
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

function recordedPurchase(
  id: string,
  date: string,
  previous: number,
  next: number
) {
  return {
    movement: {
      ...movement,
      id,
      created_at: date,
      source: "PURCHASE",
      type: "INBOUND",
      purchase_receipt_id: id,
      previous_stock: previous,
      new_stock: next,
      unit_quantity: null,
    } as Movement,
    capture: {
      ...capture,
      movement_id: id,
      captured_at: date,
      receipt_unit_cost: 1253.64,
      receipt_currency: "ARS",
    } as Capture,
  };
}

describe("Kardex report from captured movements", () => {
  it("replays 304 + 90 + 108 as 502 without adding the activation photo twice", () => {
    const first = recordedPurchase(
      "purchase-1",
      "2026-12-02T13:21:00Z",
      304,
      394
    );
    const second = recordedPurchase(
      "purchase-2",
      "2026-12-02T13:31:00Z",
      394,
      502
    );
    const captures = [
      { ...first.capture, receipt_unit_cost: 1010 },
      second.capture,
    ];
    const movements = [second.movement, first.movement];
    const replay = replayHistoricalOpenings(
      [{ ...opening, quantity: 502 }],
      movements,
      captures,
      at
    );
    const book = calculateReport({
      productId: "product-1",
      method: "LOTE",
      lots: [lot],
      movements,
      captures,
      ...replay,
      openingCosts: new Map(),
      receiptCosts: new Map(),
      transferItems: [],
    });
    const range = rangeKardex({
      rows: book.rows,
      from: "2026-12-01",
      to: "2026-12-24",
      warehouseId: null,
      page: 1,
    });
    expect(replay.discrepancies.size).toBe(0);
    expect(range.opening).toEqual({ quantity: 304, value: null });
    expect(range.totals).toMatchObject({
      quantityIn: 198,
      valueIn: 226_293.12,
      pendingIn: 0,
      valueOut: 0,
    });
    expect(range.ending).toEqual({ quantity: 502, value: null });
    expect(
      range.rows.map((row) => [row.kind, row.quantityIn, row.unitCost])
    ).toEqual([
      ["COMPRA", 90, 1010],
      ["COMPRA", 108, 1253.64],
    ]);
    expect(book.issues[0]).toMatchObject({
      type: "MISSING_COST",
      movementId: `opening:${lot.id}`,
    });
  });

  it("keeps activation-only stock separate and excludes a photo taken after the requested cutoff", () => {
    const historical = recordedPurchase(
      "purchase-1",
      "2026-12-02T13:21:00Z",
      0,
      90
    );
    const oldLot = {
      ...lot,
      id: "imported",
      product_variant_id: "variant-b",
      warehouse_id: "warehouse-2",
    };
    const otherOpening = {
      ...opening,
      lot_id: oldLot.id,
      product_variant_id: oldLot.product_variant_id,
      warehouse_id: oldLot.warehouse_id,
      quantity: 304,
    };
    const movements = [historical.movement];
    const captures = [historical.capture];
    const replay = replayHistoricalOpenings(
      [{ ...opening, quantity: 90 }, otherOpening],
      movements,
      captures,
      at
    );
    const book = calculateReport({
      productId: "product-1",
      method: "PEPS",
      lots: [lot, oldLot],
      movements,
      captures,
      ...replay,
      openingCosts: new Map(),
      receiptCosts: new Map(),
      transferItems: [],
    });
    const filters = {
      rows: book.rows,
      from: "2026-12-01",
      page: 1,
    };
    expect(
      rangeKardex({ ...filters, warehouseId: null, to: "2026-12-02" }).ending
        .quantity
    ).toBe(90);
    const secondWarehouse = rangeKardex({
      ...filters,
      warehouseId: "warehouse-2",
      to: "2026-12-24",
    });
    expect(secondWarehouse.opening.quantity).toBe(304);
    expect(secondWarehouse.ending.quantity).toBe(304);
    expect(secondWarehouse.rowCount).toBe(0);
  });

  it("does not infer an unknown receipt cost from another priced entry", () => {
    const receipt = recordedPurchase(
      "purchase-1",
      "2026-12-21T13:00:00Z",
      10,
      20
    );
    const book = calculateReport({
      productId: "product-1",
      method: "PPP",
      lots: [lot],
      openings: [opening],
      movements: [receipt.movement],
      captures: [{ ...receipt.capture, receipt_unit_cost: null }],
      openingCosts: new Map(),
      receiptCosts: new Map(),
      transferItems: [],
    });
    expect(book.rows.at(-1)).toMatchObject({
      balanceQuantity: 20,
      costSource: "SIN_COSTO",
    });
    expect(book.final.value).toBeNull();
  });

  it("detects a gap between recorded balances and the activation snapshot", () => {
    const receipt = recordedPurchase(
      "purchase-1",
      "2026-12-02T13:00:00Z",
      30,
      50
    );
    const replay = replayHistoricalOpenings(
      [{ ...opening, quantity: 60 }],
      [receipt.movement],
      [receipt.capture],
      at
    );
    expect(replay.discrepancies.has(lot.id)).toBe(true);
    expect(replay.openings[0].quantity).toBe(30);
    expect(replay.openings[0].list_unit_cost).toBeNull();
  });

  it("uses the Argentina calendar day even when UTC has rolled over", () => {
    const purchase = recordedPurchase(
      "purchase-1",
      "2026-12-22T01:10:00Z",
      10,
      20
    );
    const book = calculateReport({
      productId: "product-1",
      method: "LOTE",
      lots: [lot],
      openings: [opening],
      movements: [purchase.movement],
      captures: [purchase.capture],
      openingCosts: new Map(),
      receiptCosts: new Map(),
      transferItems: [],
    });
    expect(
      rangeKardex({
        rows: book.rows,
        from: "2026-12-21",
        to: "2026-12-21",
        warehouseId: null,
        page: 1,
      }).rowCount
    ).toBe(1);
  });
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

  it("keeps a known opening and known entries when a later adjustment has no cost", () => {
    const newLot = { ...lot, id: "unknown" };
    const purchase = recordedPurchase(
      "known-purchase",
      "2026-12-21T11:00:00Z",
      10,
      11
    );
    const adjustment = {
      ...movement,
      id: "adjustment",
      lot_id: newLot.id,
      previous_stock: 0,
      new_stock: 5,
      source: "MANUAL",
      type: "ADJUSTMENT",
      unit_quantity: null,
    } as Movement;
    const result = rangeKardex({
      rows: calculateReport({
        productId: "product-1",
        method: "LOTE",
        openings: [opening],
        lots: [lot, newLot],
        captures: [
          purchase.capture,
          { ...capture, movement_id: adjustment.id, lot_id: newLot.id },
        ],
        movements: [purchase.movement, adjustment],
        openingCosts: new Map(),
        receiptCosts: new Map(),
        transferItems: [],
      }).rows,
      from: "2026-12-21",
      to: "2026-12-21",
      warehouseId: null,
      page: 1,
    });
    expect(result.opening.value).toBe(500);
    expect(result.totals).toMatchObject({
      quantityIn: 6,
      valueIn: 1253.64,
      pendingIn: 1,
      valueOut: 0,
    });
    expect(result.rows.map((row) => row.visibleBalanceValue)).toEqual([
      1753.64,
      null,
    ]);
    expect(result.ending.value).toBeNull();
    expect(result.ending.quantity).toBe(16);
  });

  it.each([
    "LOTE",
    "PPP",
    "PEPS",
  ] as const)("values a linked return at the original sale cost and an adjustment at the prior cost (%s)", (method) => {
    const first = recordedPurchase("first", "2026-12-21T10:00:00Z", 0, 3);
    const second = recordedPurchase("second", "2026-12-21T12:00:00Z", 0, 3);
    const sale = {
      ...movement,
      previous_stock: 3,
      new_stock: 0,
      unit_quantity: null,
    };
    const returned = {
      ...sale,
      id: "return",
      source: "RETURN",
      type: "INBOUND",
      previous_stock: 3,
      new_stock: 4,
    } as Movement;
    const adjustment = {
      ...returned,
      id: "adjustment",
      source: "MANUAL",
      type: "ADJUSTMENT",
      previous_stock: 4,
      new_stock: 5,
    } as Movement;
    const book = calculateReport({
      productId: "product-1",
      method,
      openings: [],
      lots: [lot],
      movements: [first.movement, sale, second.movement, returned, adjustment],
      captures: [
        { ...first.capture, receipt_unit_cost: 100 },
        { ...capture, captured_at: "2026-12-21T11:00:00Z" },
        { ...second.capture, receipt_unit_cost: 200 },
        {
          ...capture,
          movement_id: returned.id,
          captured_at: "2026-12-21T13:00:00Z",
        },
        {
          ...capture,
          movement_id: adjustment.id,
          captured_at: "2026-12-21T14:00:00Z",
          list_unit_cost: 999,
          list_currency: "ARS",
        },
      ],
      returnOrigins: new Map([[returned.id, sale.id]]),
      openingCosts: new Map(),
      receiptCosts: new Map(),
      transferItems: [],
    });
    expect(book.rows.slice(-2)).toMatchObject([
      { kind: "DEVOLUCIÓN", costSource: "COSTO_ORIGINAL", unitCost: 100 },
      { kind: "AJUSTE", costSource: "COSTO_PREVIO", unitCost: 175 },
    ]);
  });

  it("uses a return's previous lot cost without an invoice and leaves unrelated returns pending", () => {
    const otherLot = { ...lot, id: "other" };
    const first = recordedPurchase("first", "2026-12-21T10:00:00Z", 0, 3);
    const inbound = {
      ...movement,
      id: "known-return",
      source: "RETURN",
      type: "INBOUND",
      previous_stock: 3,
      new_stock: 4,
      unit_quantity: null,
    } as Movement;
    const unknown = {
      ...inbound,
      id: "unknown-return",
      lot_id: otherLot.id,
      previous_stock: 0,
      new_stock: 1,
      reentry_source_lot_id: "out-of-scope",
    };
    const book = calculateReport({
      productId: "product-1",
      method: "LOTE",
      openings: [],
      lots: [lot, otherLot],
      movements: [first.movement, inbound, unknown],
      captures: [
        first.capture,
        {
          ...capture,
          movement_id: inbound.id,
          captured_at: "2026-12-21T11:00:00Z",
        },
        {
          ...capture,
          movement_id: unknown.id,
          lot_id: otherLot.id,
          captured_at: "2026-12-21T12:00:00Z",
          list_unit_cost: 999,
          list_currency: "ARS",
        },
      ],
      openingCosts: new Map(),
      receiptCosts: new Map(),
      transferItems: [],
    });
    expect(book.rows.slice(-2)).toMatchObject([
      { costSource: "COSTO_PREVIO", valueIn: 1253.64 },
      { costSource: "SIN_COSTO" },
    ]);
    const result = rangeKardex({
      rows: book.rows,
      from: "2026-12-21",
      to: "2026-12-21",
      warehouseId: null,
      page: 1,
    });
    expect(result.totals).toMatchObject({
      valueIn: 5014.56,
      pendingIn: 1,
      valueOut: 0,
    });
  });

  it.each([
    "LOTE",
    "PPP",
    "PEPS",
  ] as const)("revalues a historical adjustment, its sale and return (%s)", (method) => {
    const adjustment = {
      ...movement,
      id: "historical-adjustment",
      type: "ADJUSTMENT",
      source: "MANUAL",
      previous_stock: 0,
      new_stock: 30,
      unit_quantity: null,
    } as Movement;
    const sale = {
      ...movement,
      previous_stock: 30,
      new_stock: 0,
      unit_quantity: null,
    };
    const returned = {
      ...sale,
      id: "historical-return",
      source: "RETURN",
      type: "INBOUND",
      previous_stock: 0,
      new_stock: 9,
    } as Movement;
    const input = {
      productId: "product-1",
      method,
      openings: [],
      lots: [lot],
      movements: [adjustment, sale, returned],
      returnOrigins: new Map([[returned.id, sale.id]]),
      captures: [
        {
          ...capture,
          movement_id: adjustment.id,
          captured_at: "2026-12-21T10:00:00Z",
        },
        { ...capture, captured_at: "2026-12-21T11:00:00Z" },
        {
          ...capture,
          movement_id: returned.id,
          captured_at: "2026-12-21T12:00:00Z",
        },
      ],
      openingCosts: new Map(),
      receiptCosts: new Map(),
      transferItems: [],
    };
    expect(calculateReport(input).final).toMatchObject({
      quantity: 9,
      value: null,
    });
    const priced = calculateReport({
      ...input,
      manualCosts: new Map([[adjustment.id, 75.25]]),
    });
    expect(priced.rows[0]).toMatchObject({
      costSource: "COSTO_INFORMADO",
      valueIn: 2257.5,
    });
    expect(priced.rows[1].valueOut).toBe(2257.5);
    expect(priced.rows[2]).toMatchObject({
      costSource: "COSTO_ORIGINAL",
      valueIn: 677.25,
    });
    expect(priced.final).toEqual({
      quantity: 9,
      value: 677.25,
      unitCost: 75.25,
    });
  });

  it("uses the recorded adjustment cost before prior lot or list prices and does not override purchases", () => {
    const purchase = recordedPurchase(
      "purchase",
      "2026-12-21T10:00:00Z",
      10,
      11
    );
    const adjustment = {
      ...movement,
      id: "adjustment",
      type: "INBOUND",
      source: "MANUAL",
      previous_stock: 11,
      new_stock: 13,
      unit_quantity: null,
    } as Movement;
    const priced = calculateReport({
      productId: "product-1",
      method: "LOTE",
      openings: [opening],
      lots: [lot],
      movements: [purchase.movement, adjustment],
      captures: [
        purchase.capture,
        {
          ...capture,
          movement_id: adjustment.id,
          list_unit_cost: 999,
          list_currency: "ARS",
        },
      ],
      manualCosts: new Map([
        [purchase.movement.id, 777],
        [adjustment.id, 0],
      ]),
      openingCosts: new Map(),
      receiptCosts: new Map(),
      transferItems: [],
    });
    expect(priced.rows[1]).toMatchObject({
      costSource: "COMPRA",
      unitCost: 1253.64,
    });
    expect(priced.rows[2]).toMatchObject({
      costSource: "COSTO_INFORMADO",
      unitCost: 0,
    });
  });
});
