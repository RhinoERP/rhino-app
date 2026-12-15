import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GroupedHistorySection } from "@/components/history/grouped-history-section";
import { HistoryViewSelector } from "@/components/history/history-view-selector";
import { HistoricalSalesDataTable } from "@/components/sales/historical-sales-data-table";
import { Button } from "@/components/ui/button";
import { parseSearchParams } from "@/lib/parse-search-params";
import { getChessHistoricalSalesPage } from "@/modules/sales/historical/service/chess-historical-sales.service";

export const metadata: Metadata = {
  title: "Ventas históricas CHESS",
  description: "Consulta comprobantes históricos importados desde CHESS",
};

type HistoricalSalesPageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{
    page?: string;
    perPage?: string;
    sort?: string;
    search?: string;
    tipo?: string;
    desde?: string;
    hasta?: string;
    vista?: string;
  }>;
};

function resolvePageResult(
  pageResult:
    | { data: Awaited<ReturnType<typeof getChessHistoricalSalesPage>> }
    | { error: unknown },
  search: string | undefined
) {
  const searchFailed = "error" in pageResult && Boolean(search?.trim());
  if (searchFailed) {
    console.error(
      "No se pudo buscar en ventas históricas CHESS:",
      pageResult.error
    );
  } else if ("error" in pageResult) {
    throw pageResult.error;
  }
  return {
    searchFailed,
    result: "data" in pageResult ? pageResult.data : null,
  };
}

export default async function HistoricalSalesPage({
  params,
  searchParams,
}: HistoricalSalesPageProps) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const pagination = parseSearchParams(query, 20);
  const dateFrom = query.desde?.trim() || undefined;
  const dateTo = query.hasta?.trim() || undefined;
  const documentCode = query.tipo?.trim() || undefined;

  if (query.vista === "agrupada") {
    return (
      <main className="space-y-6">
        <div className="space-y-1">
          <p className="text-muted-foreground text-sm">Históricos / CHESS</p>
          <h1 className="font-heading text-2xl">Ventas históricas</h1>
          <p className="text-muted-foreground text-sm">
            Comprobantes agrupados por cliente para consulta. Los saldos están
            sin conciliar.
          </p>
        </div>
        <HistoryViewSelector />
        <GroupedHistorySection
          filters={{
            search: pagination.search,
            documentCode,
            dateFrom,
            dateTo,
          }}
          kind="sales"
          orgSlug={orgSlug}
          page={pagination.page}
          pageSize={pagination.pageSize}
        />
      </main>
    );
  }

  const pageResult = await getChessHistoricalSalesPage(orgSlug, {
    ...pagination,
    documentCode,
    dateFrom,
    dateTo,
  })
    .then((data) => ({ data }))
    .catch((error: unknown) => ({ error }));

  const { searchFailed, result } = resolvePageResult(
    pageResult,
    pagination.search
  );
  if (!(searchFailed || result)) {
    notFound();
  }
  const pageData = result ?? {
    data: [],
    totalCount: 0,
    page: pagination.page,
    pageSize: pagination.pageSize,
  };

  return (
    <main className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-muted-foreground text-sm">Ventas / CHESS</p>
          <h1 className="font-heading text-2xl">Ventas históricas</h1>
          <p className="max-w-3xl text-muted-foreground text-sm">
            Comprobantes importados para consulta y análisis. Son de solo
            lectura: no generan stock, facturación ARCA ni cuentas por cobrar.
            El estado de pago se muestra como no conciliado hasta vincular
            recibos y saldos.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/org/${orgSlug}/ventas`}>
            Volver a ventas operativas
          </Link>
        </Button>
      </div>

      <section className="space-y-3">
        <HistoryViewSelector />
        {searchFailed ? (
          <div
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4"
            role="alert"
          >
            <p className="text-sm">
              No pudimos realizar la búsqueda. Probá con otro nombre o número de
              comprobante.
            </p>
            <Button asChild variant="outline">
              <Link href={`/org/${orgSlug}/ventas/historicas`}>
                Limpiar búsqueda
              </Link>
            </Button>
          </div>
        ) : (
          <>
            <div className="text-muted-foreground text-sm">
              {pageData.totalCount.toLocaleString("es-AR")} comprobantes
            </div>
            <HistoricalSalesDataTable
              data={pageData.data}
              orgSlug={orgSlug}
              pageCount={Math.max(
                1,
                Math.ceil(pageData.totalCount / pageData.pageSize)
              )}
              sort={pagination.sort}
            />
          </>
        )}
      </section>
    </main>
  );
}
