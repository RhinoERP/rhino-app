import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthResponse } from "@/lib/supabase/auth";
import { renderHtmlToPdfBuffer } from "@/modules/arca/server/html-to-pdf.service";
import { getOrganizationLayoutData } from "@/modules/organizations/service/organizations.service";
import { isOrganizationModuleEnabled } from "@/modules/organizations/utils/module-flags";
import { READ_PERMISSIONS } from "@/modules/organizations/utils/permission-groups";
import { getSaleDetailPdfLinkedRemittances } from "@/modules/sales/server/sale-detail-pdf-dispatch.service";
import {
  buildSaleDetailPdfHtml,
  getSaleDetailPdfFilename,
  showsSaleDetailPdfDocuments,
} from "@/modules/sales/server/sale-detail-pdf-document";
import { getSalesOrderById } from "@/modules/sales/service/sales.service";
import { canDownloadSaleDetailPdf } from "@/modules/sales/utils/sale-detail-pdf";

export const runtime = "nodejs";
export const maxDuration = 60;

const identifiers = z.object({
  orgSlug: z.string().min(1),
  saleId: z.uuid(),
});

const cacheHeaders = { "Cache-Control": "private, no-store" };

function notFound() {
  return NextResponse.json(
    { error: "Venta no encontrada." },
    { status: 404, headers: cacheHeaders }
  );
}

export async function GET(
  _request: Request,
  context: { params: Promise<z.input<typeof identifiers>> }
) {
  const authError = await requireAuthResponse();
  if (authError) {
    authError.headers.set("Cache-Control", cacheHeaders["Cache-Control"]);
    return authError;
  }

  const parsed = identifiers.safeParse(await context.params);
  if (!parsed.success) {
    return notFound();
  }

  const { orgSlug, saleId } = parsed.data;
  try {
    const layout = await getOrganizationLayoutData(orgSlug);
    if (!layout) {
      return notFound();
    }
    const canRead = layout.permissions.some(
      (permission) =>
        permission === "organization.admin" ||
        READ_PERMISSIONS.sales.includes(permission)
    );
    if (
      !(
        canRead &&
        isOrganizationModuleEnabled(layout.currentOrganization, "wholesale")
      )
    ) {
      return notFound();
    }

    // Uses the session client and enforces organization, channel and own/all scope.
    const sale = await getSalesOrderById(orgSlug, saleId);
    if (!(sale && canDownloadSaleDetailPdf(sale))) {
      return notFound();
    }

    const canReadOrders = layout.permissions.some(
      (permission) =>
        permission === "organization.admin" ||
        READ_PERMISSIONS.orders.includes(permission)
    );
    const linkedRemittances =
      canReadOrders && showsSaleDetailPdfDocuments(sale.status)
        ? await getSaleDetailPdfLinkedRemittances(orgSlug, sale)
        : [];
    const html = buildSaleDetailPdfHtml(
      sale,
      layout.currentOrganization.name,
      linkedRemittances
    );
    const content = await renderHtmlToPdfBuffer(html);
    return new Response(new Uint8Array(content), {
      headers: {
        ...cacheHeaders,
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${getSaleDetailPdfFilename(sale)}"`,
      },
    });
  } catch (error) {
    console.error("Error al generar el PDF de detalle de venta:", error);
    return NextResponse.json(
      { error: "No se pudo generar el PDF del detalle." },
      { status: 500, headers: cacheHeaders }
    );
  }
}
