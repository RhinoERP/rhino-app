"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { deliverSaleAction } from "../actions/deliver-sale.action";
import { dispatchSaleAction } from "../actions/dispatch-sale.action";
import {
  preSalesQueryKey,
  saleDispatchProgressKey,
  salesQueryKey,
} from "../queries/query-keys";
import { type AdvancePlan, advanceConfirmedSale } from "../utils/advance-sale";

export function useSaleAdvancement(orgSlug: string, saleId: string) {
  const client = useQueryClient();
  const router = useRouter();
  return async (plan?: AdvancePlan) => {
    const result = plan
      ? await advanceConfirmedSale(
          () =>
            dispatchSaleAction({
              orgSlug,
              saleId,
              carrierId: plan.carrierId,
              remittanceNumber: plan.remittanceNumber,
            }),
          plan.deliver
            ? () => deliverSaleAction({ orgSlug, saleId })
            : undefined
        )
      : { success: true, message: "Venta confirmada correctamente." };
    for (const queryKey of [
      salesQueryKey(orgSlug),
      preSalesQueryKey(orgSlug),
      ["sale-order", orgSlug],
      saleDispatchProgressKey(orgSlug, saleId),
      ["collections"],
      ["receivables"],
    ]) {
      client.invalidateQueries({ queryKey });
    }
    if (result.success) {
      toast.success(result.message);
    } else {
      toast.error(result.message);
    }
    router.refresh();
    return result;
  };
}
