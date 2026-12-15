import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateMemberAliasAction } from "./update-member-alias.action";

const mocks = vi.hoisted(() => ({
  ensure: vi.fn(),
  getOrganization: vi.fn(),
  updateAlias: vi.fn(),
  revalidate: vi.fn(),
}));

vi.mock("../utils/with-permission-guard", () => ({ ensure: mocks.ensure }));
vi.mock("../service/organizations.service", () => ({
  getOrganizationBySlug: mocks.getOrganization,
}));
vi.mock("../service/members.service", () => ({
  updateMemberAlias: mocks.updateAlias,
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));

describe("edición del alias de miembros", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getOrganization.mockResolvedValue({ id: "org-id" });
  });

  it("impide editar sin el permiso de administrador", async () => {
    mocks.ensure.mockRejectedValue(new Error("Sin permiso"));

    await expect(
      updateMemberAliasAction({
        orgSlug: "org",
        userId: "user-id",
        alias: "Ventas",
      })
    ).rejects.toThrow("Sin permiso");
    expect(mocks.ensure).toHaveBeenCalledWith("organization.admin", "org");
    expect(mocks.getOrganization).not.toHaveBeenCalled();
    expect(mocks.updateAlias).not.toHaveBeenCalled();
  });

  it("guarda el alias en la organización indicada y actualiza la vista", async () => {
    await expect(
      updateMemberAliasAction({
        orgSlug: "org",
        userId: "user-id",
        alias: "Ventas",
      })
    ).resolves.toEqual({ success: true });
    expect(mocks.updateAlias).toHaveBeenCalledWith({
      organizationId: "org-id",
      userId: "user-id",
      alias: "Ventas",
    });
    expect(mocks.revalidate).toHaveBeenCalledWith(
      "/org/org/configuracion/miembros"
    );
  });

  it("no guarda si la organización no existe", async () => {
    mocks.getOrganization.mockResolvedValue(null);

    await expect(
      updateMemberAliasAction({
        orgSlug: "org",
        userId: "user-id",
        alias: null,
      })
    ).resolves.toEqual({
      success: false,
      error: "Organización no encontrada",
    });
    expect(mocks.updateAlias).not.toHaveBeenCalled();
  });
});
