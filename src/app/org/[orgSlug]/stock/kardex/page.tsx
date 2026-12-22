import { notFound } from "next/navigation";
import { KardexView } from "@/components/stock/kardex-view";
import { guardOrganizationPermissionAccess } from "@/modules/organizations/service/module-access.service";
import { getOrgSettings } from "@/modules/organizations/service/org-settings.service";

export default async function KardexPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  await guardOrganizationPermissionAccess(orgSlug, [
    "organization.admin",
    "inventory.manage",
    "columns.view_cost",
  ]);
  const settings = await getOrgSettings(orgSlug);
  if (!settings.kardex_enabled) {
    notFound();
  }
  return <KardexView orgSlug={orgSlug} />;
}
