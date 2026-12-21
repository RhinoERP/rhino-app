import { beforeEach, describe, expect, it, vi } from "vitest";

const createClient = vi.fn();
const getOrganizationBySlug = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: (...args: unknown[]) => createClient(...args),
}));
vi.mock("@/modules/organizations/service/organizations.service", () => ({
  getOrganizationBySlug: (...args: unknown[]) => getOrganizationBySlug(...args),
}));

const { searchBulkPaymentCustomers } = await import("./collections.service");

function createQuery(result: unknown) {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order", "limit", "or", "in", "gt"]) {
    query[method] = vi.fn(() => query);
  }
  // biome-ignore lint/suspicious/noThenProperty: Supabase query builders are thenable.
  query.then = (resolve: (value: unknown) => unknown) =>
    Promise.resolve(result).then(resolve);
  return query;
}

describe("searchBulkPaymentCustomers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns only customers with eligible pending receivables", async () => {
    getOrganizationBySlug.mockResolvedValue({ id: "org-1" });
    const customerQuery = createQuery({
      data: [
        {
          id: "customer-1",
          business_name: "Nilda Market SRL",
          fantasy_name: "Nilda Market",
        },
        {
          id: "customer-2",
          business_name: "No Pending SA",
          fantasy_name: null,
        },
        {
          id: "customer-3",
          business_name: "Cancelled SA",
          fantasy_name: null,
        },
      ],
      error: null,
    });
    const receivablesQuery = createQuery({
      data: [
        { customer_id: "customer-1", sale: { status: "COMPLETED" } },
        { customer_id: "customer-3", sale: { status: "CANCELLED" } },
      ],
      error: null,
    });
    const from = vi
      .fn()
      .mockReturnValueOnce(customerQuery)
      .mockReturnValueOnce(receivablesQuery);
    createClient.mockResolvedValue({ from });

    const customers = await searchBulkPaymentCustomers("nilda", "nilda");

    expect(customers).toEqual([
      { id: "customer-1", name: "Nilda Market (Nilda Market SRL)" },
    ]);
    expect(customerQuery.eq).toHaveBeenCalledWith("organization_id", "org-1");
    expect(customerQuery.or).toHaveBeenCalledWith(
      "business_name.ilike.%nilda%,fantasy_name.ilike.%nilda%"
    );
    expect(receivablesQuery.eq).toHaveBeenCalledWith(
      "is_collection_deferred",
      false
    );
    expect(receivablesQuery.in).toHaveBeenCalledWith("status", [
      "PENDING",
      "PARTIALLY_PAID",
    ]);
  });
});
