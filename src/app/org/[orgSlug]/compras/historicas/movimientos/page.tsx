import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  historyAmount,
  historyDate,
} from "@/modules/purchases/historical/chess-history";
import {
  PAYMENT_MATCH_LABELS,
  paymentMovementFiltersSchema,
} from "@/modules/purchases/historical/purchase-settlement";
import { getPurchasePaymentMovementsPage } from "@/modules/purchases/historical/service/chess-purchase-history.service";

export const metadata: Metadata = {
  title: "Pagos históricos de compras CHESS",
};

export default async function PurchasePaymentMovementsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{
    proveedor?: string;
    clase?: string;
    comprobante?: string;
    page?: string;
  }>;
}) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const parsed = paymentMovementFiltersSchema
    .extend({ page: z.coerce.number().int().min(1).max(100_000).default(1) })
    .safeParse({
      supplierCode: query.proveedor,
      matchStatus: query.clase ?? (query.comprobante ? "all" : "ADVANCE"),
      documentId: query.comprobante,
      page: query.page,
    });
  const basePath = `/org/${orgSlug}/compras/historicas/movimientos`;
  if (!parsed.success) {
    return (
      <main className="space-y-4">
        <h1 className="font-heading text-2xl">Pagos históricos de compras</h1>
        <p>Revisá los filtros de movimientos.</p>
        <Link className="text-primary hover:underline" href={basePath}>
          Limpiar filtros
        </Link>
      </main>
    );
  }
  const filters = parsed.data;
  const result = await getPurchasePaymentMovementsPage(orgSlug, filters);
  if (!result) {
    notFound();
  }
  const pageCount = Math.max(1, Math.ceil(result.totalCount / result.pageSize));
  function pageLink(page: number) {
    const search = new URLSearchParams({
      page: String(page),
      clase: filters.matchStatus,
    });
    if (filters.supplierCode) {
      search.set("proveedor", filters.supplierCode);
    }
    if (filters.documentId) {
      search.set("comprobante", filters.documentId);
    }
    return `${basePath}?${search.toString()}`;
  }
  return (
    <main className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-muted-foreground text-sm">
            Históricos / Compras / CHESS
          </p>
          <h1 className="font-heading text-2xl">
            Pagos, anticipos y excepciones
          </h1>
        </div>
        <Button asChild variant="outline">
          <Link href={`/org/${orgSlug}/compras/historicas`}>
            Volver a compras históricas
          </Link>
        </Button>
      </div>
      <p className="max-w-4xl text-muted-foreground text-sm">
        Los AN son anticipos históricos sin factura identificada en estos
        archivos; no prueban saldo a favor disponible hoy. Las referencias sin
        vínculo se conservan para revisión y no se imputan automáticamente.
        NC/MI son ajustes, no pagos adicionales en efectivo.
      </p>
      <form action={basePath} className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-sm" htmlFor="payment-supplier">
          Código CHESS del proveedor
          <Input
            className="w-64"
            defaultValue={filters.supplierCode}
            id="payment-supplier"
            maxLength={50}
            name="proveedor"
            placeholder="Todos los proveedores"
          />
        </label>
        <label className="space-y-1 text-sm">
          Clase de movimiento
          <select
            className="flex h-9 w-72 rounded-md border bg-background px-3 text-sm"
            defaultValue={filters.matchStatus}
            name="clase"
          >
            <option value="all">Todos los movimientos</option>
            {Object.entries(PAYMENT_MATCH_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {filters.documentId ? (
          <input name="comprobante" type="hidden" value={filters.documentId} />
        ) : null}
        <Button type="submit">Consultar</Button>
        <Button asChild variant="outline">
          <Link href={basePath}>Limpiar filtros</Link>
        </Button>
      </form>
      <p className="text-muted-foreground text-sm">
        {result.totalCount.toLocaleString("es-AR")} renglones · página{" "}
        {result.page} de {pageCount}
      </p>
      <section
        aria-label="Movimientos históricos de proveedores"
        className="max-h-[70dvh] overflow-auto rounded-lg border"
      >
        <table className="w-full min-w-[1100px] text-left text-sm">
          <thead className="sticky top-0 z-10 bg-muted">
            <tr>
              {[
                "Proveedor",
                "Orden de pago",
                "Fecha OP",
                "Estado OP",
                "Comprobante",
                "Clasificación",
                "Entrega",
                "Origen",
              ].map((label) => (
                <th
                  className="whitespace-nowrap px-3 py-2 font-medium"
                  key={label}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.data.map((row) => (
              <tr className="border-t" key={row.id}>
                <td className="px-3 py-3">
                  {row.supplier_name}
                  <p className="text-muted-foreground text-xs">
                    Código {row.supplier_chess_code}
                  </p>
                </td>
                <td className="px-3 py-3">{row.order_number}</td>
                <td className="whitespace-nowrap px-3 py-3">
                  {historyDate(row.issue_date)}
                </td>
                <td className="px-3 py-3">
                  {row.source_status === "CANCELADA"
                    ? "Pagada / completada"
                    : "Emitida sin pagar"}
                </td>
                <td className="px-3 py-3">
                  {row.historical_document_id ? (
                    <Link
                      className="text-primary hover:underline"
                      href={`/org/${orgSlug}/compras/historicas/${row.historical_document_id}`}
                    >
                      {row.document_code} {row.document_letter}{" "}
                      {row.document_series}-{row.document_number}
                    </Link>
                  ) : (
                    `${row.document_code} ${row.document_letter} ${row.document_series}-${row.document_number}`
                  )}
                </td>
                <td className="px-3 py-3">
                  {PAYMENT_MATCH_LABELS[row.match_status]}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                  {historyAmount(row.delivery_amount, row.currency)}
                </td>
                <td className="px-3 py-3 text-xs">
                  {row.source_file} · fila {row.source_row}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {result.data.length === 0 ? (
          <p className="p-6 text-muted-foreground text-sm">
            No hay movimientos para estos filtros.
          </p>
        ) : null}
      </section>
      <div className="flex justify-end gap-3">
        {result.page > 1 ? (
          <Button asChild variant="outline">
            <Link href={pageLink(result.page - 1)}>Anterior</Link>
          </Button>
        ) : (
          <Button disabled variant="outline">
            Anterior
          </Button>
        )}
        {result.page < pageCount ? (
          <Button asChild variant="outline">
            <Link href={pageLink(result.page + 1)}>Siguiente</Link>
          </Button>
        ) : (
          <Button disabled variant="outline">
            Siguiente
          </Button>
        )}
      </div>
    </main>
  );
}
