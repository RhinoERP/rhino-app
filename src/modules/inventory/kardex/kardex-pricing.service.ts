import "server-only";

import {
  batches,
  type Capture,
  type KardexContext,
  type Lot,
  type Opening,
} from "./kardex-data.service";
import type { KardexCostSource } from "./kardex-engine";
import {
  capturedListCost,
  resolveStoredLotCost,
  type StoredLotCost,
} from "./lot-cost-adapter";

export type LotCostDetail = {
  lotId: string;
  unitCost: number | null;
  source: KardexCostSource;
  reconciled: boolean;
  estimated: boolean;
  snapshotId: string | null;
  purchaseOrderId: string | null;
  confirmedAt: string | null;
};

function evidenceFromOpening(opening: Opening | undefined) {
  return opening?.list_unit_cost != null && opening.list_currency === "ARS"
    ? {
        unitCost: opening.list_unit_cost,
        currency: "ARS",
        capturedAt: opening.captured_at,
      }
    : null;
}

function evidenceFromCapture(capture: Capture | undefined) {
  return capture?.list_unit_cost != null && capture.list_currency === "ARS"
    ? {
        unitCost: capture.list_unit_cost,
        currency: "ARS",
        capturedAt: capture.captured_at,
      }
    : null;
}

/** All queries are narrowed to lot IDs from already-authorized warehouses. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: combines receipt, invoice and opening evidence per authorized lot.
export async function loadLotCosts(
  context: KardexContext,
  lots: Lot[],
  openings: Opening[],
  captures: Capture[]
): Promise<Map<string, LotCostDetail>> {
  const lotIds = lots.map((lot) => lot.id);
  const balances = await batches(lotIds, "orígenes de costo", (ids) =>
    context.db
      .from("lot_purchase_cost_balances")
      .select("lot_id,snapshot_id")
      .in("lot_id", ids)
  );
  const snapshots = await batches(
    balances.map((row) => row.snapshot_id),
    "costos de recepción",
    (ids) =>
      context.db
        .from("lot_purchase_cost_snapshots")
        .select(
          "id,purchase_receipt_item_id,quantity,receipt_unit_cost,receipt_currency,received_at,list_reference"
        )
        .eq("organization_id", context.orgId)
        .in("id", ids)
  );
  const snapshotIds = snapshots.map((row) => row.id);
  const [consolidated, own, receiptItems] = await Promise.all([
    batches(snapshotIds, "costos facturados", (ids) =>
      context.db
        .from("lot_purchase_invoice_costs")
        .select(
          "snapshot_id,supplier_invoice_id,net_amount,vat_amount,internal_tax_amount,currency,confirmed_at"
        )
        .in("snapshot_id", ids)
    ),
    batches(lotIds, "costos conciliados", (ids) =>
      context.db
        .from("kardex_invoice_costs")
        .select(
          "lot_id,purchase_order_id,supplier_invoice_id,received_quantity,net_amount,vat_amount,internal_tax_amount,confirmed_at"
        )
        .eq("organization_id", context.orgId)
        .in("lot_id", ids)
    ),
    batches(
      snapshots.map((row) => row.purchase_receipt_item_id),
      "origen de compra",
      (ids) =>
        context.db
          .from("purchase_receipt_items")
          .select("id,purchase_order_id")
          .eq("organization_id", context.orgId)
          .in("id", ids)
    ),
  ]);
  const invoiceIds = [
    ...new Set(
      [...consolidated, ...own]
        .map((row) => row.supplier_invoice_id)
        .filter((id): id is string => !!id)
    ),
  ];
  const invoices = await batches(invoiceIds, "cotizaciones", (ids) =>
    context.db
      .from("supplier_invoices")
      .select("id,exchange_rate,currency")
      .eq("organization_id", context.orgId)
      .in("id", ids)
  );
  const invoiceById = new Map(invoices.map((row) => [row.id, row]));
  const balanceByLot = new Map(balances.map((row) => [row.lot_id, row]));
  const snapshotById = new Map(snapshots.map((row) => [row.id, row]));
  const consolidatedBySnapshot = new Map(
    consolidated.map((row) => [row.snapshot_id, row])
  );
  const ownByLot = new Map(own.map((row) => [row.lot_id, row]));
  const purchaseByItem = new Map(
    receiptItems.map((row) => [row.id, row.purchase_order_id])
  );
  const openingByLot = new Map(openings.map((row) => [row.lot_id, row]));
  const firstCaptureByLot = new Map<string, Capture>();
  for (const capture of captures) {
    if (
      !firstCaptureByLot.has(capture.lot_id) &&
      capture.list_unit_cost != null
    ) {
      firstCaptureByLot.set(capture.lot_id, capture);
    }
  }
  const result = new Map<string, LotCostDetail>();
  for (const lot of lots) {
    const snapshotId = balanceByLot.get(lot.id)?.snapshot_id ?? null;
    const snapshot = snapshotId ? snapshotById.get(snapshotId) : undefined;
    const allocation = snapshotId
      ? consolidatedBySnapshot.get(snapshotId)
      : undefined;
    const ownConfirmation = ownByLot.get(lot.id);
    const confirmation = allocation ?? ownConfirmation;
    const header = confirmation?.supplier_invoice_id
      ? invoiceById.get(confirmation.supplier_invoice_id)
      : undefined;
    const opening = openingByLot.get(lot.id);
    const entry = firstCaptureByLot.get(lot.id);
    const list =
      evidenceFromOpening(opening) ??
      evidenceFromCapture(entry) ??
      (snapshot
        ? capturedListCost({
            listReference: snapshot.list_reference,
            capturedAt: snapshot.received_at,
          })
        : null);
    // A separate Kardex confirmation can refer to opening stock that predates
    // capture; its received_quantity is the validated allocation denominator.
    const quantity =
      ownConfirmation?.received_quantity ??
      snapshot?.quantity ??
      opening?.quantity ??
      0;
    const stored: StoredLotCost = {
      snapshot:
        snapshot || entry || opening
          ? {
              quantity,
              receiptUnitCost:
                snapshot?.receipt_unit_cost ??
                entry?.receipt_unit_cost ??
                Number.NaN,
              receiptCurrency:
                snapshot?.receipt_currency ?? entry?.receipt_currency ?? "ARS",
              receivedAt:
                snapshot?.received_at ??
                entry?.captured_at ??
                opening?.captured_at ??
                "",
              listAtEntry: list,
            }
          : null,
      confirmation: confirmation
        ? {
            netAmount: confirmation.net_amount,
            vatAmount: confirmation.vat_amount,
            internalTaxAmount: confirmation.internal_tax_amount,
            currency:
              header?.currency ??
              ("currency" in confirmation ? confirmation.currency : "ARS"),
            confirmedAt: confirmation.confirmed_at,
          }
        : null,
      invoiceRate: header?.exchange_rate ?? null,
      receiptRate: null,
      hasLinkedInvoice: Boolean(confirmation),
    };
    const resolved = resolveStoredLotCost(stored);
    result.set(lot.id, {
      lotId: lot.id,
      unitCost: resolved.unitCost,
      source: resolved.source,
      reconciled: resolved.reconciled,
      estimated: resolved.estimated,
      snapshotId,
      purchaseOrderId:
        ownConfirmation?.purchase_order_id ??
        (snapshot
          ? purchaseByItem.get(snapshot.purchase_receipt_item_id)
          : null) ??
        null,
      confirmedAt: confirmation?.confirmed_at ?? null,
    });
  }
  return result;
}
