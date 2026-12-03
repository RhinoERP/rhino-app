/** Confirmar es independiente de crear o editar preventas. */
export function hasSalesConfirmPermission(permissions: string[]): boolean {
  return (
    permissions.includes("organization.admin") ||
    permissions.includes("sales.confirm")
  );
}
