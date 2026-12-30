import { z } from "zod";
import { getKardexReport } from "@/modules/inventory/kardex/kardex.service";
import {
  buildKardexExcel,
  buildKardexPdf,
} from "@/modules/inventory/kardex/kardex-export";

const requestSchema = z.object({
  productId: z.uuid(),
  from: z.iso.date(),
  to: z.iso.date(),
  warehouseId: z.uuid().nullable(),
  format: z.enum(["xlsx", "pdf"]),
});

export async function GET(
  request: Request,
  { params }: { params: Promise<{ orgSlug: string }> }
) {
  const { orgSlug } = await params;
  const query = new URL(request.url).searchParams;
  const parsed = requestSchema.safeParse({
    productId: query.get("productId"),
    from: query.get("from"),
    to: query.get("to"),
    warehouseId: query.get("warehouseId") || null,
    format: query.get("format"),
  });
  if (!parsed.success || parsed.data.from > parsed.data.to) {
    return Response.json(
      { error: "Los filtros de exportación no son válidos." },
      { status: 400 }
    );
  }

  try {
    const filters = parsed.data;
    const report = await getKardexReport({
      orgSlug,
      productId: filters.productId,
      from: filters.from,
      to: filters.to,
      warehouseId: filters.warehouseId,
      page: 1,
      exportAll: true,
    });
    const bytes =
      filters.format === "xlsx"
        ? await buildKardexExcel(report, filters.warehouseId)
        : await buildKardexPdf(report, filters.warehouseId, {
            from: filters.from,
            to: filters.to,
          });
    const fileProduct = (report.product.sku || report.product.id)
      .replace(/[^a-zA-Z0-9_-]/g, "-")
      .slice(0, 80);
    const body = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(body).set(bytes);
    return new Response(body, {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": `attachment; filename="kardex-${fileProduct}-${filters.from}-${filters.to}.${filters.format}"`,
        "Content-Type":
          filters.format === "xlsx"
            ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            : "application/pdf",
      },
    });
  } catch {
    return Response.json(
      { error: "No se pudo exportar el Kardex." },
      { status: 500 }
    );
  }
}
