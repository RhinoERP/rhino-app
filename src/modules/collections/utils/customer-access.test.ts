import { describe, expect, it } from "vitest";
import {
  canAccessCollectionCustomer,
  canAccessCollectionReceivable,
} from "./customer-access";

const own = { scope: "own", userId: "seller-a" } as const;

describe("alcance de clientes en Cobranzas", () => {
  it.each([
    ["seller-a", "seller-a", true],
    [null, "seller-a", true],
    ["seller-b", "seller-a", false],
    ["seller-a", "seller-b", false],
    [null, "seller-b", false],
  ] as const)("combina asignación %s y vendedor del comprobante %s", (assigned_seller_id, user_id, visible) => {
    expect(
      canAccessCollectionReceivable(
        {
          customer: { assigned_seller_id },
          sale: { user_id },
          manual_invoice: null,
        },
        own
      )
    ).toBe(visible);
  });

  it("mantiene la autoría de facturas manuales y no confunde clientes invisibles con libres", () => {
    const invoice = {
      sale: null,
      manual_invoice: { created_by: "seller-a" },
    };
    expect(
      canAccessCollectionReceivable(
        { ...invoice, customer: [{ assigned_seller_id: null }] },
        own
      )
    ).toBe(true);
    expect(
      canAccessCollectionReceivable({ ...invoice, customer: null }, own)
    ).toBe(false);
    expect(canAccessCollectionCustomer({}, own)).toBe(false);
  });

  it("conserva el alcance total aunque el cliente y el comprobante sean de otro vendedor", () => {
    expect(
      canAccessCollectionReceivable(
        {
          customer: { assigned_seller_id: "seller-b" },
          sale: { user_id: "seller-b" },
          manual_invoice: null,
        },
        { ...own, scope: "all" }
      )
    ).toBe(true);
  });
});
