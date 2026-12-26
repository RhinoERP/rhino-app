import type { Capture, Movement, Opening } from "./kardex-data.service";

const QUANTITY_TOLERANCE = 0.000_001;

/** Replace a stock photo with the floor of the recorded movement chain. */
export function replayHistoricalOpenings(
  snapshots: Opening[],
  movements: Movement[],
  captures: Capture[],
  activatedAt: string
) {
  const cutoff = Date.parse(activatedAt);
  const historicalIds = new Set(
    captures
      .filter((capture) => Date.parse(capture.captured_at) < cutoff)
      .map((capture) => capture.movement_id)
  );
  const chains = new Map<string, Movement[]>();
  for (const movement of movements) {
    if (historicalIds.has(movement.id)) {
      const chain = chains.get(movement.lot_id) ?? [];
      chain.push(movement);
      chains.set(movement.lot_id, chain);
    }
  }
  const historicalLotIds = new Set(chains.keys());
  const discrepancies = new Set<string>();
  const openings = snapshots.map((snapshot) => {
    const chain = chains.get(snapshot.lot_id);
    if (!chain?.length) {
      return snapshot;
    }
    chain.sort(compareRecordedMovements);
    const first = chain[0];
    let quantity = first.previous_stock;
    let unitQuantity = snapshot.unit_quantity;
    for (const movement of chain) {
      if (Math.abs(movement.previous_stock - quantity) > QUANTITY_TOLERANCE) {
        discrepancies.add(snapshot.lot_id);
      }
      quantity = movement.new_stock;
      unitQuantity -= movement.unit_quantity ?? 0;
    }
    if (
      Math.abs(snapshot.quantity - quantity) > QUANTITY_TOLERANCE ||
      unitQuantity < -QUANTITY_TOLERANCE
    ) {
      discrepancies.add(snapshot.lot_id);
    }
    return {
      ...snapshot,
      captured_at: first.created_at ?? snapshot.captured_at,
      quantity: first.previous_stock,
      unit_quantity: Math.max(0, unitQuantity),
      list_unit_cost: null,
      list_currency: null,
    };
  });
  return { openings, historicalIds, historicalLotIds, discrepancies };
}

function compareRecordedMovements(a: Movement, b: Movement) {
  const time = (a.created_at ?? "").localeCompare(b.created_at ?? "");
  if (time) {
    return time;
  }
  if (
    a.purchase_receipt_id &&
    a.purchase_receipt_id === b.purchase_receipt_id
  ) {
    const order =
      (a.purchase_receipt_movement_index ?? 0) -
      (b.purchase_receipt_movement_index ?? 0);
    if (order) {
      return order;
    }
  }
  return a.id.localeCompare(b.id);
}
