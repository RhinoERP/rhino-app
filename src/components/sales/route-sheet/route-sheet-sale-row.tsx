"use client";

import { TrashIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { ReconcileSaleInvoiceButton } from "@/components/arca/reconcile-sale-invoice-button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format";
import { getRouteSheetInvoiceState } from "@/modules/route-sheets/route-sheet-invoicing";
import type { RouteSheetSale } from "@/modules/route-sheets/types";

type RouteSheetSaleRowProps = {
  canIssueInvoices: boolean;
  canManage: boolean;
  isPending: boolean;
  canRetryDispatch: boolean;
  orgSlug: string;
  routeSheetId: string;
  sale: RouteSheetSale;
  isRemoving: boolean;
  isRetryingDispatch: boolean;
  onRemove: () => void;
  onRetryDispatch: () => void;
};

export function RouteSheetSaleRow({
  canIssueInvoices,
  canManage,
  isPending,
  canRetryDispatch,
  orgSlug,
  routeSheetId,
  sale,
  isRemoving,
  isRetryingDispatch,
  onRemove,
  onRetryDispatch,
}: RouteSheetSaleRowProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  const canRemove = canManage && isPending;
  const invoice = getRouteSheetInvoiceState(sale);

  return (
    <div className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
      <div className="flex min-w-0 items-center gap-3">
        <Link
          className="w-16 shrink-0 font-medium text-sm hover:underline"
          href={`/org/${orgSlug}/ventas/${sale.id}`}
        >
          #{sale.sale_number ?? "—"}
        </Link>
        <span className="min-w-0 flex-1 text-sm">
          {sale.customer_name}
          <span className="block text-muted-foreground text-xs">
            {sale.invoice_number ? `Factura ${sale.invoice_number} · ` : ""}
            {invoice.label}
          </span>
          {sale.delivery_site_name && (
            <span className="block text-muted-foreground text-xs">
              {sale.delivery_site_name} · {sale.delivery_site_address},{" "}
              {sale.delivery_site_city}
            </span>
          )}
        </span>
        <Badge className="shrink-0" variant="outline">
          {sale.remittance_number ?? "Sin remito"}
        </Badge>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="font-medium text-sm tabular-nums">
          {formatCurrency(sale.total_amount)}
        </span>
        {canIssueInvoices && sale.arca_status === "pending" && (
          <ReconcileSaleInvoiceButton
            orgSlug={orgSlug}
            routeSheetId={routeSheetId}
            saleId={sale.id}
          />
        )}
        {canManage && canRetryDispatch && (
          <Button
            disabled={isRetryingDispatch}
            onClick={onRetryDispatch}
            size="sm"
            variant="outline"
          >
            {isRetryingDispatch ? "Despachando..." : "Reintentar despacho"}
          </Button>
        )}
        {canRemove && (
          <Button
            aria-label="Quitar venta de la hoja de ruta"
            disabled={isRemoving}
            onClick={() => setConfirmOpen(true)}
            size="icon"
            variant="ghost"
          >
            <TrashIcon className="h-4 w-4" />
          </Button>
        )}
      </div>

      {canRemove && (
        <AlertDialog onOpenChange={setConfirmOpen} open={confirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>¿Quitar esta venta?</AlertDialogTitle>
              <AlertDialogDescription>
                La venta saldrá de la hoja de ruta pero permanecerá despachada.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isRemoving}>
                Cancelar
              </AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                disabled={isRemoving}
                onClick={onRemove}
              >
                {isRemoving ? "Quitando..." : "Quitar venta"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
