import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveFceSettingsAction } from "./save-fce-settings.action";

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  getSettings: vi.fn(),
  updateSettings: vi.fn(),
  revalidate: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("../server/access", () => ({
  assertCanManageOrganizationArca: mocks.authorize,
}));
vi.mock("../server/repository", () => ({
  getOrganizationArcaSettingsByOrganizationId: mocks.getSettings,
  updateOrganizationArcaSettings: mocks.updateSettings,
}));

const input = {
  orgSlug: "organizacion-de-prueba",
  enabled: true,
  cbu: "1234567890123456789012",
  transferOption: "SCA" as const,
};

describe("guardar configuración FCE MiPyME sin tocar la base", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authorize.mockResolvedValue({ id: "org-1" });
    mocks.getSettings.mockResolvedValue({ organization_id: "org-1" });
    mocks.updateSettings.mockResolvedValue({});
  });

  it("autoriza la organización y persiste los campos fiscales", async () => {
    expect(await saveFceSettingsAction(input)).toEqual({ success: true });
    expect(mocks.authorize).toHaveBeenCalledWith(input.orgSlug);
    expect(mocks.updateSettings).toHaveBeenCalledWith(
      "org-1",
      expect.objectContaining({
        fce_enabled: true,
        fce_cbu: input.cbu,
        fce_transfer_option: "SCA",
      })
    );
  });

  it("no escribe si faltan CBU o autorización", async () => {
    expect(await saveFceSettingsAction({ ...input, cbu: null })).toMatchObject({
      success: false,
    });
    expect(mocks.updateSettings).not.toHaveBeenCalled();

    mocks.authorize.mockRejectedValue(new Error("Acceso denegado"));
    expect(await saveFceSettingsAction(input)).toMatchObject({
      success: false,
    });
    expect(mocks.updateSettings).not.toHaveBeenCalled();
  });
});
