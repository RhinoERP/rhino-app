"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";

const filenamePattern = /filename="([a-zA-Z0-9-]+\.pdf)"/i;
const downloadError = "No se pudo descargar el PDF del detalle.";
const statusMessages: Record<number, string> = {
  401: "Tu sesión expiró. Volvé a iniciar sesión.",
  404: "No se encontró la venta o no tenés acceso.",
};

export function useSaleDetailPdf(orgSlug: string, saleId: string) {
  const [isDownloading, setIsDownloading] = useState(false);
  const pending = useRef(false);

  const download = async () => {
    if (pending.current) {
      return;
    }
    pending.current = true;
    setIsDownloading(true);
    try {
      const response = await fetch(
        `/api/org/${encodeURIComponent(orgSlug)}/ventas/${encodeURIComponent(saleId)}/detalle-pdf`,
        { cache: "no-store" }
      );
      const contentType = response.headers.get("Content-Type");
      if (!(response.ok && contentType?.startsWith("application/pdf"))) {
        toast.error(statusMessages[response.status] ?? downloadError);
        return;
      }

      const filename = response.headers
        .get("Content-Disposition")
        ?.match(filenamePattern)?.[1];
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = filename ?? "detalle-venta.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast.error(downloadError);
    } finally {
      pending.current = false;
      setIsDownloading(false);
    }
  };

  return { download, isDownloading };
}
