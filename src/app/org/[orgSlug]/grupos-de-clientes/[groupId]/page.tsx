import { notFound } from "next/navigation";
import { CustomerGroupDetail } from "@/components/customers/customer-group-detail";
import { getCustomerGroupsPageData } from "@/modules/customers/service/customer-groups-page.service";
import { guardOrganizationPermissionAccess } from "@/modules/organizations/service/module-access.service";
import { READ_PERMISSIONS } from "@/modules/organizations/utils/permission-groups";

export default async function CustomerGroupDetailPage({
  params,
}: {
  params: Promise<{ orgSlug: string; groupId: string }>;
}) {
  const { orgSlug, groupId } = await params;
  await guardOrganizationPermissionAccess(orgSlug, READ_PERMISSIONS.customers);
  const data = await getCustomerGroupsPageData(orgSlug, groupId);
  const group = data.groups.find((item) => item.id === groupId);
  if (!group) {
    notFound();
  }
  const members = data.members.filter((member) => member.group_id === groupId);
  const memberIds = new Set(members.map((member) => member.customer_id));
  return (
    <CustomerGroupDetail
      accounts={data.accounts.filter((account) =>
        memberIds.has(account.customerId)
      )}
      canFilterBySeller={data.canFilterBySeller}
      canManage={data.canManage}
      canReadCollections={data.canReadCollections}
      customers={data.customers.filter(
        (customer) =>
          !data.members.some((member) => member.customer_id === customer.id)
      )}
      group={group}
      members={members}
      orgSlug={orgSlug}
    />
  );
}
