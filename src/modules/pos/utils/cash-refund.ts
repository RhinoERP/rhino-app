const ACCENTS = /[\u0300-\u036f]/g;

type Payment = { payment_method: string | null; amount: number | null };

function isCash(method: string | null): boolean {
  const normalized = String(method ?? "")
    .normalize("NFD")
    .replace(ACCENTS, "")
    .toLowerCase()
    .trim();
  return normalized === "cash" || normalized === "efectivo";
}

/**
 * Efectivo que sale de la caja por una devolución: reintegro en efectivo, o
 * "medio original" de una venta cobrada en efectivo (hasta lo cobrado así).
 */
export function cashRefundAmount(
  refundMethod: string | null,
  refundAmount: number,
  payments: Payment[]
): number {
  if (refundAmount <= 0) {
    return 0;
  }
  if (refundMethod === "cash") {
    return refundAmount;
  }
  if (refundMethod !== "original_payment") {
    return 0;
  }
  const paidInCash = payments
    .filter((p) => isCash(p.payment_method))
    .reduce((sum, p) => sum + Number(p.amount ?? 0), 0);
  return Math.min(refundAmount, paidInCash);
}
