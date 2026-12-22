"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  activateKardexAction,
  setKardexMethodAction,
} from "@/modules/inventory/kardex/kardex.actions";
import type { KardexMethod } from "@/modules/inventory/kardex/kardex-engine";

const METHODS: { value: KardexMethod; label: string }[] = [
  { value: "LOTE", label: "Costo específico del lote" },
  { value: "PPP", label: "Promedio ponderado" },
  { value: "PEPS", label: "Primero en entrar, primero en salir" },
];

export function KardexSettings({
  orgSlug,
  enabled,
  method,
}: {
  orgSlug: string;
  enabled: boolean;
  method: KardexMethod;
}) {
  const [selected, setSelected] = useState<KardexMethod>(method);
  const [pending, startTransition] = useTransition();
  let buttonText = enabled ? "Guardar método" : "Activar Kardex";
  if (pending) {
    buttonText = "Guardando…";
  }
  const router = useRouter();
  const save = () => {
    startTransition(async () => {
      const result = enabled
        ? await setKardexMethodAction(orgSlug, selected)
        : await activateKardexAction(orgSlug, selected);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(
        enabled ? "Método guardado" : "Kardex activado con el stock de apertura"
      );
      router.refresh();
    });
  };

  return (
    <section className="max-w-2xl space-y-4 rounded-lg border p-5">
      <p className="text-sm">
        {enabled
          ? "Kardex está activo. El método se aplica al historial de esta organización; no cambia stock ni listas de precios."
          : "Al activar Kardex se toma una foto de los lotes y el costo de lista disponible en ese momento. No reconstruye costos anteriores a esa fecha."}
      </p>
      <div className="space-y-2">
        <Label htmlFor="kardex-method">Método oficial de la organización</Label>
        <select
          className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          disabled={pending}
          id="kardex-method"
          onChange={(event) => setSelected(event.target.value as KardexMethod)}
          value={selected}
        >
          {METHODS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <Button
        disabled={pending || (enabled && method === selected)}
        onClick={save}
      >
        {buttonText}
      </Button>
      <p className="text-muted-foreground text-xs">
        La primera activación puede bloquear brevemente movimientos de stock
        mientras guarda el saldo inicial. Hacelo fuera del horario pico.
      </p>
    </section>
  );
}
