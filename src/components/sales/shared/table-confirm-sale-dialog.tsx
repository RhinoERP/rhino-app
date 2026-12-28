"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useOrgSettings } from "@/modules/organizations/hooks/use-org-settings";
import { useRemittanceSettings } from "@/modules/organizations/hooks/use-remittance-settings";
import { bulkConfirmSalesAction } from "@/modules/sales/actions/bulk-confirm-sales.action";
import { checkSaleConfirmation } from "@/modules/sales/actions/check-sale-confirmation.action";
import { useSaleAdvancement } from "@/modules/sales/hooks/use-sale-advancement";
import type { SalesOrderWithCustomer } from "@/modules/sales/service/sales.service";
import { allowsDirectDispatch } from "@/modules/sales/utils/advance-sale";
import { AdvanceSaleDialog } from "./advance-sale-dialog";

export function TableConfirmSaleDialog({
  sale,
  orgSlug,
  onClose,
  onSuccess,
}: {
  sale: SalesOrderWithCustomer;
  orgSlug: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const router = useRouter();
  const { data: settings, isError } = useOrgSettings(orgSlug);
  const remittance = useRemittanceSettings(orgSlug);
  const finish = useSaleAdvancement(orgSlug, sale.id);
  const redirect = settings?.accounting_integration_enabled;
  const check = useQuery({
    queryKey: ["sale-confirmation", orgSlug, sale.id],
    queryFn: () => checkSaleConfirmation(orgSlug, sale.id),
    enabled: Boolean(settings && !redirect),
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  });
  useEffect(() => {
    if (redirect) {
      router.push(`/org/${orgSlug}/ventas/${sale.id}?modo=confirmar`);
    }
  }, [redirect, orgSlug, sale.id, router]);

  if (!settings || redirect || !check.data || check.isFetching) {
    let message = "Verificando la preventa…";
    if (redirect) {
      message = "Abriendo el detalle para la revisión contable…";
    }
    if (check.data === false) {
      message = "Esta venta se gestiona desde Pedidos.";
    }
    if (isError || check.isError) {
      message = "No se pudo verificar la preventa. Intentá nuevamente.";
    }
    return (
      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            onClose();
          }
        }}
        open
      >
        <DialogContent>
          <DialogTitle>Confirmar venta</DialogTitle>
          <DialogDescription>{message}</DialogDescription>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <AdvanceSaleDialog
      autoEnabled={remittance?.autoEnabled}
      confirmOnly={!allowsDirectDispatch(settings, sale.commercial_approved_at)}
      initialCarrierId={
        sale.carrier?.id ?? sale.customer?.preferred_carrier_id ?? null
      }
      initialNumber={sale.remittance_number ?? ""}
      onClose={onClose}
      onConfirm={async (plan) => {
        const result = await bulkConfirmSalesAction(orgSlug, [sale.id]);
        const entry = result.results.find((r) => r.saleId === sale.id);
        if (!entry?.ok) {
          throw new Error(
            entry?.error ||
              result.error ||
              "La preventa ya no está disponible para confirmar."
          );
        }
        await finish(plan);
        onSuccess();
      }}
      orgSlug={orgSlug}
      requireCarrier={settings.require_carrier_on_dispatch}
      saleLabel={[
        sale.sale_number && `#${sale.sale_number}`,
        sale.customer?.business_name,
      ]
        .filter(Boolean)
        .join(" — ")}
    />
  );
}
