import "server-only";

import { loadKardexCosts } from "./kardex-costs.service";
import {
  batchesPaged,
  findVisibleProduct,
  loadManualAdjustmentCosts,
  readLedger,
  readReturnOrigins,
  requireEnabled,
  requireKardexAccess,
} from "./kardex-data.service";
import {
  canReconcileKardex,
  canRecordManualAdjustmentCost,
} from "./kardex-permissions";
import { calculateReport, rangeKardex } from "./kardex-report";
import { isManualAdjustmentEntry } from "./manual-adjustment-cost";

export async function getKardexReport(input: {
  orgSlug: string;
  productId: string;
  from: string;
  to: string;
  warehouseId: string | null;
  page: number;
  exportAll?: boolean;
}) {
  const context = await requireKardexAccess(input.orgSlug);
  requireEnabled(context);
  const warehouseIds = context.warehouses.map((warehouse) => warehouse.id);
  if (
    !warehouseIds.length ||
    (input.warehouseId && !warehouseIds.includes(input.warehouseId))
  ) {
    throw new Error("Sin acceso al depósito solicitado");
  }
  const product = await findVisibleProduct(context, input.productId);
  const ledger = await readLedger(context, input.productId);
  const adjustmentIds = ledger.movements
    .filter(isManualAdjustmentEntry)
    .map(({ id }) => id);
  const [allocations, returnOrigins] = await Promise.all([
    loadManualAdjustmentCosts(context, adjustmentIds),
    readReturnOrigins(context, ledger.movements),
  ]);
  const manualCosts = new Map(
    allocations.map((row) => [row.movement_id, row.unit_cost_ars])
  );
  const costs = await loadKardexCosts(
    context,
    ledger.lots,
    ledger.openings.filter(
      (opening) => !ledger.historicalLotIds.has(opening.lot_id)
    ),
    ledger.captures
  );
  const transferIds = [
    ...new Set(
      ledger.movements.flatMap((movement) =>
        movement.transfer_id ? [movement.transfer_id] : []
      )
    ),
  ];
  const transferItems = await batchesPaged(
    transferIds,
    "líneas de transferencia",
    (ids, from, to) =>
      context.db
        .from("stock_transfer_items")
        .select("id,transfer_id,source_lot_id,destination_lot_id")
        .eq("organization_id", context.orgId)
        .in("transfer_id", ids)
        .order("id")
        .range(from, to)
  );
  const book = calculateReport({
    productId: input.productId,
    method: context.settings.kardex_method,
    ...ledger,
    ...costs,
    transferItems,
    returnOrigins,
    manualCosts,
  });
  const lotById = new Map(ledger.lots.map((lot) => [lot.id, lot]));
  const inScope = (lotId: string) =>
    !input.warehouseId ||
    lotById.get(lotId)?.warehouse_id === input.warehouseId;
  const historyDiscrepancy = [...ledger.discrepancies].some(inScope);
  const ranged = rangeKardex({
    rows: book.rows,
    from: input.from,
    to: input.to,
    warehouseId: input.warehouseId,
    page: input.page,
    pageSize: input.exportAll ? Number.MAX_SAFE_INTEGER : 100,
    historyDiscrepancy,
  });
  const visibleAdjustmentIds = new Set(adjustmentIds);
  const allocationByMovement = new Map(
    allocations.map((row) => [row.movement_id, row])
  );
  const canRecord =
    !input.exportAll && canRecordManualAdjustmentCost(context.permissions);
  const openingByLot = new Map(
    ledger.openings.map((opening) => [opening.lot_id, opening])
  );
  const receiptItemsByLot = new Map<string, Set<string>>();
  for (const capture of ledger.captures) {
    if (capture.purchase_receipt_item_id) {
      const items = receiptItemsByLot.get(capture.lot_id) ?? new Set<string>();
      items.add(capture.purchase_receipt_item_id);
      receiptItemsByLot.set(capture.lot_id, items);
    }
  }
  return {
    product: {
      id: product.id,
      name: product.name,
      sku: product.sku,
      unit: product.unit_of_measure,
      unitsPerBox: product.units_per_box,
      category: product.categories?.name ?? null,
      supplier: product.suppliers?.name ?? null,
    },
    method: context.settings.kardex_method,
    canReconcile: canReconcileKardex(context.permissions),
    warehouses: context.warehouses.map((warehouse) => ({
      id: warehouse.id,
      name: warehouse.name,
    })),
    lots: ledger.lots.map((lot) => {
      const opening = costs.openingCosts.get(lot.id);
      const receiptItemIds = [...(receiptItemsByLot.get(lot.id) ?? [])];
      return {
        id: lot.id,
        name: lot.lot_number,
        warehouseId: lot.warehouse_id,
        warehouseName:
          context.warehouses.find(
            (warehouse) => warehouse.id === lot.warehouse_id
          )?.name ?? "Depósito",
        quantity: lot.quantity_available,
        expirationDate: lot.expiration_date,
        openingQuantity: openingByLot.get(lot.id)?.quantity ?? 0,
        historicalOpening: ledger.historicalLotIds.has(lot.id),
        openingCost: opening ?? {
          lotId: lot.id,
          unitCost: null,
          source: "SIN_COSTO" as const,
          reconciled: false,
          estimated: true,
          snapshotId: null,
          purchaseOrderId: null,
          confirmedAt: null,
        },
        receipts: receiptItemIds
          .map((id) => costs.receiptCosts.get(id))
          .filter((receipt) => receipt !== undefined),
      };
    }),
    ...ranged,
    rows: ranged.rows.map((row) => ({
      ...row,
      manualAdjustment:
        canRecord && visibleAdjustmentIds.has(row.id)
          ? { current: allocationByMovement.get(row.id) ?? null }
          : null,
    })),
    averageUnitCost:
      ranged.ending.quantity > 0 && ranged.ending.value !== null
        ? ranged.ending.value / ranged.ending.quantity
        : null,
    historyDiscrepancy,
  };
}
