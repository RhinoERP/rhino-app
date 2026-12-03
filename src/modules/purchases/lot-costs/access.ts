import { READ_PERMISSIONS } from "@/modules/organizations/utils/permission-groups";

export const LOT_COST_READ_PERMISSIONS = [
  ...READ_PERMISSIONS.purchases,
  "purchases.manage.all",
];

export const LOT_COST_WRITE_PERMISSIONS = [
  "purchases.manage",
  "purchases.manage.all",
];
