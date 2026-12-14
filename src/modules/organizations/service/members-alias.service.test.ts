import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateMemberAlias } from "./members.service";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  update: vi.fn(),
  eqUser: vi.fn(),
  eqOrganization: vi.fn(),
  select: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));

describe("alias de miembros", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.createClient.mockResolvedValue({
      from: () => ({ update: mocks.update }),
    });
    mocks.update.mockReturnValue({ eq: mocks.eqUser });
    mocks.eqUser.mockReturnValue({ eq: mocks.eqOrganization });
    mocks.eqOrganization.mockReturnValue({ select: mocks.select });
    mocks.select.mockReturnValue({ maybeSingle: mocks.maybeSingle });
    mocks.maybeSingle.mockResolvedValue({
      data: { user_id: "user-id" },
      error: null,
    });
  });

  it("recorta el alias y actualiza solo la membresía correspondiente", async () => {
    await updateMemberAlias({
      userId: "user-id",
      organizationId: "org-id",
      alias: "  Ventas  ",
    });

    expect(mocks.update).toHaveBeenCalledWith({ alias: "Ventas" });
    expect(mocks.eqUser).toHaveBeenCalledWith("user_id", "user-id");
    expect(mocks.eqOrganization).toHaveBeenCalledWith(
      "organization_id",
      "org-id"
    );
  });

  it("permite borrar el alias", async () => {
    await updateMemberAlias({
      userId: "user-id",
      organizationId: "org-id",
      alias: "   ",
    });
    expect(mocks.update).toHaveBeenCalledWith({ alias: null });
  });

  it("rechaza alias demasiado largos sin escribir", async () => {
    await expect(
      updateMemberAlias({
        userId: "user-id",
        organizationId: "org-id",
        alias: "x".repeat(81),
      })
    ).rejects.toThrow("80 caracteres");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("informa si el usuario no pertenece a la organización o no puede editarse", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });

    await expect(
      updateMemberAlias({
        userId: "user-id",
        organizationId: "org-id",
        alias: "Ventas",
      })
    ).rejects.toThrow("Miembro no encontrado");
  });
});
