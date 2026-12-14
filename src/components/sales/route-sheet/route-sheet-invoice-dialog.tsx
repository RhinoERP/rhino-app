"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { FiscalExchangeRateInput } from "@/components/arca/fiscal-exchange-rate-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { BulkArcaInvoiceResult } from "@/modules/arca/actions/bulk-emit-sale-invoices.action";
import { SALE_INVOICE_BATCH_SIZE } from "@/modules/arca/types";
import { emitRouteSheetInvoicesAction } from "@/modules/route-sheets/actions/route-sheet-invoices.action";
import { routeSheetsQueryKey } from "@/modules/route-sheets/queries/query-keys";
import { getRouteSheetInvoiceState } from "@/modules/route-sheets/route-sheet-invoicing";
import type { RouteSheetWithSales } from "@/modules/route-sheets/types";
import { salesQueryKey } from "@/modules/sales/queries/query-keys";

type RouteSheetInvoiceDialogProps = {
  orgSlug: string;
  routeSheet: RouteSheetWithSales;
  onClose: () => void;
};

export function RouteSheetInvoiceDialog({
  orgSlug,
  routeSheet,
  onClose,
}: RouteSheetInvoiceDialogProps) {
  const queryClient = useQueryClient();
  const issuing = useRef(false);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [rates, setRates] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, BulkArcaInvoiceResult>>(
    {}
  );
  const [error, setError] = useState<string | null>(null);
  const rows = routeSheet.sales.map((sale) => ({
    sale,
    ...getRouteSheetInvoiceState(sale),
  }));
  const pendingSales = rows
    .filter(
      ({ sale, state }) =>
        (state === "ready" || state === "retry") && !results[sale.id]?.ok
    )
    .map(({ sale }) => sale);

  async function issueInvoices() {
    if (issuing.current) {
      return;
    }
    if (
      pendingSales.some(
        (sale) =>
          sale.currency === "USD" &&
          !(
            Number(rates[sale.id]) > 0 &&
            Number.isFinite(Number(rates[sale.id]))
          )
      )
    ) {
      setError("Ingresá la cotización fiscal de cada venta en USD.");
      return;
    }

    issuing.current = true;
    setError(null);
    setProgress({ done: 0, total: pendingSales.length });
    try {
      for (
        let offset = 0;
        offset < pendingSales.length;
        offset += SALE_INVOICE_BATCH_SIZE
      ) {
        const batch = pendingSales.slice(
          offset,
          offset + SALE_INVOICE_BATCH_SIZE
        );
        const result = await emitRouteSheetInvoicesAction({
          orgSlug,
          routeSheetId: routeSheet.id,
          sales: batch.map((sale) => ({
            saleId: sale.id,
            fiscalExchangeRate:
              sale.currency === "USD" ? Number(rates[sale.id]) : undefined,
          })),
        });
        if (!result.success) {
          setError(result.error ?? "No se pudo procesar la tanda.");
          break;
        }
        setResults((previous) => ({
          ...previous,
          ...Object.fromEntries(
            result.results.map((entry) => [entry.saleId, entry])
          ),
        }));
        setProgress({
          done: offset + batch.length,
          total: pendingSales.length,
        });
      }
    } catch {
      setError(
        "Se interrumpió la emisión. Revisá el estado de las ventas antes de reintentar."
      );
    } finally {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: routeSheetsQueryKey(orgSlug),
        }),
        queryClient.invalidateQueries({ queryKey: salesQueryKey(orgSlug) }),
      ]);
      setProgress(null);
      issuing.current = false;
    }
  }

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!(open || issuing.current)) {
          onClose();
        }
      }}
      open
    >
      <DialogContent className="sm:max-w-xl" showCloseButton={!progress}>
        <DialogHeader>
          <DialogTitle>Facturar pedidos de la hoja</DialogTitle>
          <DialogDescription>
            Se emitirá una factura por cada venta lista. Revisá los resultados
            antes de despachar.
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
          {rows.map(({ sale, state, label }) => {
            const result = results[sale.id];
            const invoiceNumber =
              (result?.ok && result.invoiceNumber) || sale.invoice_number;
            const canEnterRate =
              (state === "ready" || state === "retry") &&
              !result?.ok &&
              sale.currency === "USD";
            return (
              <li
                className="space-y-1 rounded-md border px-3 py-2 text-sm"
                key={sale.id}
              >
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="font-medium">
                    #{sale.sale_number ?? "—"} · {sale.customer_name}
                  </span>
                  <Badge variant="outline">
                    {result?.ok ? "Autorizada" : label}
                  </Badge>
                </div>
                {invoiceNumber && (
                  <p className="text-muted-foreground">
                    Factura {invoiceNumber}
                  </p>
                )}
                {result?.error && state !== "authorized" && (
                  <p className="text-destructive">{result.error}</p>
                )}
                {canEnterRate && (
                  <FiscalExchangeRateInput
                    disabled={Boolean(progress)}
                    onChange={(value) =>
                      setRates((current) => ({ ...current, [sale.id]: value }))
                    }
                    value={rates[sale.id] ?? ""}
                  />
                )}
              </li>
            );
          })}
        </ul>
        {error && (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        )}
        {progress && (
          <output className="text-muted-foreground text-sm">
            Emisión en curso · {progress.done} de {progress.total} ventas
            procesadas
          </output>
        )}
        <DialogFooter>
          <Button
            disabled={Boolean(progress)}
            onClick={onClose}
            type="button"
            variant="outline"
          >
            Cerrar
          </Button>
          <Button
            disabled={
              Boolean(progress) ||
              pendingSales.length === 0 ||
              routeSheet.status !== "PENDING"
            }
            onClick={issueInvoices}
            type="button"
          >
            Emitir {pendingSales.length}{" "}
            {pendingSales.length === 1 ? "factura" : "facturas"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
