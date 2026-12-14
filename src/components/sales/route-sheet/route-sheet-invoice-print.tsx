"use client";

import { PrinterIcon } from "@phosphor-icons/react";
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
import { listRouteSheetInvoicePdfsAction } from "@/modules/route-sheets/actions/route-sheet-invoices.action";
import { mergeInvoicePdfs } from "@/modules/route-sheets/merge-invoice-pdfs";

type PdfProgress = { done: number; total: number };

async function downloadInvoicePdf(
  url: string,
  label: string,
  signal: AbortSignal
) {
  try {
    const response = await fetch(url, { signal });
    if (
      !(
        response.ok &&
        response.headers.get("Content-Type")?.includes("application/pdf")
      )
    ) {
      throw new Error("El servidor no devolvió el PDF.");
    }
    return { label, bytes: new Uint8Array(await response.arrayBuffer()) };
  } catch {
    throw new Error(`No se pudo descargar la factura ${label}.`);
  }
}

async function* loadInvoicePdfs({
  basePath,
  invoices,
  signal,
  onProgress,
}: {
  basePath: string;
  invoices: { id: string; label: string }[];
  signal: AbortSignal;
  onProgress: (progress: PdfProgress) => void;
}) {
  let done = 0;
  for (const invoice of invoices) {
    yield await downloadInvoicePdf(
      `${basePath}/${invoice.id}`,
      invoice.label,
      signal
    );
    signal.throwIfAborted();
    done += 1;
    onProgress({ done, total: invoices.length });
  }
}

async function buildInvoicePdf(
  orgSlug: string,
  routeSheetId: string,
  signal: AbortSignal,
  onProgress: (progress: PdfProgress) => void
) {
  const result = await listRouteSheetInvoicePdfsAction({
    orgSlug,
    routeSheetId,
  });
  signal.throwIfAborted();
  if (!result.success) {
    throw new Error(result.error);
  }
  const { invoices, scheduledDate } = result;
  onProgress({ done: 0, total: invoices.length });
  const basePath = `/api/org/${encodeURIComponent(orgSlug)}/route-sheets/${routeSheetId}/invoices`;
  const bytes = await mergeInvoicePdfs(
    loadInvoicePdfs({ basePath, invoices, signal, onProgress })
  );
  return {
    filename: `Facturas_hoja_de_ruta_${scheduledDate}.pdf`,
    blob: new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
  };
}

export function RouteSheetInvoicePrint({
  orgSlug,
  routeSheetId,
}: {
  orgSlug: string;
  routeSheetId: string;
}) {
  const activeRequest = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false);
  const [progress, setProgress] = useState<PdfProgress | null>(null);
  const [file, setFile] = useState<{ url: string; filename: string } | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const fileUrl = file?.url;

  useEffect(() => () => activeRequest.current?.abort(), []);
  useEffect(() => {
    if (fileUrl) {
      return () => URL.revokeObjectURL(fileUrl);
    }
  }, [fileUrl]);

  function close() {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setOpen(false);
    setProgress(null);
    setFile(null);
  }

  async function preparePdf() {
    if (activeRequest.current) {
      return;
    }
    const request = new AbortController();
    const { signal } = request;
    activeRequest.current = request;
    setOpen(true);
    setProgress({ done: 0, total: 0 });
    setFile(null);
    setError(null);

    try {
      const { filename, blob } = await buildInvoicePdf(
        orgSlug,
        routeSheetId,
        signal,
        setProgress
      );
      signal.throwIfAborted();
      setFile({ filename, url: URL.createObjectURL(blob) });
    } catch (failure) {
      if (!signal.aborted) {
        setError(
          failure instanceof Error
            ? failure.message
            : "No se pudo preparar el PDF."
        );
      }
    } finally {
      if (activeRequest.current === request) {
        activeRequest.current = null;
        setProgress(null);
      }
    }
  }

  return (
    <Dialog
      onOpenChange={async (next) => {
        if (next) {
          await preparePdf();
        } else {
          close();
        }
      }}
      open={open}
    >
      <DialogTrigger asChild>
        <Button size="sm" type="button" variant="outline">
          <PrinterIcon className="mr-1 size-4" />
          Imprimir todas las facturas
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Facturas de la hoja de ruta</DialogTitle>
          <DialogDescription>
            El PDF reúne las facturas autorizadas en el orden de la hoja.
          </DialogDescription>
        </DialogHeader>
        {progress && (
          <output className="text-muted-foreground text-sm">
            {progress.total
              ? `Preparando PDF · ${progress.done} de ${progress.total} facturas`
              : "Buscando facturas autorizadas…"}
          </output>
        )}
        {error && (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button onClick={close} type="button" variant="outline">
            {progress ? "Cancelar" : "Cerrar"}
          </Button>
          {error && (
            <Button onClick={preparePdf} type="button">
              Reintentar
            </Button>
          )}
          {file && (
            <>
              <Button asChild variant="outline">
                <a download={file.filename} href={file.url}>
                  Descargar PDF
                </a>
              </Button>
              <Button asChild>
                <a href={file.url} rel="noreferrer" target="_blank">
                  Abrir para imprimir
                </a>
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
