import type {
  OpeningCostDetail,
  ReceiptCostDetail,
} from "./kardex-costs.service";
import type { Capture, Lot, Movement, Opening } from "./kardex-data.service";
import {
  buildKardex,
  type KardexCostSource,
  type KardexMethod,
  type KardexMovement,
  type KardexOpening,
  type KardexRow,
} from "./kardex-engine";
import { isManualAdjustmentEntry } from "./manual-adjustment-cost";

export type ReportInput = {
  productId: string;
  method: KardexMethod;
  openings: Opening[];
  lots: Lot[];
  captures: Capture[];
  movements: Movement[];
  openingCosts: Map<string, OpeningCostDetail>;
  receiptCosts: Map<string, ReceiptCostDetail>;
  returnOrigins?: ReadonlyMap<string, string>;
  manualCosts?: ReadonlyMap<string, number>;
  transferItems: Array<{
    id: string;
    transfer_id: string;
    source_lot_id: string;
    destination_lot_id: string;
  }>;
};

function sourceForEntry(
  capture: Capture,
  cost: ReceiptCostDetail | undefined
): { unitCost: number | null; costSource: KardexCostSource } {
  if (cost?.confirmedAt) {
    return { unitCost: cost.unitCost, costSource: cost.source };
  }
  if (cost?.source === "COMPRA" && cost.unitCost !== null) {
    return { unitCost: cost.unitCost, costSource: cost.source };
  }
  if (
    capture.receipt_currency === "ARS" &&
    capture.receipt_unit_cost !== null
  ) {
    return { unitCost: capture.receipt_unit_cost, costSource: "COMPRA" };
  }
  if (capture.list_currency === "ARS" && capture.list_unit_cost !== null) {
    return { unitCost: capture.list_unit_cost, costSource: "LISTA" };
  }
  return { unitCost: null, costSource: "SIN_COSTO" };
}

function movementType(movement: Movement): string {
  if (movement.transfer_id) {
    return "TRANSFERENCIA";
  }
  if (movement.purchase_receipt_id || movement.source === "PURCHASE") {
    return "COMPRA";
  }
  if (movement.pos_sale_item_id || movement.type === "POS_SALE") {
    return "VENTA MOSTRADOR";
  }
  if (
    movement.sales_return_item_id ||
    movement.mercadolibre_return_item_id ||
    movement.source === "RETURN" ||
    movement.reentry_source_lot_id
  ) {
    return "DEVOLUCIÓN";
  }
  if (movement.mercadolibre_sale_item_id || movement.source === "SALE") {
    return "VENTA";
  }
  if (movement.type === "ADJUSTMENT" || movement.source === "MANUAL") {
    return "AJUSTE";
  }
  if (movement.source === "SYSTEM") {
    return "MOVIMIENTO DE STOCK";
  }
  return String(movement.source ?? movement.type);
}

function openingCost(
  opening: Opening,
  cost: OpeningCostDetail | undefined
): {
  unitCost: number | null;
  costSource: KardexCostSource;
} {
  if (cost?.confirmedAt || cost?.snapshotId) {
    return { unitCost: cost.unitCost, costSource: cost.source };
  }
  return {
    unitCost: opening.list_unit_cost,
    costSource: opening.list_unit_cost === null ? "SIN_COSTO" : "LISTA",
  };
}

export function ledgerEvents(input: ReportInput) {
  const lotById = new Map(input.lots.map((lot) => [lot.id, lot]));
  const captureByMovement = new Map(
    input.captures.map((capture) => [capture.movement_id, capture])
  );
  const transferKeys = new Map<string, string>();
  for (const item of input.transferItems) {
    transferKeys.set(`${item.transfer_id}:${item.source_lot_id}`, item.id);
    transferKeys.set(`${item.transfer_id}:${item.destination_lot_id}`, item.id);
  }
  const openings: KardexOpening[] = input.openings.map((opening) => {
    const cost = openingCost(opening, input.openingCosts.get(opening.lot_id));
    return {
      id: opening.lot_id,
      date: opening.captured_at,
      productId: input.productId,
      productVariantId: opening.product_variant_id,
      lotId: opening.lot_id,
      warehouseId: opening.warehouse_id,
      quantity: opening.quantity,
      unitQuantity: opening.unit_quantity,
      ...cost,
    };
  });
  const movements: KardexMovement[] = input.movements.map((movement) => {
    const capture = captureByMovement.get(movement.id);
    const lot = lotById.get(movement.lot_id);
    const delta = movement.new_stock - movement.previous_stock;
    const receiptCost = capture?.purchase_receipt_item_id
      ? input.receiptCosts.get(capture.purchase_receipt_item_id)
      : undefined;
    const kind = movementType(movement);
    const cost = movementCost(movement, {
      kind,
      capture,
      receiptCost,
      manualCosts: input.manualCosts,
    });
    return {
      id: movement.id,
      date: capture?.captured_at ?? movement.created_at ?? "",
      productId: input.productId,
      productVariantId: lot?.product_variant_id ?? null,
      lotId: movement.lot_id,
      warehouseId: movement.warehouse_id,
      delta,
      unitDelta: movement.unit_quantity,
      kind,
      document: receiptCost?.purchaseLabel ?? movement.reason,
      unitCost: cost.unitCost,
      costSource: cost.costSource,
      requiresCostEvidence: kind === "COMPRA" || kind === "TRANSFERENCIA",
      originMovementId: input.returnOrigins?.get(movement.id),
      originLotId: movement.reentry_source_lot_id ?? undefined,
      transferKey: movement.transfer_id
        ? (transferKeys.get(`${movement.transfer_id}:${movement.lot_id}`) ??
          null)
        : null,
    };
  });
  return { openings, movements };
}

function movementCost(
  movement: Movement,
  {
    kind,
    capture,
    receiptCost,
    manualCosts,
  }: {
    kind: string;
    capture: Capture | undefined;
    receiptCost: ReceiptCostDetail | undefined;
    manualCosts: ReportInput["manualCosts"];
  }
): { unitCost: number | null; costSource: KardexCostSource } {
  const manual = manualCosts?.get(movement.id);
  if (manual !== undefined && isManualAdjustmentEntry(movement)) {
    return { unitCost: manual, costSource: "COSTO_INFORMADO" };
  }
  if (
    capture &&
    movement.new_stock > movement.previous_stock &&
    kind !== "TRANSFERENCIA"
  ) {
    return sourceForEntry(capture, receiptCost);
  }
  return { unitCost: null, costSource: "SIN_COSTO" };
}

type VisibleBalance = { quantity: number; value: number | null };

function addOpeningBalance(
  balance: VisibleBalance,
  row: KardexRow
): VisibleBalance {
  return {
    quantity: balance.quantity + row.quantityIn,
    value:
      balance.value === null || hasPendingCost(row)
        ? null
        : balance.value + row.valueIn,
  };
}

const argentinaDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires",
});

function kardexDay(timestamp: string) {
  return argentinaDay.format(new Date(timestamp));
}

function hasPendingCost(row: KardexRow): boolean {
  return (
    row.costSource === "SIN_COSTO" &&
    (row.quantityIn > 0 || row.quantityOut > 0)
  );
}

function movementTotals(rows: KardexRow[]) {
  let quantityIn = 0;
  let quantityOut = 0;
  let valueIn = 0;
  let valueOut = 0;
  let pendingIn = 0;
  let pendingOut = 0;
  let knownIn = 0;
  let knownOut = 0;
  for (const row of rows) {
    quantityIn += row.quantityIn;
    quantityOut += row.quantityOut;
    if (hasPendingCost(row)) {
      pendingIn += Number(row.quantityIn > 0);
      pendingOut += Number(row.quantityOut > 0);
    } else {
      knownIn += Number(row.quantityIn > 0);
      knownOut += Number(row.quantityOut > 0);
      valueIn += row.valueIn;
      valueOut += row.valueOut;
    }
  }
  return {
    quantityIn,
    quantityOut,
    valueIn: pendingIn && !knownIn ? null : Math.round(valueIn * 100) / 100,
    valueOut: pendingOut && !knownOut ? null : Math.round(valueOut * 100) / 100,
    pendingIn,
    pendingOut,
  };
}

export function rangeKardex(input: {
  rows: KardexRow[];
  from: string;
  to: string;
  warehouseId: string | null;
  page: number;
  pageSize?: number;
  historyDiscrepancy?: boolean;
}) {
  const scoped = input.warehouseId
    ? input.rows.filter((row) => row.warehouseId === input.warehouseId)
    : input.rows;
  const at = (row: KardexRow, balancePending: boolean): VisibleBalance => {
    const value = input.warehouseId
      ? row.warehouseBalanceValue
      : row.balanceValue;
    return {
      quantity: input.warehouseId
        ? row.warehouseBalanceQuantity
        : row.balanceQuantity,
      value: balancePending ? null : value,
    };
  };
  let pending = Boolean(input.historyDiscrepancy);
  let opening: VisibleBalance = { quantity: 0, value: pending ? null : 0 };
  let ending = opening;
  const inside: Array<KardexRow & { visibleBalanceValue: number | null }> = [];
  for (const row of scoped) {
    const day = kardexDay(row.date);
    if (day > input.to) {
      break;
    }
    pending ||= hasPendingCost(row);
    ending = at(row, pending);
    if (day < input.from) {
      opening = ending;
    } else if (row.kind === "SALDO_INICIAL") {
      // Baselines first evidenced during the range are not inventory movements.
      opening = addOpeningBalance(opening, row);
    } else {
      inside.push({ ...row, visibleBalanceValue: ending.value });
    }
  }
  return {
    opening,
    ending,
    incomplete: pending,
    totals: movementTotals(inside),
    rowCount: inside.length,
    rows: inside.slice(
      (input.page - 1) * (input.pageSize ?? 100),
      input.page * (input.pageSize ?? 100)
    ),
  };
}

export function calculateReport(input: ReportInput) {
  const events = ledgerEvents(input);
  return buildKardex({ ...events, method: input.method });
}
