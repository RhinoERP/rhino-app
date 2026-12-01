import { describe, expect, it } from "vitest";
import { hasSalesPriceEditPermission } from "./sales-price-edit-permission";

describe("unit price editing permission", () => {
  it("keeps sellers with sales.manage unable to edit prices", () => {
    expect(hasSalesPriceEditPermission(["sales.manage"])).toBe(false);
    expect(hasSalesPriceEditPermission(["sales.manage.all"])).toBe(false);
  });

  it("allows admins and roles with the explicit permission", () => {
    expect(hasSalesPriceEditPermission(["organization.admin"])).toBe(true);
    expect(hasSalesPriceEditPermission(["sales.price.edit"])).toBe(true);
  });
});
