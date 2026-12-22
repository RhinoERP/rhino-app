"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCanManageOrganizationArca } from "../server/access";
import {
  getOrganizationArcaSettingsByOrganizationId,
  updateOrganizationArcaSettings,
} from "../server/repository";

const schema = z
  .object({
    orgSlug: z.string().min(1),
    enabled: z.boolean(),
    cbu: z
      .string()
      .regex(/^\d{22}$/)
      .nullable(),
    transferOption: z.enum(["SCA", "ADC"]).nullable(),
  })
  .refine(
    (input) => !input.enabled || (input.cbu && input.transferOption),
    "Para habilitar FCE MiPyME, informá CBU y opción de circulación."
  );

export async function saveFceSettingsAction(input: {
  orgSlug: string;
  enabled: boolean;
  cbu: string | null;
  transferOption: "SCA" | "ADC" | null;
}): Promise<{ success: true } | { success: false; error: string }> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Configuración FCE inválida.",
    };
  }
  try {
    const organization = await assertCanManageOrganizationArca(
      parsed.data.orgSlug
    );
    const settings = await getOrganizationArcaSettingsByOrganizationId(
      organization.id
    );
    if (!settings) {
      return {
        success: false,
        error: "Configurá ARCA antes de habilitar facturas de crédito MiPyME.",
      };
    }
    await updateOrganizationArcaSettings(organization.id, {
      fce_enabled: parsed.data.enabled,
      fce_cbu: parsed.data.cbu,
      fce_transfer_option: parsed.data.transferOption,
      updated_at: new Date().toISOString(),
    });
    revalidatePath(`/org/${parsed.data.orgSlug}/configuracion/arca`);
    return { success: true };
  } catch {
    return {
      success: false,
      error:
        "No se pudo guardar la configuración FCE. Revisá tus permisos e intentá de nuevo.",
    };
  }
}
