const filenamePattern = /filename="([a-zA-Z0-9-]+\.pdf)"/i;
const saleDetailPdfDownloadError = "No se pudo descargar el PDF del detalle.";
const statusMessages: Record<number, string> = {
  401: "Tu sesión expiró. Volvé a iniciar sesión.",
  404: "No se encontró la venta o no tenés acceso.",
};

export function getSaleDetailPdfUrl(orgSlug: string, saleId: string) {
  return `/api/org/${encodeURIComponent(orgSlug)}/ventas/${encodeURIComponent(saleId)}/detalle-pdf`;
}

export async function downloadSaleDetailPdf(
  orgSlug: string,
  saleId: string,
  signal?: AbortSignal
): Promise<void> {
  const response = await fetch(getSaleDetailPdfUrl(orgSlug, saleId), {
    cache: "no-store",
    signal,
  });
  const contentType = response.headers.get("Content-Type");
  if (!(response.ok && contentType?.startsWith("application/pdf"))) {
    throw new Error(
      statusMessages[response.status] ?? saleDetailPdfDownloadError
    );
  }

  const filename = response.headers
    .get("Content-Disposition")
    ?.match(filenamePattern)?.[1];
  const blob = await response.blob();
  signal?.throwIfAborted();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  try {
    link.href = url;
    link.download = filename ?? "detalle-venta.pdf";
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    URL.revokeObjectURL(url);
  }
}

export type SaleDetailPdfDownloadResult = {
  saleId: string;
  error: string | null;
};

export async function downloadSaleDetailPdfs({
  orgSlug,
  saleIds,
  signal,
  onResult,
}: {
  orgSlug: string;
  saleIds: readonly string[];
  signal: AbortSignal;
  onResult: (result: SaleDetailPdfDownloadResult) => void;
}): Promise<void> {
  for (const saleId of saleIds) {
    if (signal.aborted) {
      break;
    }
    let error: string | null = null;
    try {
      await downloadSaleDetailPdf(orgSlug, saleId, signal);
    } catch (cause) {
      error = getSaleDetailPdfDownloadError(cause);
    }
    if (!signal.aborted) {
      onResult({ saleId, error });
    }
  }
}

export function getSaleDetailPdfDownloadError(cause: unknown): string {
  return cause instanceof Error &&
    Object.values(statusMessages).includes(cause.message)
    ? cause.message
    : saleDetailPdfDownloadError;
}
