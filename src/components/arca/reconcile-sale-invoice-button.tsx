"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { reconcileSaleInvoiceAction } from "@/modules/arca/actions/reconcile-sale-invoice.action";
import { routeSheetsQueryKey } from "@/modules/route-sheets/queries/query-keys";
import { salesQueryKey } from "@/modules/sales/queries/query-keys";

export function ReconcileSaleInvoiceButton({
  orgSlug,
  saleId,
  routeSheetId,
}: {
  orgSlug: string;
  saleId: string;
  routeSheetId?: string;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const reconcile = useMutation({
    mutationFn: async () => {
      const result = await reconcileSaleInvoiceAction({
        orgSlug,
        saleId,
        routeSheetId,
      });
      if (!result.success) {
        throw new Error(
          result.error || "No se pudo consultar la factura en ARCA."
        );
      }
      return result.data;
    },
    onSuccess: async () => {
      toast.success("Factura autorizada recuperada de ARCA.");
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: routeSheetsQueryKey(orgSlug),
        }),
        queryClient.invalidateQueries({ queryKey: salesQueryKey(orgSlug) }),
      ]);
      if (!routeSheetId) {
        router.refresh();
      }
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <Button
      disabled={reconcile.isPending}
      onClick={() => reconcile.mutate()}
      size="sm"
      type="button"
      variant="outline"
    >
      {reconcile.isPending ? "Consultando…" : "Consultar en ARCA"}
    </Button>
  );
}
