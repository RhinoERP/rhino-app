import { truncateMoney } from "@/lib/decimal";

const QUANTITY_EPSILON = 0.000_001;

export type PosSaleReturnTaxSnapshot = {
  rate?: number | null;
  tax_amount: number | null;
};

function taxAllocatedThroughQuantity(
  taxAmount: number,
  soldQuantity: number,
  allocatedQuantity: number
): number {
  if (allocatedQuantity <= 0 || soldQuantity <= 0) {
    return 0;
  }

  if (allocatedQuantity >= soldQuantity - QUANTITY_EPSILON) {
    return truncateMoney(taxAmount);
  }

  return truncateMoney((taxAmount * allocatedQuantity) / soldQuantity);
}

/** Allocates tax snapshots incrementally so partial returns sum to the sold tax. */
export function calculatePosSaleReturnTaxAmount(params: {
  taxSnapshots: readonly PosSaleReturnTaxSnapshot[];
  soldQuantity: number;
  previouslyReturnedQuantity: number;
  returnQuantity: number;
}): number {
  const {
    taxSnapshots,
    soldQuantity,
    previouslyReturnedQuantity,
    returnQuantity,
  } = params;

  if (
    soldQuantity <= 0 ||
    returnQuantity <= 0 ||
    !Number.isFinite(soldQuantity) ||
    !Number.isFinite(previouslyReturnedQuantity) ||
    !Number.isFinite(returnQuantity)
  ) {
    return 0;
  }

  const previouslyReturned = Math.min(
    soldQuantity,
    Math.max(0, previouslyReturnedQuantity)
  );
  const returnedAfterRequest = Math.min(
    soldQuantity,
    previouslyReturned + returnQuantity
  );

  return truncateMoney(
    taxSnapshots.reduce((total, snapshot) => {
      const taxAmount = truncateMoney(
        Math.max(0, Number(snapshot.tax_amount ?? 0))
      );
      const alreadyAllocated = taxAllocatedThroughQuantity(
        taxAmount,
        soldQuantity,
        previouslyReturned
      );
      const allocatedAfterRequest = taxAllocatedThroughQuantity(
        taxAmount,
        soldQuantity,
        returnedAfterRequest
      );

      return total + allocatedAfterRequest - alreadyAllocated;
    }, 0)
  );
}

export function calculatePosSaleReturnableAmount(params: {
  netAmount: number;
  taxSnapshots: readonly PosSaleReturnTaxSnapshot[];
  soldQuantity: number;
  previouslyReturnedQuantity: number;
  availableQuantity: number;
}): number {
  const taxAmount = calculatePosSaleReturnTaxAmount({
    taxSnapshots: params.taxSnapshots,
    soldQuantity: params.soldQuantity,
    previouslyReturnedQuantity: params.previouslyReturnedQuantity,
    returnQuantity: params.availableQuantity,
  });

  return truncateMoney(Math.max(0, params.netAmount) + taxAmount);
}

export function calculatePosSaleReturnTotalAmount(
  netAmount: number,
  taxAmount: number
): number {
  return truncateMoney(Math.max(0, netAmount) + Math.max(0, taxAmount));
}
