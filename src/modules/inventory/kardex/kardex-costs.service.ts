import "server-only";

import { confirmedInvoiceCost, receivedLotCost } from "./cost-source";
import {
  batches,
  batchesPaged,
  type Capture,
  type KardexContext,
  type Lot,
  type Opening,
} from "./kardex-data.service";
import type { KardexCostSource } from "./kardex-engine";
import { capturedListCost } from "./lot-cost-adapter";

export type OpeningCostDetail = {
  lotId: string;
  unitCost: number | null;
  source: KardexCostSource;
  reconciled: boolean;
  estimated: boolean;
  snapshotId: string | null;
  purchaseOrderId: string | null;
  confirmedAt: string | null;
};

export type ReceiptCostDetail = {
  receiptItemId: string;
  purchaseOrderId: string;
  receiptId: string;
  purchaseLabel: string;
  receivedQuantity: number;
  unitCost: number | null;
  source: KardexCostSource;
  reconciled: boolean;
  estimated: boolean;
  snapshotId: string | null;
  confirmedAt: string | null;
};

type ReceiptItem = {
  id: string;
  purchase_order_id: string;
  receipt_id: string;
  quantity: number;
  unit_quantity: number;
};

type PurchaseOrderLabel = {
  id: string;
  purchase_number: string | null;
  purchase_date: string;
};

type ReceiptAllocation = {
  id: string;
  purchase_receipt_item_id: string;
  supplier_invoice_id: string;
  received_quantity: number;
  net_amount: number;
  vat_amount: number;
  internal_tax_amount: number;
  confirmed_at: string;
};

type InvoiceHeader = {
  id: string;
  currency: string;
  exchange_rate: number | null;
};

type Snapshot = {
  id: string;
  purchase_receipt_item_id: string;
  quantity: number;
  receipt_unit_cost: number;
  receipt_currency: string;
  received_at: string;
  list_reference: unknown;
};

type ConsolidatedAllocation = {
  snapshot_id: string;
  supplier_invoice_id: string | null;
  net_amount: number;
  vat_amount: number;
  internal_tax_amount: number;
  currency: string;
  confirmed_at: string;
};

type OpeningAllocation = {
  lot_id: string;
  purchase_order_id: string;
  supplier_invoice_id: string;
  received_quantity: number;
  net_amount: number;
  vat_amount: number;
  internal_tax_amount: number;
  confirmed_at: string;
};

function allocatedUnitCost(
  row: {
    net_amount: number;
    vat_amount: number;
    internal_tax_amount: number;
    received_quantity: number;
    confirmed_at: string;
  },
  invoice: InvoiceHeader | undefined
) {
  if (!invoice) {
    return null;
  }
  return confirmedInvoiceCost({
    netAmount: row.net_amount,
    vatAmount: row.vat_amount,
    internalTaxAmount: row.internal_tax_amount,
    receivedQuantity: row.received_quantity,
    currency: invoice.currency,
    exchangeRate: invoice.exchange_rate,
    confirmedAt: row.confirmed_at,
  });
}

function readReceiptAllocations(
  context: KardexContext,
  receiptItemIds: string[]
): Promise<ReceiptAllocation[]> {
  return batchesPaged(
    receiptItemIds,
    "conciliaciones de recepción",
    async (ids, from, to) => {
      const { data, error } = await context.db
        .from("kardex_receipt_invoice_costs" as never)
        .select("*")
        .eq("organization_id", context.orgId)
        .in("purchase_receipt_item_id", ids)
        .order("id")
        .range(from, to);
      return { data: data as unknown as ReceiptAllocation[] | null, error };
    }
  );
}

/** Cost evidence stays scoped to the authorized lots passed by the report service. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: resolves opening, receipt and Consolidado evidence without mixing their scopes.
export async function loadKardexCosts(
  context: KardexContext,
  lots: Lot[],
  openings: Opening[],
  captures: Capture[]
): Promise<{
  openingCosts: Map<string, OpeningCostDetail>;
  receiptCosts: Map<string, ReceiptCostDetail>;
}> {
  const lotIds = lots.map((lot) => lot.id);
  const receiptItemIds = [
    ...new Set(
      captures.flatMap((capture) =>
        capture.purchase_receipt_item_id
          ? [capture.purchase_receipt_item_id]
          : []
      )
    ),
  ];
  const [balances, receiptItems, receiptAllocations, openingAllocations] =
    await Promise.all([
      batches(lotIds, "orígenes de costo", (ids) =>
        context.db
          .from("lot_purchase_cost_balances")
          .select("lot_id,snapshot_id")
          .in("lot_id", ids)
      ),
      batches(receiptItemIds, "renglones recibidos", (ids) =>
        context.db
          .from("purchase_receipt_items")
          .select("id,purchase_order_id,receipt_id,quantity,unit_quantity")
          .eq("organization_id", context.orgId)
          .in("id", ids)
      ),
      readReceiptAllocations(context, receiptItemIds),
      batches(lotIds, "costos de apertura", (ids) =>
        context.db
          .from("kardex_invoice_costs")
          .select(
            "lot_id,purchase_order_id,supplier_invoice_id,received_quantity,net_amount,vat_amount,internal_tax_amount,confirmed_at"
          )
          .eq("organization_id", context.orgId)
          .in("lot_id", ids)
      ),
    ]);
  const purchaseOrders = await batches(
    [
      ...new Set(
        (receiptItems as ReceiptItem[]).map((item) => item.purchase_order_id)
      ),
    ],
    "compras de las recepciones",
    (ids) =>
      context.db
        .from("purchase_orders")
        .select("id,purchase_number,purchase_date")
        .eq("organization_id", context.orgId)
        .in("id", ids)
  );
  const snapshots = await batches(
    balances.map((balance) => balance.snapshot_id),
    "costos de Consolidado",
    (ids) =>
      context.db
        .from("lot_purchase_cost_snapshots")
        .select(
          "id,purchase_receipt_item_id,quantity,receipt_unit_cost,receipt_currency,received_at,list_reference"
        )
        .eq("organization_id", context.orgId)
        .in("id", ids)
  );
  const consolidated = await batches(
    snapshots.map((snapshot) => snapshot.id),
    "costos facturados de Consolidado",
    (ids) =>
      context.db
        .from("lot_purchase_invoice_costs")
        .select(
          "snapshot_id,supplier_invoice_id,net_amount,vat_amount,internal_tax_amount,currency,confirmed_at"
        )
        .in("snapshot_id", ids)
  );
  const invoiceIds = [
    ...new Set([
      ...receiptAllocations.map((allocation) => allocation.supplier_invoice_id),
      ...openingAllocations.map((allocation) => allocation.supplier_invoice_id),
      ...consolidated
        .map((allocation) => allocation.supplier_invoice_id)
        .filter((id): id is string => id !== null),
    ]),
  ];
  const invoices = await batches(invoiceIds, "cotizaciones", (ids) =>
    context.db
      .from("supplier_invoices")
      .select("id,currency,exchange_rate")
      .eq("organization_id", context.orgId)
      .in("id", ids)
  );

  const invoiceById = new Map(invoices.map((invoice) => [invoice.id, invoice]));
  const itemById = new Map(
    (receiptItems as ReceiptItem[]).map((item) => [item.id, item])
  );
  const orderById = new Map(
    (purchaseOrders as PurchaseOrderLabel[]).map((order) => [order.id, order])
  );
  const snapshotById = new Map(
    (snapshots as Snapshot[]).map((snapshot) => [snapshot.id, snapshot])
  );
  const consolidatedBySnapshot = new Map(
    (consolidated as ConsolidatedAllocation[]).map((allocation) => [
      allocation.snapshot_id,
      allocation,
    ])
  );
  const balanceByLot = new Map(
    balances.map((balance) => [balance.lot_id, balance])
  );
  const openingAllocationByLot = new Map(
    (openingAllocations as OpeningAllocation[]).map((allocation) => [
      allocation.lot_id,
      allocation,
    ])
  );
  const receiptAllocationByItem = new Map<string, ReceiptAllocation[]>();
  for (const allocation of receiptAllocations) {
    const group =
      receiptAllocationByItem.get(allocation.purchase_receipt_item_id) ?? [];
    group.push(allocation);
    receiptAllocationByItem.set(allocation.purchase_receipt_item_id, group);
  }
  const captureByItem = new Map<string, Capture[]>();
  for (const capture of captures) {
    if (!capture.purchase_receipt_item_id) {
      continue;
    }
    const group = captureByItem.get(capture.purchase_receipt_item_id) ?? [];
    group.push(capture);
    captureByItem.set(capture.purchase_receipt_item_id, group);
  }
  const snapshotByReceiptItem = new Map(
    (snapshots as Snapshot[]).map((snapshot) => [
      snapshot.purchase_receipt_item_id,
      snapshot,
    ])
  );
  const consolidatedByReceiptItem = new Map<string, ConsolidatedAllocation>();
  for (const snapshot of snapshots as Snapshot[]) {
    const allocation = consolidatedBySnapshot.get(snapshot.id);
    if (allocation) {
      consolidatedByReceiptItem.set(
        snapshot.purchase_receipt_item_id,
        allocation
      );
    }
  }

  const receiptCosts = new Map<string, ReceiptCostDetail>();
  for (const itemId of receiptItemIds) {
    const item = itemById.get(itemId);
    if (!item) {
      throw new Error("Falta el renglón de una recepción vinculada al Kardex");
    }
    const allocations = receiptAllocationByItem.get(itemId) ?? [];
    const snapshot = snapshotByReceiptItem.get(itemId);
    const consolidatedAllocation = consolidatedByReceiptItem.get(itemId);
    const allocationCosts = allocations.map((allocation) =>
      allocatedUnitCost(
        allocation,
        invoiceById.get(allocation.supplier_invoice_id)
      )
    );
    let unitCost: number | null = null;
    let source: KardexCostSource = "SIN_COSTO";
    let confirmedAt: string | null = null;
    let reconciled = false;
    let estimated = true;
    if (consolidatedAllocation && snapshot) {
      const resolved = allocatedUnitCost(
        {
          net_amount: consolidatedAllocation.net_amount,
          vat_amount: consolidatedAllocation.vat_amount,
          internal_tax_amount: consolidatedAllocation.internal_tax_amount,
          received_quantity: snapshot.quantity,
          confirmed_at: consolidatedAllocation.confirmed_at,
        },
        consolidatedAllocation.supplier_invoice_id
          ? invoiceById.get(consolidatedAllocation.supplier_invoice_id)
          : undefined
      );
      unitCost = resolved?.unitCost ?? null;
      source = unitCost === null ? "SIN_COSTO" : "CONSOLIDADO";
      confirmedAt = consolidatedAllocation.confirmed_at;
      reconciled = unitCost !== null;
      estimated = unitCost === null;
    } else if (allocations.length) {
      if (allocationCosts.some((cost) => cost === null)) {
        unitCost = null;
      } else {
        unitCost = allocationCosts.reduce(
          (sum, cost) => sum + (cost?.unitCost ?? 0),
          0
        );
      }
      source = unitCost === null ? "SIN_COSTO" : "FACTURA";
      confirmedAt =
        allocations
          .map((allocation) => allocation.confirmed_at)
          .sort()
          .at(-1) ?? null;
      reconciled = unitCost !== null;
      estimated = unitCost === null;
    } else if (snapshot) {
      const receipt = receivedLotCost({
        unitCost: snapshot.receipt_unit_cost,
        currency: snapshot.receipt_currency,
        exchangeRate: null,
        receivedAt: snapshot.received_at,
      });
      unitCost = receipt?.unitCost ?? null;
      source = unitCost === null ? "SIN_COSTO" : "COMPRA";
      estimated = unitCost === null;
    } else {
      const firstCapture = captureByItem.get(itemId)?.[0];
      if (
        firstCapture?.receipt_unit_cost != null &&
        firstCapture.receipt_currency === "ARS"
      ) {
        unitCost = firstCapture.receipt_unit_cost;
        source = "COMPRA";
        estimated = false;
      } else {
        const list =
          firstCapture &&
          capturedListCost({
            listReference: {
              net_price: firstCapture.list_unit_cost,
              currency: firstCapture.list_currency,
            },
            capturedAt: firstCapture.captured_at,
          });
        unitCost = list?.unitCost ?? null;
        source = unitCost === null ? "SIN_COSTO" : "LISTA";
      }
    }
    receiptCosts.set(itemId, {
      receiptItemId: itemId,
      purchaseOrderId: item.purchase_order_id,
      receiptId: item.receipt_id,
      purchaseLabel: (() => {
        const order = orderById.get(item.purchase_order_id);
        return `${order?.purchase_number ?? "Compra"} · ${order?.purchase_date ?? ""}`;
      })(),
      receivedQuantity:
        item.unit_quantity > 0 ? item.unit_quantity : item.quantity,
      unitCost,
      source,
      reconciled,
      estimated,
      snapshotId: snapshot?.id ?? null,
      confirmedAt,
    });
  }

  const openingCosts = new Map<string, OpeningCostDetail>();
  const openingByLot = new Map(
    openings.map((opening) => [opening.lot_id, opening])
  );
  for (const lot of lots) {
    const opening = openingByLot.get(lot.id);
    if (!opening) {
      continue;
    }
    const openingAllocation = openingAllocationByLot.get(lot.id);
    const balance = balanceByLot.get(lot.id);
    const snapshot = balance
      ? snapshotById.get(balance.snapshot_id)
      : undefined;
    const snapshotAllocation = snapshot
      ? consolidatedBySnapshot.get(snapshot.id)
      : undefined;
    const receiptWasCaptured = snapshot
      ? captureByItem.has(snapshot.purchase_receipt_item_id)
      : false;
    let detail: OpeningCostDetail = {
      lotId: lot.id,
      unitCost: opening?.list_unit_cost ?? null,
      source: opening?.list_unit_cost == null ? "SIN_COSTO" : "LISTA",
      reconciled: false,
      estimated: true,
      snapshotId: snapshot?.id ?? null,
      purchaseOrderId: null,
      confirmedAt: null,
    };
    if (openingAllocation) {
      const resolved = allocatedUnitCost(
        openingAllocation,
        invoiceById.get(openingAllocation.supplier_invoice_id)
      );
      detail = {
        ...detail,
        unitCost: resolved?.unitCost ?? null,
        source: resolved ? "FACTURA" : "SIN_COSTO",
        reconciled: resolved !== null,
        estimated: resolved === null,
        purchaseOrderId: openingAllocation.purchase_order_id,
        confirmedAt: openingAllocation.confirmed_at,
      };
    } else if (snapshot && snapshotAllocation && !receiptWasCaptured) {
      const resolved = allocatedUnitCost(
        {
          net_amount: snapshotAllocation.net_amount,
          vat_amount: snapshotAllocation.vat_amount,
          internal_tax_amount: snapshotAllocation.internal_tax_amount,
          received_quantity: snapshot.quantity,
          confirmed_at: snapshotAllocation.confirmed_at,
        },
        snapshotAllocation.supplier_invoice_id
          ? invoiceById.get(snapshotAllocation.supplier_invoice_id)
          : undefined
      );
      detail = {
        ...detail,
        unitCost: resolved?.unitCost ?? null,
        source: resolved ? "CONSOLIDADO" : "SIN_COSTO",
        reconciled: resolved !== null,
        estimated: resolved === null,
        snapshotId: snapshot.id,
        confirmedAt: snapshotAllocation.confirmed_at,
      };
    } else if (snapshot && !receiptWasCaptured) {
      const receipt = receivedLotCost({
        unitCost: snapshot.receipt_unit_cost,
        currency: snapshot.receipt_currency,
        exchangeRate: null,
        receivedAt: snapshot.received_at,
      });
      const listCost = capturedListCost({
        listReference: snapshot.list_reference,
        capturedAt: snapshot.received_at,
      });
      let source: KardexCostSource = "SIN_COSTO";
      if (receipt) {
        source = "COMPRA";
      } else if (listCost) {
        source = "LISTA";
      }
      detail = {
        ...detail,
        unitCost: receipt?.unitCost ?? listCost?.unitCost ?? null,
        source,
        estimated: !receipt,
        snapshotId: snapshot.id,
      };
    }
    openingCosts.set(lot.id, detail);
  }
  return { openingCosts, receiptCosts };
}
