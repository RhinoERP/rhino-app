"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type SaleNextStepsDialogProps = {
  step: "dispatch" | "deliver" | null;
  onAdvance: () => void;
  onClose: () => void;
  canAdvance?: boolean;
};

export function SaleNextStepsDialog({
  step,
  onAdvance,
  onClose,
  canAdvance = true,
}: SaleNextStepsDialogProps) {
  let description =
    "La venta avanzó. El próximo paso requiere aprobación o continuar desde el flujo de despacho correspondiente.";
  if (canAdvance && step === "dispatch") {
    description =
      "La venta quedó confirmada. Podés seguir con el despacho sin volver al listado.";
  } else if (canAdvance && step === "deliver") {
    description =
      "La venta quedó despachada. Podés marcarla como entregada ahora.";
  }

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open={step !== null}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>¿Querés avanzar más pasos?</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={onClose} type="button" variant="outline">
            Quedarme acá
          </Button>
          {canAdvance && (
            <Button onClick={onAdvance} type="button">
              {step === "dispatch" ? "Continuar al despacho" : "Entregar venta"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
