import { beforeEach, describe, expect, it, vi } from "vitest";
import { setProductVisibilityAction } from "./product.actions";

const mocks = vi.hoisted(() => ({
  ensure: vi.fn(),
  from: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("@/modules/organizations/utils/with-permission-guard", () => ({
  ensure: mocks.ensure,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: mocks.from }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));

beforeEach(() => {
  vi.resetAllMocks();
  const orgQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: { id: "org-id" }, error: null }),
  };
  const productQuery = {
    update: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({
      data: { id: "product-id" },
      error: null,
    }),
  };
  mocks.from.mockImplementation((table: string) =>
    table === "organizations" ? orgQuery : productQuery
  );
  mocks.ensure.mockResolvedValue(undefined);
});

describe("visibilidad de productos", () => {
  it("exige gestionar inventario y el permiso de productos invisibles", async () => {
    await setProductVisibilityAction("org", "product-id", true);
    expect(mocks.ensure).toHaveBeenNthCalledWith(1, "inventory.manage", "org");
    expect(mocks.ensure).toHaveBeenNthCalledWith(
      2,
      "inventory.invisible",
      "org"
    );
    expect(mocks.from).toHaveBeenCalledWith("products");
    const productQuery = mocks.from.mock.results.find(
      (_result, index) => mocks.from.mock.calls[index][0] === "products"
    )?.value;
    expect(productQuery.update).toHaveBeenCalledWith({ is_invisible: true });
    expect(mocks.revalidate).toHaveBeenCalledWith("/org/org/stock");
  });

  it("no accede a la base cuando falta el permiso especial", async () => {
    mocks.ensure.mockImplementation((permission: string) => {
      if (permission === "inventory.invisible") {
        throw new Error("Sin permiso");
      }
    });
    await expect(
      setProductVisibilityAction("org", "product-id", true)
    ).rejects.toThrow("Sin permiso");
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("tampoco permite el cambio si falta gestionar inventario", async () => {
    mocks.ensure.mockRejectedValueOnce(new Error("Sin permiso"));
    await expect(
      setProductVisibilityAction("org", "product-id", false)
    ).rejects.toThrow("Sin permiso");
    expect(mocks.ensure).toHaveBeenCalledTimes(1);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
