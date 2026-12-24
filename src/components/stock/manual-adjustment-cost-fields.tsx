"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  MANUAL_COST_REASON_LABEL,
  manualCostUnitLabel,
} from "@/modules/inventory/kardex/manual-adjustment-cost";

export function ManualAdjustmentCostFields({
  cost,
  reason,
  stockUnit,
  optional = false,
  disabled,
  onCostChange,
  onReasonChange,
}: {
  cost: string;
  reason: string;
  stockUnit: string;
  optional?: boolean;
  disabled: boolean;
  onCostChange: (value: string) => void;
  onReasonChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-3">
      <div className="grid gap-2">
        <Label htmlFor={`${id}-cost`}>
          Costo en ARS por {manualCostUnitLabel(stockUnit)}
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
