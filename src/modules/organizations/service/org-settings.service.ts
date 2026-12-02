import { createClient } from "@/lib/supabase/server";
import {
  type OrganizationSettingsData,
  organizationSettingsSchema,
} from "../types/organization-settings";
import { getOrganizationBySlug } from "./organizations.service";

export const OrgSettingsSchema = organizationSettingsSchema;
export type OrgSettings = OrganizationSettingsData;

async function getOrgSettingsRecord(orgSlug: string) {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("organization_settings")
    .select("settings")
    .eq("organization_id", org.id)
    .maybeSingle();

  if (error) {
    throw new Error(`Error al obtener configuración: ${error.message}`);
  }

  return { orgId: org.id, supabase, settings: data?.settings };
}

export async function getOrgSettings(orgSlug: string): Promise<OrgSettings> {
  const { settings } = await getOrgSettingsRecord(orgSlug);
  return OrgSettingsSchema.parse(settings ?? {});
}

export async function updateOrgSettings(
  orgSlug: string,
  patch: Partial<OrgSettings>
): Promise<OrgSettings> {
  const { orgId, supabase, settings } = await getOrgSettingsRecord(orgSlug);
  const current = OrgSettingsSchema.parse(settings ?? {});
  const merged = OrgSettingsSchema.parse({ ...current, ...patch });

  const { error } = await supabase.from("organization_settings").upsert(
    {
      organization_id: orgId,
      // Other modules keep their own keys in this JSON column.
      settings: {
        ...(settings && typeof settings === "object" && !Array.isArray(settings)
          ? settings
          : {}),
        ...merged,
      },
      updated_at: new Date().toISOString(),
    },
    { onConflict: "organization_id" }
  );

  if (error) {
    throw new Error(`Error al actualizar configuración: ${error.message}`);
  }

  return merged;
}
