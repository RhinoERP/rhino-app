/** The seller can see their own customers and those available to be assigned. */
export function customerSellerScopeFilter(userId: string): string {
  return `assigned_seller_id.eq.${userId},assigned_seller_id.is.null`;
}

export function canViewAllCustomers(permissions: string[]): boolean {
  return (
    permissions.includes("organization.admin") ||
    permissions.includes("clients.read.all") ||
    permissions.includes("customers.read.all") ||
    permissions.includes("sales.read.all") ||
    permissions.includes("sales.manage.all")
  );
}
