import { beforeEach, describe, expect, it, vi } from "vitest";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";
import type { ConfirmSaleOrderInput } from "../types";
import { confirmSaleAction } from "./confirm-sale.action";
import { validateConfirmSaleStockAction } from "./validate-confirm-sale-stock.action";

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  validate: vi.fn(),
}));

vi.mock("@/modules/organizations/utils/with-permission-guard", () => ({
  ensure: vi.fn(),
}));
vi.mock("../service/sales.service", () => ({
  confirmSaleOrder: mocks.confirm,
  validateStockBeforeSaleConfirmation: mocks.validate,
}));

const input = { orgSlug: "org" } as ConfirmSaleOrderInput;

describe("single sale confirmation permissions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks the confirmation action without sales.confirm", async () => {
    vi.mocked(ensure).mockRejectedValueOnce(new Error("Sin permiso"));
    await expect(confirmSaleAction(input)).rejects.toThrow("Sin permiso");
    expect(ensure).toHaveBeenCalledWith("sales.confirm", "org");
    expect(mocks.confirm).not.toHaveBeenCalled();
  });

  it("blocks the stock validation action without sales.confirm", async () => {
    vi.mocked(ensure).mockRejectedValueOnce(new Error("Sin permiso"));
    await expect(validateConfirmSaleStockAction(input)).rejects.toThrow(
      "Sin permiso"
    );
    expect(ensure).toHaveBeenCalledWith("sales.confirm", "org");
    expect(mocks.validate).not.toHaveBeenCalled();
  });
});
