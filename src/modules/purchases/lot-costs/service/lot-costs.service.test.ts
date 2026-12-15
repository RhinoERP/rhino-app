import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCostProducts } from "./lot-costs.service";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ from: mocks.from })),
}));
vi.mock("@/modules/organizations/service/org-settings.service", () => ({}));
vi.mock("@/modules/organizations/service/organizations.service", () => ({}));

function makeQuery(data: unknown, count: number | null = null) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    ilike: vi.fn(() => query),
    or: vi.fn(() => query),
    gt: vi.fn(() => query),
    is: vi.fn(() => query),
    order: vi.fn(() => query),
    range: vi.fn().mockResolvedValue({ data, count, error: null }),
  };
  return query;
}

describe("buscar productos para el consolidado", () => {
  beforeEach(() => vi.clearAllMocks());

  it("combina nombre/SKU y proveedor asignado en la consulta paginada", async () => {
    const suppliers = makeQuery([{ id: "supplier-1" }], 1);
    const products = makeQuery([{ id: "product-1" }], 21);
    mocks.from.mockImplementation((table: string) =>
      table === "suppliers" ? suppliers : products
    );

    const result = await getCostProducts(
      { client: { from: mocks.from } as never, organizationId: "org-1" },
      "Bodega Norte",
      2
    );

    expect(suppliers.ilike).toHaveBeenCalledWith("name", "%Bodega Norte%");
    expect(products.or).toHaveBeenCalledWith(
      expect.stringContaining("supplier_id.in.(supplier-1)")
    );
    expect(products.range).toHaveBeenCalledWith(20, 39);
    expect(result).toMatchObject({ count: 21, supplierSearchTruncated: false });
  });

  it("limita coincidencias de proveedor y avisa si hay que precisar la búsqueda", async () => {
    const suppliers = makeQuery([{ id: "supplier-1" }], 101);
    const products = makeQuery([], 0);
    mocks.from.mockImplementation((table: string) =>
      table === "suppliers" ? suppliers : products
    );

    const result = await getCostProducts(
      { client: { from: mocks.from } as never, organizationId: "org-1" },
      "Al",
      1
    );

    expect(products.or).toHaveBeenCalledWith(
      expect.stringContaining("supplier_id.in.(supplier-1)")
    );
    expect(result.supplierSearchTruncated).toBe(true);
  });

  it("no busca nombres de proveedores para un término de una letra", async () => {
    const products = makeQuery([], 0);
    mocks.from.mockReturnValue(products);

    await getCostProducts(
      { client: { from: mocks.from } as never, organizationId: "org-1" },
      "A",
      1
    );

    expect(mocks.from).toHaveBeenCalledTimes(1);
    expect(products.or).toHaveBeenCalledTimes(2);
  });
});
