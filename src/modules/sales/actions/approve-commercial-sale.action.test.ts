import { beforeEach, describe, expect, it, vi } from "vitest";
import { approveCommercialSaleAction } from "./approve-commercial-sale.action";

const mocks = vi.hoisted(() => ({
  ensure: vi.fn(),
  settings: vi.fn(),
  organization: vi.fn(),
  createClient: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/modules/organizations/utils/with-permission-guard", () => ({
  ensure: mocks.ensure,
}));
vi.mock(
  "@/modules/organizations/actions/get-organization-settings.action",
  () => ({
    getOrganizationSettings: mocks.settings,
  })
);
vi.mock("@/modules/organizations/service/organizations.service", () => ({
  getOrganizationBySlug: mocks.organization,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));
vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

describe("commercial sale approval", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.settings.mockResolvedValue({
      success: true,
      data: { commercial_sale_review_enabled: true },
    });
    mocks.organization.mockResolvedValue({ id: "org-id" });
  });

  it("rejects users without the commercial approval permission", async () => {
    mocks.ensure.mockRejectedValue(new Error("Sin permiso"));
    await expect(approveCommercialSaleAction("org", "sale")).rejects.toThrow(
      "Sin permiso"
    );
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("does not approve when the organization disabled review", async () => {
    mocks.settings.mockResolvedValue({
      success: true,
      data: { commercial_sale_review_enabled: false },
    });
    await expect(approveCommercialSaleAction("org", "sale")).rejects.toThrow(
      "no está activa"
    );
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("requires collections access before approval", async () => {
    mocks.ensure
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("Sin cobranzas"));
    await expect(approveCommercialSaleAction("org", "sale")).rejects.toThrow(
      "Sin cobranzas"
    );
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("approves only an unapproved confirmed wholesale sale", async () => {
    const maybeSingle = vi
      .fn()
      .mockResolvedValue({ data: { id: "sale" }, error: null });
    const select = vi.fn().mockReturnValue({ maybeSingle });
    const is = vi.fn().mockReturnValue({ select });
    const eq = vi.fn();
    eq.mockReturnValue({ eq, is });
    const update = vi.fn().mockReturnValue({ eq });
    mocks.createClient.mockResolvedValue({
      auth: {
        getUser: vi
          .fn()
          .mockResolvedValue({ data: { user: { id: "reviewer" } } }),
      },
      from: vi.fn().mockReturnValue({ update }),
    });

    await expect(approveCommercialSaleAction("org", "sale")).resolves.toEqual({
      success: true,
    });
    expect(mocks.ensure).toHaveBeenCalledWith(
      "sales.commercial.approve",
      "org"
    );
    expect(mocks.ensure).toHaveBeenCalledWith(
      ["collections.read.all", "collections.manage", "organization.admin"],
      "org"
    );
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ commercial_approved_by: "reviewer" })
    );
    expect(eq).toHaveBeenCalledWith("status", "CONFIRMED");
    expect(is).toHaveBeenCalledWith("commercial_approved_at", null);
  });
});
