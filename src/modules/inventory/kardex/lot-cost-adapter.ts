import {
  type ConfirmedLotInvoice,
  type CostEvidence,
  type LotReceiptCost,
  receivedLotCost,
  resolveConfirmedLotCost,
} from "./cost-source";

/** Data already stored by the Consolidado, plus rates obtained from invoices. */
export type StoredLotCost = {
  snapshot: {
    quantity: number;
    receiptUnitCost: number;
    receiptCurrency: string;
    receivedAt: string;
    /** A genuine captured list cost, not a reconstructed editable price. */
    listAtEntry: CostEvidence | null;
  } | null;
  confirmation: {
    netAmount: number;
    vatAmount: number;
    internalTaxAmount: number;
    currency: string;
    confirmedAt: string;
  } | null;
  invoiceRate: number | null;
  receiptRate: number | null;
  hasLinkedInvoice: boolean;
};

/** Existing list_reference JSON may not exist for backdated purchases. */
export function capturedListCost(input: {
  listReference: unknown;
  capturedAt: string;
}): CostEvidence | null {
  const value = input.listReference;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const reference = value as Record<string, unknown>;
  const unitCost = Number(reference.net_price);
  if (
    reference.net_price === null ||
    reference.net_price === undefined ||
    !Number.isFinite(unitCost) ||
    unitCost < 0 ||
    reference.currency !== "ARS"
  ) {
    return null;
  }
  return { unitCost, currency: "ARS", capturedAt: input.capturedAt };
}

/** Re-evaluate after a confirmation/correction; never save a simulated price. */
export function resolveStoredLotCost(input: StoredLotCost) {
  const snapshot = input.snapshot;
  const receipt: LotReceiptCost | null = snapshot
    ? {
        unitCost: snapshot.receiptUnitCost,
        currency: snapshot.receiptCurrency,
        exchangeRate: input.receiptRate,
        receivedAt: snapshot.receivedAt,
      }
    : null;
  const confirmation: ConfirmedLotInvoice | null =
    input.confirmation && snapshot
      ? {
          ...input.confirmation,
          receivedQuantity: snapshot.quantity,
          exchangeRate: input.invoiceRate,
        }
      : null;
  return resolveConfirmedLotCost(confirmation, {
    purchase: receipt ? receivedLotCost(receipt) : null,
    listAtEntry: snapshot?.listAtEntry ?? null,
    hasLinkedInvoice: input.hasLinkedInvoice,
  });
}
