"use client";

import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { SalesOrderWithCustomer } from "@/modules/sales/service/sales.service";
import {
  downloadSaleDetailPdfs,
  getSaleDetailPdfUrl,
  type SaleDetailPdfDownloadResult,
} from "@/modules/sales/utils/sale-detail-pdf-download";

type DownloadSale = Pick<
  SalesOrderWithCustomer,
  "id" | "sale_number" | "status"
>;

function getSaleLabel(sale: DownloadSale) {
  const kind = sale.status === "DRAFT" ? "Preventa" : "Venta";
  return `${kind} #${sale.sale_number ?? sale.id.slice(0, 8)}`;
}

export function BulkSaleDetailPdf({
  orgSlug,
  sales,
}: {
  orgSlug: string;
  sales: DownloadSale[];
}) {
  const [open, setOpen] = useState(false);
  const [batch, setBatch] = useState<DownloadSale[]>([]);
  const [results, setResults] = useState<SaleDetailPdfDownloadResult[]>([]);
  const [isDownloading, setIsDownloading] = useState(false);
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  const start = async () => {
    if (active.current) {
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setBatch(sales);
    setResults([]);
    setIsDownloading(true);
    try {
      await downloadSaleDetailPdfs({
        orgSlug,
        saleIds: sales.map((sale) => sale.id),
        signal: controller.signal,
        onResult: (result) => setResults((current) => [...current, result]),
      });
    } finally {
      active.current = null;
      setIsDownloading(false);
    }
  };

  const resultsById = new Map(results.map((result) => [result.saleId, result]));
  const failed = results.filter((result) => result.error).length;
  const initiated = results.length - failed;
  const skipped = batch.length - results.length;

  return (
    <Dialog
      onOpenChange={(nextOpen) => {
        if (nextOpen || !active.current) {
          setOpen(nextOpen);
        }
      }}
      open={open}
    >
      <DialogTrigger asChild>
        <Button onClick={start} size="sm" type="button" variant="outline">
          <DownloadSimpleIcon className="size-4" weight="bold" />
          Descargar detalles PDF
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={!isDownloading}>
        <DialogHeader>
          <DialogTitle>Descargar detalles PDF</DialogTitle>
          <DialogDescription>
            Se inicia una descarga por cada operación seleccionada. Si el
            navegador pide permiso para descargas múltiples, podés aceptarlo o
            usar los enlaces individuales al finalizar.
          </DialogDescription>
        </DialogHeader>

        <output className="text-sm">
          {isDownloading
            ? `Procesando ${results.length} de ${batch.length} PDF…`
            : `${initiated} de ${batch.length} descargas iniciadas${failed ? ` · ${failed} con error` : ""}${skipped ? ` · ${skipped} sin procesar` : ""}.`}
        </output>

        {!isDownloading && (
          <ul className="max-h-56 divide-y overflow-y-auto rounded-md border">
            {batch.map((sale) => {
              const result = resultsById.get(sale.id);
              return (
                <li
                  className="flex items-center justify-between gap-3 p-2 text-sm"
                  key={sale.id}
                >
                  <div>
                    <span className="font-medium">{getSaleLabel(sale)}</span>
                    {result?.error && (
                      <p className="text-destructive text-xs">{result.error}</p>
                    )}
                  </div>
                  <Button asChild size="sm" variant="ghost">
                    <a
                      aria-label={`Descargar PDF de ${getSaleLabel(sale)}`}
                      download
                      href={getSaleDetailPdfUrl(orgSlug, sale.id)}
                    >
                      Descargar PDF
                    </a>
                  </Button>
                </li>
              );
            })}
          </ul>
        )}

        <DialogFooter>
          {isDownloading ? (
            <Button
              onClick={() => active.current?.abort()}
              type="button"
              variant="outline"
            >
              Detener descargas
            </Button>
          ) : (
            <Button
              onClick={() => setOpen(false)}
              type="button"
              variant="outline"
            >
              Cerrar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
