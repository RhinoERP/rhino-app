export const KARDEX_READ_PERMISSIONS = [
  "organization.admin",
  "inventory.manage",
  "columns.view_cost",
] as const;

export const KARDEX_RECONCILE_PERMISSIONS = [
  "organization.admin",
  "purchases.manage",
  "purchases.manage.all",
] as const;

export function canReadKardex(permissions: readonly string[]): boolean {
  return KARDEX_READ_PERMISSIONS.some((permission) =>
    permissions.includes(permission)
  );
}

export function canReconcileKardex(permissions: readonly string[]): boolean {
  return KARDEX_RECONCILE_PERMISSIONS.some((permission) =>
    permissions.includes(permission)
  );
}

export function canRecordManualAdjustmentCost(
  permissions: readonly string[]
): boolean {
  return (
    permissions.includes("organization.admin") ||
    permissions.includes("inventory.manage")
  );
}
