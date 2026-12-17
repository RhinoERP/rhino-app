import { truncateMoney } from "@/lib/decimal";

/** El monto recibido es informativo; en caja se registra solo el total cobrado. */
export function cashChange(total: number, received: number): number | null {
  if (
    !(Number.isFinite(total) && Number.isFinite(received)) ||
    received < total ||
    received < 0
  ) {
    return null;
  }
  return truncateMoney(received - total);
}
