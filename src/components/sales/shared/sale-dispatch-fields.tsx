"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Props = {
  autoEnabled?: boolean;
  generating: boolean;
  disabled?: boolean;
  remittanceNumber: string;
  onRemittanceChange: (value: string) => void;
  carriers: { id: string; name: string }[];
  requireCarrier: boolean;
  carrierId: string | null;
  onCarrierChange: (id: string | null) => void;
};

export function SaleDispatchFields({
  autoEnabled,
  generating,
  disabled,
  remittanceNumber,
  onRemittanceChange,
  carriers,
  requireCarrier,
  carrierId,
  onCarrierChange,
}: Props) {
  const numberId = useId();
  const transportId = useId();
  const placeholder = autoEnabled
    ? "Generado automáticamente"
    : "Ej: 0001-00001234";
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor={numberId}>Número de remito</Label>
        <Input
          autoFocus={!autoEnabled}
          disabled={disabled || generating}
          id={numberId}
          onChange={(event) =>
            onRemittanceChange(event.target.value.slice(0, 100))
          }
          placeholder={generating ? "Generando..." : placeholder}
          value={remittanceNumber}
        />
        {autoEnabled && (
          <p className="text-muted-foreground text-xs">
            Podés editar el número antes de confirmar.
          </p>
        )}
      </div>
      {carriers.length > 0 && (
        <div className="space-y-2">
          <Label htmlFor={transportId}>
            Transporte{requireCarrier ? "" : " (opcional)"}
          </Label>
          <Select
            disabled={disabled}
            onValueChange={(v) => onCarrierChange(v === "none" ? null : v)}
            value={carrierId ?? (requireCarrier ? "" : "none")}
          >
            <SelectTrigger id={transportId}>
              <SelectValue placeholder="Seleccionar transporte..." />
            </SelectTrigger>
            <SelectContent>
              {!requireCarrier && (
                <SelectItem value="none">Sin transporte</SelectItem>
              )}
              {carriers.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </>
  );
}
