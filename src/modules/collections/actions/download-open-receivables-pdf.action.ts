"use server";

import { renderHtmlToPdfBuffer } from "@/modules/arca/server/html-to-pdf.service";
import { ensureCollectionsRead } from "@/modules/collections/utils/permissions";
import { todayInArgentina } from "../utils/customer-open-receivables";
import { buildOpenReceivablesPdfHtml } from "../utils/open-receivables-pdf";
import { getCustomerOpenReceivablesAction } from "./get-customer-open-receivables.action";
import { getGroupOpenReceivablesAction } from "./get-group-open-receivables.action";

type DownloadResult =
  | { success: true; filename: string; pdfBase64: string }
  | { success: false; error: string };

function safeFilename(value: string) {
  return (
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, "-")
      .replace(/^-|-$/gu, "")
      .slice(0, 60) || "sin-nombre"
  );
}

export async function downloadOpenReceivablesPdfAction(
  orgSlug: string,
  customerId: string,
  scope: "customer" | "group"
): Promise<DownloadResult> {
  await ensureCollectionsRead(orgSlug);
  try {
    if (scope !== "customer" && scope !== "group") {
      return { success: false, error: "Tipo de cuenta no válido" };
    }
    const group =
      scope === "group"
        ? await getGroupOpenReceivablesAction(orgSlug, customerId)
        : null;
    if (scope === "group" && !group) {
      return { success: false, error: "El cliente ya no pertenece a un grupo" };
    }
    const accounts =
      scope === "group"
        ? (group?.accounts ?? [])
        : await getCustomerOpenReceivablesAction(orgSlug, customerId);
    if (!accounts.length) {
      return {
        success: false,
        error: "No hay facturas pendientes para exportar",
      };
    }
    const title = group?.group.name ?? accounts[0].customerName ?? "Cliente";
    const html = buildOpenReceivablesPdfHtml({
      title,
      accounts,
      groupMode: scope === "group",
      today: todayInArgentina(),
      generatedAt: new Date().toLocaleString("es-AR", {
        timeZone: "America/Argentina/Buenos_Aires",
      }),
    });
    const pdf = await renderHtmlToPdfBuffer(html);
    return {
      success: true,
      filename: `facturas-pendientes-${scope === "group" ? "grupo-" : ""}${safeFilename(title)}.pdf`,
      pdfBase64: pdf.toString("base64"),
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "No se pudo generar el PDF",
    };
  }
}
