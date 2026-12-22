"use client";

import { Fragment, useState } from "react";
import { BookExportButton } from "@/components/accounting/book-export-button";
import { ManualJournalEntryDialog } from "@/components/accounting/manual-journal-entry-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency } from "@/lib/format";
import { useLibroDiario } from "@/modules/accounting/queries/queries.client";

const TIPOS_EVENTO = [
  { value: "FACTURA_VENTA", label: "Factura Venta" },
  { value: "FACTURA_COMPRA", label: "Factura Compra" },
  { value: "NC_VENTA", label: "NC Venta" },
  { value: "ND_VENTA", label: "ND Venta" },
  { value: "NC_COMPRA", label: "NC Compra" },
  { value: "COBRO", label: "Cobro" },
  {
    value: "COBRO_RETENCION_AJUSTE",
    label: "Ajuste de cobranza y retenciones",
  },
  { value: "COBRO_CHEQUE_RECHAZADO", label: "Rechazo de cheque de cobranza" },
  { value: "ORDEN_PAGO", label: "Orden de Pago" },
  { value: "ORDEN_PAGO_AJUSTE", label: "Ajuste de pago" },
  { value: "ORDEN_PAGO_ENDOSO_RECHAZADO", label: "Rechazo de cheque endosado" },
  {
    value: "ORDEN_PAGO_ENDOSO_DEVUELTO",
    label: "Devolución de cheque endosado",
  },
  { value: "ASIENTO_MANUAL", label: "Asiento Manual" },
  { value: "CONTRA_ASIENTO", label: "Contra Asiento" },
];

function defaultDesde(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

function defaultHasta(): string {
  return new Date().toISOString().slice(0, 10);
}

type Props = {
  orgId: string;
  orgSlug: string;
};

type DiarioRowItem = ReturnType<typeof useLibroDiario>["data"] extends
  | { rows: (infer R)[] }
  | undefined
  ? R
  : never;

type DiarioDayGroup = {
  date: string;
  rows: DiarioRowItem[];
  totalDebe: number;
  totalHaber: number;
};

function formatDayLabel(date: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(`${date}T00:00:00`));
}

function groupRowsByDate(rows: DiarioRowItem[]): DiarioDayGroup[] {
  const groups = new Map<string, DiarioDayGroup>();

  for (const row of rows) {
    const existing = groups.get(row.fecha);
    const debe = Number(row.debe);
    const haber = Number(row.haber);

    if (existing) {
      existing.rows.push(row);
      existing.totalDebe += debe;
      existing.totalHaber += haber;
      continue;
    }

    groups.set(row.fecha, {
      date: row.fecha,
      rows: [row],
      totalDebe: debe,
      totalHaber: haber,
    });
  }

  return [...groups.values()];
}

function DiarioRow({
  row,
  isNewEntry,
}: {
  row: DiarioRowItem;
  isNewEntry: boolean;
}) {
  return (
    <TableRow className={isNewEntry ? "border-t-2" : ""} key={row.linea_id}>
      <TableCell className="text-muted-foreground text-xs">
        {isNewEntry ? row.numero : ""}
      </TableCell>
      <TableCell className="text-sm">
        {isNewEntry ? (
          <div className="space-y-1">
            <span className="font-medium">{row.descripcion ?? "—"}</span>
            <p className="text-muted-foreground text-xs">
              {TIPOS_EVENTO.find((event) => event.value === row.tipo_evento)
                ?.label ??
                row.tipo_evento ??
                "Sin tipo"}
            </p>
          </div>
        ) : null}
      </TableCell>
      <TableCell className="text-sm">
        {row.cuenta_nombre ?? (
          <span className="text-muted-foreground italic">Sin cuenta</span>
        )}
        {row.cuenta_codigo && (
          <span className="ml-1 text-muted-foreground text-xs">
            ({row.cuenta_codigo})
          </span>
        )}
      </TableCell>
      <TableCell className="text-right font-mono text-sm">
        {Number(row.debe) > 0 ? formatCurrency(Number(row.debe)) : ""}
      </TableCell>
      <TableCell className="text-right font-mono text-sm">
        {Number(row.haber) > 0 ? formatCurrency(Number(row.haber)) : ""}
      </TableCell>
    </TableRow>
  );
}

export function LibroDiario({ orgId }: Props) {
  const [desde, setDesde] = useState(defaultDesde());
  const [hasta, setHasta] = useState(defaultHasta());
  const [tipoEvento, setTipoEvento] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [isManualEntryOpen, setIsManualEntryOpen] = useState(false);

  const { data, isLoading, isError, error } = useLibroDiario({
    orgId,
    desde,
    hasta,
    page,
    pageSize: 100,
    tipoEvento,
  });
  const dayGroups = groupRowsByDate(data?.rows ?? []);

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap items-end gap-4">
        <div className="grid gap-1.5">
          <Label>Desde</Label>
          <Input
            className="w-36"
            onChange={(e) => {
              setDesde(e.target.value);
              setPage(1);
            }}
            type="date"
            value={desde}
          />
        </div>
        <div className="grid gap-1.5">
          <Label>Hasta</Label>
          <Input
            className="w-36"
            onChange={(e) => {
              setHasta(e.target.value);
              setPage(1);
            }}
            type="date"
            value={hasta}
          />
        </div>
        <div className="grid gap-1.5">
          <Label>Tipo de evento</Label>
          <Select
            onValueChange={(v) => {
              setTipoEvento(v === "__all__" ? undefined : v);
              setPage(1);
            }}
            value={tipoEvento ?? "__all__"}
          >
            <SelectTrigger className="w-48">
              <SelectValue placeholder="Todos" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">Todos</SelectItem>
              {TIPOS_EVENTO.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button onClick={() => setIsManualEntryOpen(true)} type="button">
            Nuevo asiento manual
          </Button>
          <BookExportButton
            buildHref={(format) =>
              `/api/contabilidad/diario?org_id=${orgId}&desde=${desde}&hasta=${hasta}&format=${format}${tipoEvento ? `&tipo_evento=${tipoEvento}` : ""}`
            }
          />
        </div>
      </div>

      <ManualJournalEntryDialog
        onOpenChange={setIsManualEntryOpen}
        open={isManualEntryOpen}
        orgId={orgId}
      />

      {/* Table */}
      {isLoading && (
        <p className="py-8 text-center text-muted-foreground text-sm">
          Cargando...
        </p>
      )}
      {isError && (
        <p className="py-8 text-center text-destructive text-sm">
          {error instanceof Error ? error.message : "Error al cargar el diario"}
        </p>
      )}
      {data && (
        <>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">N°</TableHead>
                  <TableHead>Descripción</TableHead>
                  <TableHead>Cuenta</TableHead>
                  <TableHead className="text-right">Debe</TableHead>
                  <TableHead className="text-right">Haber</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dayGroups.length === 0 && (
                  <TableRow>
                    <TableCell
                      className="py-8 text-center text-muted-foreground text-sm"
                      colSpan={5}
                    >
                      No hay registros para el período seleccionado.
                    </TableCell>
                  </TableRow>
                )}
                {dayGroups.map((group) => {
                  let lastEntryId = "";

                  return (
                    <Fragment key={group.date}>
                      <TableRow className="bg-muted/30">
                        <TableCell className="font-medium text-sm" colSpan={5}>
                          {formatDayLabel(group.date)}
                        </TableCell>
                      </TableRow>
                      {group.rows.map((row) => {
                        const isNewEntry = row.journal_entry_id !== lastEntryId;
                        lastEntryId = row.journal_entry_id;
                        return (
                          <DiarioRow
                            isNewEntry={isNewEntry}
                            key={row.linea_id}
                            row={row}
                          />
                        );
                      })}
                      <TableRow className="bg-muted/40 font-semibold">
                        <TableCell colSpan={3}>Total del día</TableCell>
                        <TableCell className="text-right font-mono">
                          {formatCurrency(group.totalDebe)}
                        </TableCell>
                        <TableCell className="text-right font-mono">
                          {formatCurrency(group.totalHaber)}
                        </TableCell>
                      </TableRow>
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">
              {data.total} líneas totales
            </span>
            <div className="flex items-center gap-2">
              <Button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                size="sm"
                variant="outline"
              >
                Anterior
              </Button>
              <span className="text-muted-foreground">
                Página {page} de {Math.ceil(data.total / 100) || 1}
              </span>
              <Button
                disabled={page * 100 >= data.total}
                onClick={() => setPage((p) => p + 1)}
                size="sm"
                variant="outline"
              >
                Siguiente
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
