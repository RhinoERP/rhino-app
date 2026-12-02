export function hasSalesPriceEditPermission(permissions: string[]): boolean {
  return (
    permissions.includes("organization.admin") ||
    permissions.includes("sales.price.edit")
  );
}
