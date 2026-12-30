"use client";

import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { recordKardexManualAdjustmentCostAction } from "@/modules/inventory/kardex/kardex.actions";
import {
  type ManualCostBasis,
  parseManualAdjustmentCost,
} from "@/modules/inventory/kardex/manual-adjustment-cost";
import { ManualAdjustmentCostFields } from "./manual-adjustment-cost-fields";

export function KardexAdjustmentCostDialog({
  boxSize,
  current,
  lot,
  movementId,
  onSaved,
  orgSlug,
  stockUnit,
}: {
  boxSize: number | null;
  current: {
    unit_cost_ars: number;
    revision_id: string;
    reason: string;
  } | null;
  lot: string;
  movementId: string;
  onSaved: () => void;
  orgSlug: string;
  stockUnit: string;
}) {
  const [open, setOpen] = useState(false);
  const [basis, setBasis] = useState<ManualCostBasis>("unit");
  const [cost, setCost] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState<string | null>(null);
  const title = current ? "Corregir costo" : "Informar costo";

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = parseManualAdjustmentCost(cost, reason, basis);
    if (!parsed.success) {
      setError(
        "Ingresá un costo en ARS de hasta cuatro decimales y su motivo o referencia."
      );
      return;
    }
    setError("");
    setSaving(true);
    try {
      const result = await recordKardexManualAdjustmentCostAction(orgSlug, {
        ...parsed.data,
        movementId,
        expectedRevision: revision,
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setOpen(false);
      toast.success("Costo del ajuste guardado");
      onSaved();
    } catch {
      setError("No se pudo guardar el costo. Volvé a intentarlo.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      onOpenChange={(next) => {
        if (saving) {
          return;
        }
        if (next) {
          setBasis(!current && boxSize !== null ? "box" : "unit");
          setCost(current ? String(current.unit_cost_ars) : "");
          setReason("");
          setError("");
          setRevision(current?.revision_id ?? null);
        }
        setOpen(next);
      }}
      open={open}
    >
      <DialogTrigger asChild>
        <Button className="h-auto p-0" size="sm" type="button" variant="link">
          {title}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title} del ajuste</DialogTitle>
          <DialogDescription>
            Lote {lot}. Kardex recalcula la valuación desde este movimiento.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          {current && (
            <p className="text-muted-foreground text-sm">
              Referencia anterior: {current.reason}
            </p>
          )}
          <ManualAdjustmentCostFields
            basis={basis}
            boxSize={boxSize}
            cost={cost}
            disabled={saving}
            onBasisChange={(next) => {
              setBasis(next);
              setCost("");
              setError("");
            }}
            onCostChange={setCost}
            onReasonChange={setReason}
            reason={reason}
            stockUnit={stockUnit}
          />
          {error && (
            <p className="text-destructive text-sm" role="alert">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              disabled={saving}
              onClick={() => setOpen(false)}
              type="button"
              variant="outline"
            >
              Cancelar
            </Button>
            <Button disabled={saving} type="submit">
              {saving ? "Guardando…" : "Guardar costo"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
