import { afterEach, describe, expect, it, vi } from "vitest";
import { loadCreditOnlyCustomers } from "./collections.service";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("@/modules/organizations/service/organizations.service", () => ({
  getOrganizationBySlug: async () => ({ id: "org-a" }),
}));

function query(result: { data: unknown; error?: { code: string } }) {
  const builder = Object.assign(Promise.resolve(result), {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    gt: vi.fn(() => builder),
    order: vi.fn(() => builder),
    range: vi.fn(() => builder),
    in: vi.fn(() => builder),
  });
  return builder;
}

function mockClient(permission: string, from: ReturnType<typeof vi.fn>) {
  createClient.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: { id: "seller-a" } } }) },
    rpc: async () => ({ data: [permission] }),
    from,
  });
}

afterEach(() => vi.restoreAllMocks());

describe("saldos a favor en CC Clientes", () => {
  it("suma créditos visibles de clientes asignados o libres y excluye los que ya tienen deuda visible", async () => {
    const credits = query({
      data: ["own", "own", "free", "foreign", "pending"].map((id) => ({
        customer_id: id,
        remaining_amount: 10,
      })),
    });
    const customers = query({
      data: [
        { id: "own", fantasy_name: "Almacén", assigned_seller_id: "seller-a" },
        {
          id: "free",
          fantasy_name: " ",
          business_name: "Comercio",
          assigned_seller_id: null,
        },
        {
          id: "foreign",
          fantasy_name: "Otro comercio",
          assigned_seller_id: "seller-b",
        },
      ],
    });
    mockClient(
      "collections.read",
      vi.fn().mockReturnValueOnce(credits).mockReturnValueOnce(customers)
    );

    const result = await loadCreditOnlyCustomers("org", new Set(["pending"]));

    expect(customers.eq).toHaveBeenCalledWith("organization_id", "org-a");
    expect(customers.in).toHaveBeenCalledWith("id", ["own", "free", "foreign"]);
    expect(result).toEqual({
      customers: [
        {
          customerId: "own",
          name: "Almacén",
          fantasyName: "Almacén",
          creditBalance: 20,
        },
        {
          customerId: "free",
          name: "Comercio",
          fantasyName: null,
          creditBalance: 10,
        },
      ],
      incomplete: false,
    });
  });

  it("separa un lote fallido de clientes ausentes y no crea tarjetas genéricas para el administrador", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(vi.fn());
    const ids = Array.from({ length: 102 }, (_, index) => `customer-${index}`);
    const credits = query({
      data: ids.map((customer_id) => ({ customer_id, remaining_amount: 10 })),
    });
    const failed = query({ data: null, error: { code: "PGRST000" } });
    const recovered = query({
      data: [
        {
          id: ids[101],
          fantasy_name: "Comercio",
          assigned_seller_id: "seller-b",
        },
      ],
    });
    mockClient(
      "organization.admin",
      vi
        .fn()
        .mockReturnValueOnce(credits)
        .mockReturnValueOnce(failed)
        .mockReturnValueOnce(recovered)
    );

    const result = await loadCreditOnlyCustomers("org", new Set(), "request-1");

    expect(failed.in).toHaveBeenCalledWith("id", ids.slice(0, 100));
    expect(result.customers.map((customer) => customer.customerId)).toEqual([
      ids[101],
    ]);
    expect(result.incomplete).toBe(true);
    expect(warn).toHaveBeenCalledWith("[collections:lookup]", {
      stage: "credit-customer-names",
      requestId: "request-1",
      code: "PGRST000",
      count: 100,
    });
    expect(warn).toHaveBeenCalledWith("[collections:lookup]", {
      stage: "credit-customers-unresolved",
      requestId: "request-1",
      count: 1,
    });
  });
});
