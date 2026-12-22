import { describe, expect, it } from "vitest";
import { canReadKardex, canReconcileKardex } from "./kardex-permissions";

describe("Kardex permissions", () => {
  it("allows reading only for inventory/cost readers or organization admins", () => {
    expect(canReadKardex(["inventory.manage"])).toBe(true);
    expect(canReadKardex(["columns.view_cost"])).toBe(true);
    expect(canReadKardex(["organization.admin"])).toBe(true);
    expect(canReadKardex(["purchases.manage"])).toBe(false);
    expect(canReadKardex(["inventory.read"])).toBe(false);
  });

  it("allows reconciliation only for purchase managers or organization admins", () => {
    expect(canReconcileKardex(["purchases.manage"])).toBe(true);
    expect(canReconcileKardex(["purchases.manage.all"])).toBe(true);
    expect(canReconcileKardex(["organization.admin"])).toBe(true);
    expect(canReconcileKardex(["columns.view_cost"])).toBe(false);
    expect(canReconcileKardex(["inventory.manage"])).toBe(false);
  });
});
