/** Cost of one stock unit (piece, box, kg or litre), never a sale price. */
export type CostEvidence = {
  unitCost: number;
  currency: string;
  capturedAt: string;
};

export type LotCostEvidence = {
  /** Confirmed, linked supplier invoice cost, after the agreed discounts/taxes. */
  consolidated?: CostEvidence | null;
  /** Actual receipt/purchase cost for this lot. */
  purchase?: CostEvidence | null;
  /** Price-list cost SNAPSHOTTED on receipt or at opening, not today's live list. */
  listAtEntry?: CostEvidence | null;
  hasLinkedInvoice: boolean;
};

export type ConfirmedLotInvoice = {
  netAmount: number;
  vatAmount: number;
  internalTaxAmount: number;
  /** Quantity received by this lot, in the stock unit (kg, box, piece). */
  receivedQuantity: number;
  currency: string;
  /** Saved invoice exchange rate to ARS; required for non-ARS costs. */
  exchangeRate: number | null;
  confirmedAt: string;
};

export type LotReceiptCost = {
  unitCost: number;
  currency: string;
  exchangeRate: number | null;
  receivedAt: string;
};

export type ResolvedLotCost = {
  unitCost: number | null;
  source: "CONSOLIDADO" | "COMPRA" | "LISTA" | "SIN_COSTO";
  reconciled: boolean;
  estimated: boolean;
};

function usable(evidence: CostEvidence | null | undefined): boolean {
  return Boolean(
    evidence &&
      evidence.currency === "ARS" &&
      Number.isFinite(evidence.unitCost) &&
      evidence.unitCost >= 0
  );
}

/**
 * Only amounts confirmed against the supplier invoice, never a simulated
 * discount scenario. Recoverable VAT is kept as evidence but not inventory
 * cost; internal taxes are provisionally included pending accounting review.
 */
export function confirmedInvoiceCost(
  invoice: ConfirmedLotInvoice
): CostEvidence | null {
  const amounts = [
    invoice.netAmount,
    invoice.vatAmount,
    invoice.internalTaxAmount,
  ];
  if (
    amounts.some((amount) => !Number.isFinite(amount) || amount < 0) ||
    !Number.isFinite(invoice.receivedQuantity) ||
    invoice.receivedQuantity <= 0
  ) {
    return null;
  }
  const rate = invoice.currency === "ARS" ? 1 : invoice.exchangeRate;
  if (rate === null || !Number.isFinite(rate) || rate <= 0) {
    return null;
  }
  return {
    unitCost:
      ((invoice.netAmount + invoice.internalTaxAmount) * rate) /
      invoice.receivedQuantity,
    currency: "ARS",
    capturedAt: invoice.confirmedAt,
  };
}

/** Freeze the receipt cost in ARS; an unpriced USD receipt stays unresolved. */
export function receivedLotCost(receipt: LotReceiptCost): CostEvidence | null {
  const rate = receipt.currency === "ARS" ? 1 : receipt.exchangeRate;
  if (
    !Number.isFinite(receipt.unitCost) ||
    receipt.unitCost < 0 ||
    rate === null ||
    !Number.isFinite(rate) ||
    rate <= 0
  ) {
    return null;
  }
  return {
    unitCost: receipt.unitCost * rate,
    currency: "ARS",
    capturedAt: receipt.receivedAt,
  };
}

/** A confirmed allocation without a usable cost blocks fallback to old prices. */
export function resolveConfirmedLotCost(
  invoice: ConfirmedLotInvoice | null,
  fallback: LotCostEvidence
): ResolvedLotCost {
  if (!invoice) {
    return resolveLotCost(fallback);
  }
  const confirmed = confirmedInvoiceCost(invoice);
  if (!confirmed) {
    return {
      unitCost: null,
      source: "SIN_COSTO",
      reconciled: false,
      estimated: true,
    };
  }
  return resolveLotCost({ ...fallback, consolidated: confirmed });
}

/**
 * Never silently convert USD without an exchange-rate snapshot or substitute a
 * current price list for historical cost. An invoice alone is not a reconciled
 * cost unless its allocated amounts have been confirmed for this lot.
 */
export function resolveLotCost(evidence: LotCostEvidence): ResolvedLotCost {
  if (usable(evidence.consolidated)) {
    return {
      unitCost: evidence.consolidated?.unitCost ?? null,
      source: "CONSOLIDADO",
      reconciled: true,
      estimated: false,
    };
  }
  if (usable(evidence.purchase)) {
    return {
      unitCost: evidence.purchase?.unitCost ?? null,
      source: "COMPRA",
      reconciled: false,
      estimated: false,
    };
  }
  if (usable(evidence.listAtEntry)) {
    return {
      unitCost: evidence.listAtEntry?.unitCost ?? null,
      source: "LISTA",
      reconciled: false,
      estimated: true,
    };
  }
  return {
    unitCost: null,
    source: "SIN_COSTO",
    reconciled: false,
    estimated: true,
  };
}
