"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import {
  getVolumetricAction,
  setVolumetricAction,
} from "@/modules/commercial-ai/actions/dashboard.actions";

/**
 * Cliente volumétrico (subdistribuidor): suma a la facturación del vendedor,
 * pero no a sus unidades ni a sus puntos de venta.
 */
export function VolumetricToggle({
  orgSlug,
  customerId,
}: {
  orgSlug: string;
  customerId: string;
}) {
  const [value, setValue] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    setValue(null);
    getVolumetricAction(orgSlug, customerId)
      .then((v) => {
        if (active) {
          setValue(v);
        }
      })
      .catch(() => {
        if (active) {
          setValue(false);
        }
      });
    return () => {
      active = false;
    };
  }, [orgSlug, customerId]);

  const change = async (next: boolean) => {
    setValue(next);
    const result = await setVolumetricAction(orgSlug, customerId, next);
    if (result.success) {
      toast.success(
        next
          ? "Marcado como volumétrico: no suma a unidades ni puntos de venta."
          : "Ya no es volumétrico."
      );
    } else {
      setValue(!next);
      toast.error(result.error);
    }
  };

  const id = `volumetrico-${customerId}`;
  return (
    <label
      className="flex items-start gap-3 rounded-xl border border-violet-500/30 bg-violet-500/5 p-3 text-sm"
      htmlFor={id}
    >
      <Switch
        checked={Boolean(value)}
        disabled={value === null}
        id={id}
        onCheckedChange={change}
      />
      <span>
        <span className="font-medium">Cliente volumétrico</span>
        <span className="block text-muted-foreground text-xs">
          Subdistribuidor: suma a la facturación del vendedor, no a sus unidades
          ni a sus puntos de venta.
        </span>
      </span>
    </label>
  );
}
