"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  deleteReportAction,
  type SavedReport,
} from "@/modules/reports/reports.actions";

export function DeleteReportDialog({
  orgSlug,
  report,
  onClose,
  onDeleted,
}: {
  orgSlug: string;
  report: Pick<SavedReport, "id" | "name"> | null;
  onClose: () => void;
  onDeleted: (saved: SavedReport[]) => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const inFlight = useRef(false);

  const confirm = async () => {
    if (!report || inFlight.current) {
      return;
    }
    inFlight.current = true;
    setDeleting(true);
    try {
      const result = await deleteReportAction(orgSlug, report.id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      onDeleted(result.saved);
      onClose();
    } catch {
      toast.error("No se pudo eliminar el reporte.");
    } finally {
      inFlight.current = false;
      setDeleting(false);
    }
  };

  return (
    <Dialog
      onOpenChange={(open) => {
        if (open || inFlight.current) {
          return;
        }
        onClose();
      }}
      open={Boolean(report)}
    >
      <DialogContent showCloseButton={!deleting}>
        <DialogHeader>
          <DialogTitle>Eliminar reporte</DialogTitle>
          <DialogDescription>
            ¿Querés eliminar{" "}
            <strong className="break-words">{report?.name}</strong>? Esta acción
            no se puede deshacer.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button disabled={deleting} onClick={onClose} variant="outline">
            Cancelar
          </Button>
          <Button disabled={deleting} onClick={confirm} variant="destructive">
            {deleting ? "Eliminando…" : "Eliminar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
