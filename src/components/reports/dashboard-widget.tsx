"use client";

import { EyeIcon, EyeSlashIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DashboardWidgetKey } from "@/modules/reports/dashboard-layout";

export function DashboardWidget({
  id,
  label,
  hidden,
  editing,
  onToggle,
  className,
  children,
}: {
  id: DashboardWidgetKey;
  label: string;
  hidden: boolean;
  editing: boolean;
  onToggle?: (id: DashboardWidgetKey) => void;
  className?: string;
  children: ReactNode;
}) {
  if (hidden && !editing) {
    return null;
  }
  return (
    <div
      className={cn(
        "relative min-w-0",
        editing &&
          "rounded-xl outline outline-dashed outline-1 outline-primary/40",
        className
      )}
      data-dashboard-widget={id}
    >
      {editing ? (
        <Button
          aria-label={`${hidden ? "Mostrar" : "Ocultar"} ${label}`}
          className="absolute top-2 right-2 z-10 shadow-sm"
          onClick={() => onToggle?.(id)}
          size="sm"
          type="button"
          variant={hidden ? "default" : "outline"}
        >
          {hidden ? <EyeIcon /> : <EyeSlashIcon />}
          {hidden ? "Mostrar" : "Ocultar"}
        </Button>
      ) : null}
      <div
        className={cn(
          hidden && "pointer-events-none select-none opacity-30",
          editing && "pt-10",
          "h-full"
        )}
        inert={hidden}
      >
        {children}
      </div>
    </div>
  );
}
