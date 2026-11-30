"use client";

import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  collectGroupedExport,
  type HistoryGroupFilters,
  type HistoryKind,
} from "@/modules/history/grouped-history";
import { loadHistoryGroupDocumentsAction } from "@/modules/history/grouped-history.actions";
import { downloadGroupedDocuments } from "./grouped-history-download";

type Scope = "page" | "filtered" | "all";
const SCOPES: { value: Scope; label: string }[] = [
  { value: "page", label: "página actual" },
  { value: "filtered", label: "todo lo filtrado" },
  { value: "all", label: "todo el histórico" },
];

export function GroupedHistoryExportButton({
  orgSlug,
  kind,
  filters,
  partyKeys,
  disabled,
}: {
  orgSlug: string;
  kind: HistoryKind;
  filters: HistoryGroupFilters;
  partyKeys: string[];
  disabled: boolean;
}) {
  const [busy, setBusy] = useState(false);
  async function handleExport(format: "csv" | "xlsx", scope: Scope) {
    setBusy(true);
    try {
      const documents = await collectGroupedExport((offset) =>
        loadHistoryGroupDocumentsAction({
          orgSlug,
          kind,
          filters: scope === "all" ? {} : filters,
          partyKeys: scope === "page" ? partyKeys : undefined,
          offset,
          limit: 500,
        })
      );
      await downloadGroupedDocuments(
        kind,
        documents,
        `${kind === "sales" ? "ventas" : "compras"}-historicas-${scope}-${new Date().toISOString().slice(0, 10)}`,
        format
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "No se pudo exportar el historial"
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button disabled={disabled || busy} size="sm" variant="outline">
          <DownloadSimpleIcon />
          {busy ? "Exportando..." : "Exportar"}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {SCOPES.map((scope, index) => (
          <div key={scope.value}>
            {index > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem onSelect={() => handleExport("csv", scope.value)}>
              CSV ({scope.label})
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => handleExport("xlsx", scope.value)}
            >
              Excel ({scope.label})
            </DropdownMenuItem>
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
