import { describe, expect, it } from "vitest";
import { hasSalesConfirmPermission } from "./sales-confirm-permission";

describe("sales confirmation permission", () => {
  it("does not let sellers confirm with only sales.manage", () => {
    expect(hasSalesConfirmPermission(["sales.read", "sales.manage"])).toBe(
      false
    );
    expect(hasSalesConfirmPermission(["sales.manage.all"])).toBe(false);
  });

  it("allows explicitly authorized users and organization admins", () => {
    expect(hasSalesConfirmPermission(["sales.manage", "sales.confirm"])).toBe(
      true
    );
    expect(hasSalesConfirmPermission(["organization.admin"])).toBe(true);
  });
});
