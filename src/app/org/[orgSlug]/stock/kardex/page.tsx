import { notFound } from "next/navigation";
import { KardexView } from "@/components/stock/kardex-view";
import { KARDEX_READ_PERMISSIONS } from "@/modules/inventory/kardex/kardex-permissions";
import { guardOrganizationPermissionAccess } from "@/modules/organizations/service/module-access.service";
import { getOrgSettings } from "@/modules/organizations/service/org-settings.service";

export default async function KardexPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  await guardOrganizationPermissionAccess(orgSlug, [
    ...KARDEX_READ_PERMISSIONS,
  ]);
  const settings = await getOrgSettings(orgSlug);
  if (!settings.kardex_enabled) {
    notFound();
  }
  return <KardexView orgSlug={orgSlug} />;
}
