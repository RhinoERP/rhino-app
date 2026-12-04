"use client";

import { CaretDownIcon, CaretRightIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  type HistoryGroupDocument,
  type HistoryGroupFilters,
  type HistoryKind,
  type HistoryPartyGroup,
  historyGroupAmount,
  historyGroupDate,
} from "@/modules/history/grouped-history";
import { loadHistoryGroupDocumentsAction } from "@/modules/history/grouped-history.actions";
import { historyOptionalAmount } from "@/modules/purchases/historical/chess-history";
import { purchaseAppliedAmount } from "@/modules/purchases/historical/purchase-settlement";
import { HistoryPartyExportButton } from "./history-party-export-button";

export function HistoryPartyGroupPanel({
  group,
  orgSlug,
  kind,
  filters,
}: {
  group: HistoryPartyGroup;
  orgSlug: string;
  kind: HistoryKind;
  filters: HistoryGroupFilters;
}) {
  const [open, setOpen] = useState(false);
  const [documents, setDocuments] = useState<HistoryGroupDocument[]>([]);
  const [totalCount, setTotalCount] = useState(group.document_count);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  async function loadMore() {
    if (loading) {
      return;
    }
    setLoading(true);
    setError(false);
    try {
      const page = await loadHistoryGroupDocumentsAction({
        orgSlug,
        kind,
        filters,
        partyKeys: [group.party_key],
        offset: documents.length,
        limit: 20,
      });
      setDocuments((previous) => [...previous, ...page.data]);
      setTotalCount(page.totalCount);
      setLoaded(true);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }
  return (
    <Collapsible
      className="rounded-lg border bg-card"
      onOpenChange={(value) => {
        setOpen(value);
        if (value && !loaded) {
          loadMore();
        }
      }}
      open={open}
    >
      <div className="flex flex-wrap items-center gap-3 rounded-lg p-4 hover:bg-muted/30">
        <CollapsibleTrigger className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left">
          <div className="min-w-0">
            <p className="truncate font-semibold">{group.party_name}</p>
            <p className="text-muted-foreground text-xs">
              {Number(group.document_count).toLocaleString("es-AR")}{" "}
              comprobantes
              {group.party_key.startsWith("code:")
                ? ` · Código CHESS ${group.party_key.slice(5)}`
                : ""}
            </p>
          </div>
          <span className="flex shrink-0 items-center gap-2 text-sm">
            {open ? "Ocultar" : "Ver comprobantes"}
            {open ? <CaretDownIcon /> : <CaretRightIcon />}
          </span>
        </CollapsibleTrigger>
        {kind === "purchases" ? (
          <Link
            className="text-primary text-sm hover:underline"
            href={`/org/${orgSlug}/compras/historicas/movimientos?proveedor=${encodeURIComponent(group.party_key.slice(5))}`}
          >
            Pagos y anticipos
          </Link>
        ) : null}
        <HistoryPartyExportButton
          filters={filters}
          kind={kind}
          orgSlug={orgSlug}
          partyKey={group.party_key}
        />
      </div>
      <CollapsibleContent className="space-y-3 px-4 pb-4">
        {documents.length > 0 ? (
          <div className="max-h-[60dvh] overflow-auto rounded-md border">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="sticky top-0 z-10 bg-muted">
                <tr>
                  {[
                    "Fecha",
                    "Comprobante",
                    "Clasificación",
                    kind === "sales"
                      ? "Importe con signo"
                      : "Movimiento de deuda",
                    "Estado de cuenta",
                    ...(kind === "purchases"
                      ? ["Importe aplicado", "Diferencia por conciliar"]
                      : []),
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
                {documents.map((doc) => (
                  <tr className="border-t" key={doc.id}>
                    <td className="whitespace-nowrap px-3 py-2">
                      {historyGroupDate(doc.document_date)}
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        className="font-medium text-primary hover:underline"
                        href={`/org/${orgSlug}/${kind === "sales" ? "ventas" : "compras"}/historicas/${doc.id}`}
                      >
                        {doc.printed_number}
                      </Link>
                      <p className="text-muted-foreground text-xs">
                        {doc.document_code} · {doc.document_name}
                      </p>
                    </td>
                    <td className="px-3 py-2">{doc.classification}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                      {historyGroupAmount(doc.signed_amount, doc.currency)}
                    </td>
                    <td className="px-3 py-2">{doc.settlement_label}</td>
                    {kind === "purchases" ? (
                      <>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                          {historyOptionalAmount(
                            purchaseAppliedAmount(doc),
                            doc.currency
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                          {historyOptionalAmount(
                            doc.unexplained_amount,
                            doc.currency
                          )}
                        </td>
                      </>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {loaded && documents.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No hay comprobantes para estos filtros.
          </p>
        ) : null}
        {error ? (
          <div className="flex items-center gap-3 text-sm" role="alert">
            <p>No pudimos cargar los comprobantes.</p>
            <Button onClick={loadMore} size="sm" variant="outline">
              Reintentar
            </Button>
          </div>
        ) : null}
        {loading ? (
          <p aria-live="polite" className="text-muted-foreground text-sm">
            Cargando comprobantes...
          </p>
        ) : null}
        {loaded && documents.length < totalCount && !error ? (
          <Button
            disabled={loading}
            onClick={loadMore}
            size="sm"
            variant="outline"
          >
            Cargar más ({documents.length} de {totalCount})
          </Button>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
}
