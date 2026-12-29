"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  MANUAL_COST_REASON_LABEL,
  type ManualCostBasis,
  manualCostUnitLabel,
  previewManualCostPerUnit,
} from "@/modules/inventory/kardex/manual-adjustment-cost";

const money = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 4,
});

export function ManualAdjustmentCostFields({
  basis,
  boxSize,
  cost,
  reason,
  stockUnit,
  optional = false,
  disabled,
  onBasisChange,
  onCostChange,
  onReasonChange,
}: {
  basis: ManualCostBasis;
  boxSize: number | null;
  cost: string;
  reason: string;
  stockUnit: string;
  optional?: boolean;
  disabled: boolean;
  onBasisChange: (value: ManualCostBasis) => void;
  onCostChange: (value: string) => void;
  onReasonChange: (value: string) => void;
}) {
  const id = useId();
  const costPerUnit =
    basis === "box" && boxSize !== null
      ? previewManualCostPerUnit(cost, boxSize)
      : null;
  return (
    <div className="grid gap-3">
      {boxSize !== null && (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-basis`}>Presentación del costo</Label>
          <select
            className="h-9 w-full rounded-md border bg-background px-3 text-sm"
            disabled={disabled}
            id={`${id}-basis`}
            onChange={(event) =>
              onBasisChange(event.target.value === "box" ? "box" : "unit")
            }
            value={basis}
          >
            <option value="box">Por caja ({boxSize} unidades)</option>
            <option value="unit">Por unidad individual</option>
          </select>
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor={`${id}-cost`}>
          Costo en ARS por{" "}
          {basis === "box" ? "caja" : manualCostUnitLabel(stockUnit)}
          {optional ? " (opcional)" : ""}
        </Label>
        <Input
          disabled={disabled}
          id={`${id}-cost`}
          inputMode="decimal"
          maxLength={17}
          onChange={(event) => onCostChange(event.target.value)}
          placeholder="Ej. 1253,64"
          value={cost}
        />
        {costPerUnit !== null && (
          <p className="text-muted-foreground text-xs">
            Equivale a {money.format(costPerUnit)} por unidad individual.
          </p>
        )}
        {stockUnit === "CAJA" && boxSize === null && (
          <p className="text-muted-foreground text-xs">
            Configurá cuántas unidades trae la caja para poder informar el costo
            por caja.
          </p>
        )}
      </div>
      {(!optional || cost.trim()) && (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-reason`}>{MANUAL_COST_REASON_LABEL}</Label>
          <Input
            disabled={disabled}
            id={`${id}-reason`}
            maxLength={500}
            onChange={(event) => onReasonChange(event.target.value)}
            placeholder="Ej. Inventario de arranque, planilla de noviembre"
            value={reason}
          />
        </div>
      )}
    </div>
  );
}
