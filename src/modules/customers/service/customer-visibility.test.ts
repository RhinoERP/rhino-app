import { describe, expect, it } from "vitest";
import {
  canViewAllCustomers,
  customerSellerScopeFilter,
} from "./customer-visibility";

describe("seller customer visibility", () => {
  it("includes owned and unassigned customers without selecting other sellers", () => {
    expect(customerSellerScopeFilter("seller-id")).toBe(
      "assigned_seller_id.eq.seller-id,assigned_seller_id.is.null"
    );
  });

  it("mantiene el filtro de vendedores para quienes pueden ver todos los clientes", () => {
    expect(canViewAllCustomers(["customers.manage"])).toBe(false);
    expect(canViewAllCustomers(["customers.read.all"])).toBe(true);
    expect(canViewAllCustomers(["organization.admin"])).toBe(true);
  });
});
