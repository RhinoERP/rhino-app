import { KardexSettings } from "@/components/stock/kardex-settings";
import { getOrgSettings } from "@/modules/organizations/service/org-settings.service";

export default async function KardexSettingsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const settings = await getOrgSettings(orgSlug);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-heading text-2xl">Kardex valorizado</h1>
        <p className="text-muted-foreground text-sm">
          Costos históricos de entradas y salidas por producto, lote y depósito.
        </p>
      </div>
      <KardexSettings
        enabled={settings.kardex_enabled}
        method={settings.kardex_method}
        orgSlug={orgSlug}
      />
    </div>
  );
}
