"use client";

import { ScalesIcon, TagIcon } from "@phosphor-icons/react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ScaleStatus } from "@/modules/pos/hooks/use-serial-scale";
import type { PosPriceList, ScaleReading } from "@/modules/pos/utils/scale";

/* Barra de la caja: lista de precio activa (F3), balanza y atajos. */

const SHORTCUTS: [string, string][] = [
  ["F2", "Buscar"],
  ["F3", "Cambiar lista"],
  ["F4", "Pesar"],
  ["F10", "Cobrar e imprimir"],
];

export type PosShortcutHandlers = {
  onSearch: () => void;
  onCycleList: () => void;
  onWeigh: () => void;
  onConfirm: () => void;
};

const KEY_TO_HANDLER: Record<string, keyof PosShortcutHandlers> = {
  F2: "onSearch",
  F3: "onCycleList",
  F4: "onWeigh",
  F10: "onConfirm",
};

/** Atajos de teclado de la caja (funcionan aunque el foco esté en un campo). */
export function usePosShortcuts(handlers: PosShortcutHandlers, enabled = true) {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      const name = KEY_TO_HANDLER[event.key];
      if (
        !name ||
        event.repeat ||
        document.querySelector('[role="dialog"][data-state="open"]')
      ) {
        return;
      }
      event.preventDefault();
      ref.current[name]();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

function scaleLabel(status: ScaleStatus, reading: ScaleReading | null): string {
  if (status === "sin_soporte") {
    return "Balanza: usá Chrome o Edge";
  }
  if (status === "conectando") {
    return "Conectando balanza…";
  }
  if (status !== "conectada") {
    return "Conectar balanza";
  }
  if (!reading) {
    return "Balanza conectada";
  }
  return `${reading.kg.toLocaleString("es-AR", { minimumFractionDigits: 3 })} kg${reading.stable ? "" : " (moviéndose)"}`;
}

export function PosCheckoutBar({
  lists,
  activeIndex,
  onCycleList,
  scaleStatus,
  reading,
  scaleError,
  onConnectScale,
}: {
  lists: PosPriceList[];
  activeIndex: number;
  onCycleList: () => void;
  scaleStatus: ScaleStatus;
  reading: ScaleReading | null;
  scaleError: string | null;
  onConnectScale: () => void;
}) {
  const active = lists[activeIndex] ?? null;
  return (
    <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          className={cn(active && "border-amber-500 bg-amber-500/10")}
          disabled={!lists.length}
          onClick={onCycleList}
          size="sm"
          title={
            lists.length
              ? "Cambiar lista (F3)"
              : "Cargá listas en Configuración → Venta directa"
          }
          type="button"
          variant="outline"
        >
          <TagIcon />
          {active
            ? `Lista ${active.position}: ${active.name}`
            : "Lista 1: General"}
          {lists.length ? (
            <kbd className="ml-1 text-[10px] text-muted-foreground">F3</kbd>
          ) : null}
        </Button>
        <Button
          className={cn(
            scaleStatus === "conectada" &&
              "border-emerald-500 bg-emerald-500/10 tabular-nums"
          )}
          disabled={
            scaleStatus === "sin_soporte" || scaleStatus === "conectando"
          }
          onClick={onConnectScale}
          size="sm"
          type="button"
          variant="outline"
        >
          <ScalesIcon />
          {scaleLabel(scaleStatus, reading)}
        </Button>
        <div className="ml-auto flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground text-xs">
          {SHORTCUTS.map(([key, label]) => (
            <span key={key}>
              <kbd className="rounded border bg-background px-1 font-mono text-[10px]">
                {key}
              </kbd>{" "}
              {label}
            </span>
          ))}
        </div>
      </div>
      {scaleError ? (
        <p className="text-destructive text-xs">{scaleError}</p>
      ) : null}
    </div>
  );
}
