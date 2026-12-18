import { CostsView } from "@/components/costs/costs-view";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";

/** Costos (Kardex): para quien gestiona inventario o puede ver costos. */
export default async function CostsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  await ensure(["inventory.manage", "columns.view_cost"], orgSlug);
  const org = await getOrganizationBySlug(orgSlug);
  return <CostsView orgName={org?.name ?? ""} orgSlug={orgSlug} />;
}
