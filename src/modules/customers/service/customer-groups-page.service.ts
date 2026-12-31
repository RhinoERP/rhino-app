import { getGroupReceivablesByOrgSlug } from "@/modules/collections/service/collections.service";
import { getCustomerGroups } from "@/modules/customers/service/customer-groups.service";
import { canViewAllCustomers } from "@/modules/customers/service/customer-visibility";
import { getVisibleCustomersByOrgSlug } from "@/modules/customers/service/customers.service";
import type { GroupPickerCustomer } from "@/modules/customers/utils/customer-group-customer-filters";
import { READ_PERMISSIONS } from "@/modules/organizations/utils/permission-groups";
import { getSalesAccessContext } from "@/modules/sales/service/sales.service";

export async function getCustomerGroupsPageData(
  orgSlug: string,
  groupId?: string
) {
  const [groupData, customers, access] = await Promise.all([
    getCustomerGroups(orgSlug),
    getVisibleCustomersByOrgSlug(orgSlug, "all"),
    getSalesAccessContext(orgSlug),
  ]);
  const canReadCollections =
    access.isOrganizationAdmin ||
    READ_PERMISSIONS.collections.some((permission) =>
      access.permissions.includes(permission)
    );
  const canFilterBySeller = canViewAllCustomers(access.permissions);
  const visibleNames = new Map(
    customers.map((customer) => [customer.id, customer.business_name])
  );
  const members = groupData.members
    .filter((member) => visibleNames.has(member.customer_id))
    .map((member) => ({
      ...member,
      business_name: visibleNames.get(member.customer_id) ?? "",
    }));
  const customerIds = [
    ...new Set(
      members
        .filter((member) => !groupId || member.group_id === groupId)
        .map((member) => member.customer_id)
    ),
  ];
  const accounts =
    canReadCollections && customerIds.length
      ? await getGroupReceivablesByOrgSlug(orgSlug, customerIds, {
          openOnly: !groupId,
          includeLastPayment: Boolean(groupId),
        })
      : [];
  return {
    groups: groupData.groups,
    members,
    customers: customers
      .filter(
        (customer) =>
          customer.is_active === true &&
          (canFilterBySeller ||
            (Boolean(access.userId) &&
              (!customer.assigned_seller_id ||
                customer.assigned_seller_id === access.userId)))
      )
      .map(
        (customer): GroupPickerCustomer => ({
          id: customer.id,
          name: customer.business_name,
          fantasyName: customer.fantasy_name,
          clientNumber: customer.client_number,
          cuit: customer.cuit,
          sellerId: customer.assigned_seller_id,
          city: customer.city,
          province: customer.province,
          isActive: customer.is_active === true,
        })
      ),
    accounts,
    canManage:
      access.isOrganizationAdmin ||
      access.permissions.includes("customers.manage"),
    canReadCollections,
    canFilterBySeller,
  };
}
