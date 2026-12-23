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

export type ReportInput = {
  productId: string;
  method: KardexMethod;
  openings: Opening[];
  lots: Lot[];
  captures: Capture[];
  movements: Movement[];
  openingCosts: Map<string, OpeningCostDetail>;
  receiptCosts: Map<string, ReceiptCostDetail>;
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
  if (movement.purchase_receipt_id) {
    return "COMPRA";
  }
  if (movement.pos_sale_item_id || movement.type === "POS_SALE") {
    return "VENTA MOSTRADOR";
  }
  if (
    movement.sales_return_item_id ||
    movement.mercadolibre_return_item_id ||
    movement.source === "RETURN"
  ) {
    return "DEVOLUCIÓN";
  }
  if (movement.mercadolibre_sale_item_id || movement.source === "SALE") {
    return "VENTA";
  }
  if (movement.type === "ADJUSTMENT" || movement.source === "MANUAL") {
    return "AJUSTE";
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
    const cost =
      capture && delta > 0
        ? sourceForEntry(
            capture,
            capture.purchase_receipt_item_id
              ? input.receiptCosts.get(capture.purchase_receipt_item_id)
              : undefined
          )
        : { unitCost: null, costSource: "SIN_COSTO" as KardexCostSource };
    return {
      id: movement.id,
      date: capture?.captured_at ?? movement.created_at ?? "",
      productId: input.productId,
      productVariantId: lot?.product_variant_id ?? null,
      lotId: movement.lot_id,
      warehouseId: movement.warehouse_id,
      delta,
      unitDelta: movement.unit_quantity,
      kind: movementType(movement),
      document: movement.reason,
      unitCost: cost.unitCost,
      costSource: cost.costSource,
      transferKey: movement.transfer_id
        ? (transferKeys.get(`${movement.transfer_id}:${movement.lot_id}`) ??
          null)
        : null,
    };
  });
  return { openings, movements };
}

type VisibleBalance = { quantity: number; value: number | null };

export function rangeKardex(input: {
  rows: KardexRow[];
  from: string;
  to: string;
  warehouseId: string | null;
  page: number;
  pageSize?: number;
  incomplete: boolean;
}): {
  opening: VisibleBalance;
  ending: VisibleBalance;
  totals: {
    quantityIn: number;
    quantityOut: number;
    valueIn: number;
    valueOut: number;
  };
  rows: KardexRow[];
  rowCount: number;
} {
  const scoped = input.warehouseId
    ? input.rows.filter((row) => row.warehouseId === input.warehouseId)
    : input.rows;
  const openingRows = scoped.filter((row) => row.kind === "SALDO_INICIAL");
  const movementRows = scoped.filter((row) => row.kind !== "SALDO_INICIAL");
  const at = (row: KardexRow): VisibleBalance => {
    const value = input.warehouseId
      ? row.warehouseBalanceValue
      : row.balanceValue;
    return {
      quantity: input.warehouseId
        ? row.warehouseBalanceQuantity
        : row.balanceQuantity,
      value: input.incomplete ? null : value,
    };
  };
  const before =
    movementRows.filter((row) => row.date.slice(0, 10) < input.from).at(-1) ??
    openingRows.at(-1);
  const inside = movementRows.filter((row) => {
    const day = row.date.slice(0, 10);
    return day >= input.from && day <= input.to;
  });
  const last = inside.at(-1) ?? before;
  const zero = { quantity: 0, value: input.incomplete ? null : 0 };
  const totals = inside.reduce(
    (sum, row) => ({
      quantityIn: sum.quantityIn + row.quantityIn,
      quantityOut: sum.quantityOut + row.quantityOut,
      valueIn: sum.valueIn + row.valueIn,
      valueOut: sum.valueOut + row.valueOut,
    }),
    { quantityIn: 0, quantityOut: 0, valueIn: 0, valueOut: 0 }
  );
  return {
    opening: before ? at(before) : zero,
    ending: last ? at(last) : zero,
    totals,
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
