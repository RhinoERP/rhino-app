"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { getDirectReceiptWarehousesAction } from "@/modules/purchases/actions/receive-purchase-now.action";

/*
 * "Pido y recibo": al guardar la compra entra directo al stock, sin pasar por
 * en tránsito ni la pantalla de recepción.
 */

export type DirectReceiveValues = {
  enabled: boolean;
  invoiceNumber: string;
  expirationDate: string;
  warehouseId: string;
};

const STORAGE_KEY = "rhinos:compra-directa";
const DEFAULT_SHELF_DAYS = 90;

export function defaultDirectReceive(): DirectReceiveValues {
  const expiration = new Date(Date.now() + DEFAULT_SHELF_DAYS * 86_400_000);
  return {
    enabled: true,
    invoiceNumber: "",
    expirationDate: expiration.toISOString().slice(0, 10),
    warehouseId: "",
  };
}

function storedEnabled(): boolean | null {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === null ? null : stored !== "off";
  } catch {
    return null;
  }
}

export function DirectReceiveCard({
  orgSlug,
  value,
  onChange,
}: {
  orgSlug: string;
  value: DirectReceiveValues;
  onChange: (next: DirectReceiveValues) => void;
}) {
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>(
    []
  );

  useEffect(() => {
    let active = true;
    getDirectReceiptWarehousesAction(orgSlug)
      .then((list) => {
        if (active) {
          setWarehouses(list);
        }
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [orgSlug]);

  // Lo último que eligió el usuario (on/off) se recuerda en este navegador.
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al abrir.
  useEffect(() => {
    const stored = storedEnabled();
    if (stored !== null && stored !== value.enabled) {
      onChange({ ...value, enabled: stored });
    }
  }, []);

  // Con un solo depósito se elige solo.
  useEffect(() => {
    const only = warehouses.length === 1 ? warehouses[0] : undefined;
    if (only && value.warehouseId !== only.id) {
      onChange({ ...value, warehouseId: only.id });
    }
  }, [warehouses, value, onChange]);

  const toggle = (enabled: boolean) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
    } catch {
      // Ignorar.
    }
    onChange({ ...value, enabled });
  };

  return (
    <Card className={value.enabled ? "border-emerald-500/40" : undefined}>
      <CardContent className="space-y-4 pt-6">
        <label className="flex items-start gap-3" htmlFor="compra-directa">
          <Switch
            checked={value.enabled}
            id="compra-directa"
            onCheckedChange={toggle}
          />
          <span>
            <span className="font-medium">
              Ya la recibí: entra al stock ahora
            </span>
            <span className="block text-muted-foreground text-sm">
              Pido y recibo en un paso, sin pasar por "en tránsito" ni por la
              recepción.
            </span>
          </span>
        </label>
        {value.enabled ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="compra-directa-factura">
                N° de factura o remito
              </Label>
              <Input
                id="compra-directa-factura"
                onChange={(e) =>
                  onChange({ ...value, invoiceNumber: e.target.value })
                }
                placeholder="Ej.: A 0003-00012345"
                value={value.invoiceNumber}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="compra-directa-vence">
                Vencimiento de la mercadería
              </Label>
              <Input
                id="compra-directa-vence"
                onChange={(e) =>
                  onChange({ ...value, expirationDate: e.target.value })
                }
                type="date"
                value={value.expirationDate}
              />
            </div>
            {warehouses.length > 1 ? (
              <div className="space-y-1">
                <Label htmlFor="compra-directa-deposito">Depósito</Label>
                <select
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  id="compra-directa-deposito"
                  onChange={(e) =>
                    onChange({ ...value, warehouseId: e.target.value })
                  }
                  value={value.warehouseId}
                >
                  <option value="">Elegí un depósito</option>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
