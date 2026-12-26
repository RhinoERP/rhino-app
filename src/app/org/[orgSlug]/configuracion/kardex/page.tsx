import { KardexSettings } from "@/components/stock/kardex-settings";
import { guardOrganizationPermissionAccess } from "@/modules/organizations/service/module-access.service";
import { getOrgSettings } from "@/modules/organizations/service/org-settings.service";

export default async function KardexSettingsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  await guardOrganizationPermissionAccess(orgSlug, "organization.admin");
  const settings = await getOrgSettings(orgSlug);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-heading text-2xl">Kardex</h1>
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
