import { describe, expect, it, vi } from "vitest";
import type { QueryBuilder } from "@/lib/query-builder";
import { applySalesSupplierFilter } from "./sales-filters";

function createQuery() {
  const query = {
    eq: vi.fn(() => query),
    gte: vi.fn(() => query),
    lte: vi.fn(() => query),
    ilike: vi.fn(() => query),
    or: vi.fn(() => query),
    order: vi.fn(() => query),
    range: vi.fn(() => query),
    neq: vi.fn(() => query),
    in: vi.fn(() => query),
  };
  return query as unknown as QueryBuilder & typeof query;
}

describe("applySalesSupplierFilter", () => {
  it("filters sales matching any selected supplier and can compose with other filters", () => {
    const query = createQuery();

    const result = applySalesSupplierFilter(query, ["sale-1", "sale-2"]);

    expect(result).toBe(query);
    expect(query.in).toHaveBeenCalledWith("id", ["sale-1", "sale-2"]);
    expect(query.eq).not.toHaveBeenCalled();
  });

  it("returns no sales when suppliers have no matching sale items", () => {
    const query = createQuery();

    applySalesSupplierFilter(query, []);

    expect(query.eq).toHaveBeenCalledWith(
      "id",
      "00000000-0000-0000-0000-000000000000"
    );
    expect(query.in).not.toHaveBeenCalled();
  });

  it("does not alter the query when no supplier filter is selected", () => {
    const query = createQuery();

    expect(applySalesSupplierFilter(query, null)).toBe(query);
    expect(query.eq).not.toHaveBeenCalled();
    expect(query.in).not.toHaveBeenCalled();
  });
});
