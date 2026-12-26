import "server-only";

import type { ReceivedCheck } from "@/lib/accounting-client";
import { fetchEndorsedChecksServer } from "@/lib/accounting-server";

export async function getEndorsedChecksByPayment(
  orgId: string,
  paymentIds: string[]
): Promise<Map<string, ReceivedCheck[]>> {
  const byPayment = new Map<string, ReceivedCheck[]>();
  try {
    for (let offset = 0; offset < paymentIds.length; offset += 100) {
      const checks = await fetchEndorsedChecksServer(
        orgId,
        paymentIds.slice(offset, offset + 100)
      );
      for (const check of checks) {
        const paymentId = check.endorsement_payment_id;
        if (paymentId) {
          const group = byPayment.get(paymentId) ?? [];
          group.push(check);
          byPayment.set(paymentId, group);
        }
      }
    }
  } catch (error) {
    console.error("No se pudieron consultar los cheques endosados", error);
  }
  return byPayment;
}
