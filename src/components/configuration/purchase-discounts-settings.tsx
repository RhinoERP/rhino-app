"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { updateOrgSettingsAction } from "@/modules/organizations/actions/update-org-settings.action";

export function PurchaseDiscountsSettings({
  orgSlug,
  enabled,
  includeTaxes,
  trackLotCosts,
}: {
  orgSlug: string;
  enabled: boolean;
  includeTaxes: boolean;
  trackLotCosts: boolean;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const save = (patch: {
    purchase_discounts_enabled?: boolean;
    post_invoice_discounts_include_taxes?: boolean;
    lot_cost_tracking_enabled?: boolean;
  }) => {
    startTransition(async () => {
      const result = await updateOrgSettingsAction(orgSlug, patch);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["org", orgSlug] });
      await queryClient.invalidateQueries({
        queryKey: ["products", "by-supplier", orgSlug],
      });
      router.refresh();
      toast.success("Configuración guardada");
    });
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Descuentos de compra</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-4 rounded-lg border p-4">
          <div className="space-y-1">
            <Label htmlFor="purchase-discounts-enabled">
              Descuentos desglosados
            </Label>
            <p className="text-muted-foreground text-sm">
              Cinco descuentos habituales en las listas de proveedores y tres
              descuentos post factura por línea de compra.
            </p>
          </div>
          <Switch
            checked={enabled}
            disabled={pending}
            id="purchase-discounts-enabled"
            onCheckedChange={(value) =>
              save({ purchase_discounts_enabled: value })
            }
          />
        </div>
        {enabled && (
          <div className="flex items-center justify-between gap-4 rounded-lg border p-4">
            <div className="space-y-1">
              <Label htmlFor="post-invoice-include-taxes">
                Calcular descuentos post factura con impuestos
              </Label>
              <p className="text-muted-foreground text-sm">
                Apagado: se calculan sobre el neto sin impuestos. Encendido:
                sobre el neto más impuestos. Solo cambia el costo operativo, no
                el total de la compra ni la deuda. Aplica a nuevas líneas; las
                guardadas conservan su base.
              </p>
            </div>
            <Switch
              checked={includeTaxes}
              disabled={pending}
              id="post-invoice-include-taxes"
              onCheckedChange={(value) =>
                save({ post_invoice_discounts_include_taxes: value })
              }
            />
          </div>
        )}
        <div className="flex items-center justify-between gap-4 rounded-lg border p-4">
          <div className="space-y-1">
            <Label htmlFor="lot-cost-tracking-enabled">
              Consolidado de costos por lote
            </Label>
            <p className="text-muted-foreground text-sm">
              Guarda el costo histórico de los nuevos ingresos de productos sin
              variantes y habilita el consolidado en el menú de precios.
            </p>
          </div>
          <Switch
            checked={trackLotCosts}
            disabled={pending}
            id="lot-cost-tracking-enabled"
            onCheckedChange={(value) =>
              save({ lot_cost_tracking_enabled: value })
            }
          />
        </div>
      </CardContent>
    </Card>
  );
}
