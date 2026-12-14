import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthResponse } from "@/lib/supabase/auth";
import { generateAuthorizedSaleInvoicePdfDocument } from "@/modules/arca/server/fiscal-invoice-pdf.service";
import { getRouteSheetWithSales } from "@/modules/route-sheets/service/route-sheets.service";

export const runtime = "nodejs";
export const maxDuration = 60;

const identifiers = z.object({
  orgSlug: z.string().min(1),
  routeSheetId: z.uuid(),
  saleId: z.uuid(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<z.input<typeof identifiers>> }
) {
  const authError = await requireAuthResponse();
  if (authError) {
    return authError;
  }
  const parsed = identifiers.safeParse(await context.params);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Factura no encontrada." },
      { status: 404 }
    );
  }
  const { orgSlug, routeSheetId, saleId } = parsed.data;
  const sheet = await getRouteSheetWithSales(
    orgSlug,
    routeSheetId,
    saleId
  ).catch(() => null);
  if (
    !sheet?.sales.some(
      (sale) => sale.id === saleId && sale.arca_status === "authorized"
    )
  ) {
    return NextResponse.json(
      { error: "Factura no encontrada." },
      { status: 404 }
    );
  }
  try {
    const invoice = await generateAuthorizedSaleInvoicePdfDocument({
      orgSlug,
      saleId,
    });
    return new Response(new Uint8Array(invoice.content), {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": "application/pdf",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "No se pudo generar el PDF de la factura." },
      { status: 500 }
    );
  }
}
