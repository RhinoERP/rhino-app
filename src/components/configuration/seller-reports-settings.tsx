"use client";

import { ChartBarIcon } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { updateOrgSettingsAction } from "@/modules/organizations/actions/update-org-settings.action";

export function SellerReportsSettings({
  orgSlug,
  enabled,
}: {
  orgSlug: string;
  enabled: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const toggle = (value: boolean) => {
    startTransition(async () => {
      const result = await updateOrgSettingsAction(orgSlug, {
        seller_reports_enabled: value,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      router.refresh();
      toast.success("Acceso a reportes actualizado");
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <ChartBarIcon className="size-5" weight="duotone" />
          Reportes
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between gap-4 rounded-lg border p-4">
          <div>
            <p className="font-medium text-sm">
              Permitir reportes a vendedores
            </p>
            <p className="text-muted-foreground text-sm">
              Cada vendedor solo puede consultar fuentes permitidas por sus
              permisos y datos dentro de su alcance.
            </p>
          </div>
          <Switch
            aria-label="Permitir reportes a vendedores"
            checked={enabled}
            disabled={pending}
            onCheckedChange={toggle}
          />
        </div>
      </CardContent>
    </Card>
  );
}
