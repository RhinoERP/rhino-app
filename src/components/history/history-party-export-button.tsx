"use client";

import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  collectGroupedExport,
  type HistoryGroupFilters,
  type HistoryKind,
  historyPartyExportFileName,
} from "@/modules/history/grouped-history";
import { loadHistoryGroupDocumentsAction } from "@/modules/history/grouped-history.actions";
import { downloadGroupedDocuments } from "./grouped-history-download";

export function HistoryPartyExportButton({
  orgSlug,
  kind,
  filters,
  partyKey,
}: {
  orgSlug: string;
  kind: HistoryKind;
  filters: HistoryGroupFilters;
  partyKey: string;
}) {
  const [busy, setBusy] = useState(false);
  async function handleExport(format: "csv" | "xlsx") {
    setBusy(true);
    try {
      const documents = await collectGroupedExport((offset) =>
        loadHistoryGroupDocumentsAction({
          orgSlug,
          kind,
          filters,
          partyKeys: [partyKey],
          offset,
          limit: 500,
        })
      );
      await downloadGroupedDocuments(
        kind,
        documents,
        historyPartyExportFileName(kind, partyKey),
        format
      );
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "No se pudo exportar el grupo"
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label={
            kind === "sales"
              ? "Exportar comprobantes del cliente"
              : "Exportar comprobantes del proveedor"
          }
          disabled={busy}
          size="sm"
          variant="outline"
        >
          <DownloadSimpleIcon />
          {busy ? "Exportando..." : "Exportar"}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => handleExport("csv")}>
          CSV
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => handleExport("xlsx")}>
          Excel
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
