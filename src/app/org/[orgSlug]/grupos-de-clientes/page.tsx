import { CustomerGroupsList } from "@/components/customers/customer-groups-list";
import { getCustomerGroupsPageData } from "@/modules/customers/service/customer-groups-page.service";
import { guardOrganizationPermissionAccess } from "@/modules/organizations/service/module-access.service";
import { READ_PERMISSIONS } from "@/modules/organizations/utils/permission-groups";

export default async function CustomerGroupsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  await guardOrganizationPermissionAccess(orgSlug, READ_PERMISSIONS.customers);
  const data = await getCustomerGroupsPageData(orgSlug);
  return <CustomerGroupsList {...data} orgSlug={orgSlug} />;
}
