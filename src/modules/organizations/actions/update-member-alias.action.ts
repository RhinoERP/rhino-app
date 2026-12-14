"use server";

import { revalidatePath } from "next/cache";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";
import { updateMemberAlias } from "../service/members.service";
import { getOrganizationBySlug } from "../service/organizations.service";

export async function updateMemberAliasAction(params: {
  orgSlug: string;
  userId: string;
  alias: string | null;
}): Promise<{ success: boolean; error?: string }> {
  await ensure("organization.admin", params.orgSlug);

  try {
    const organization = await getOrganizationBySlug(params.orgSlug);
    if (!organization) {
      return { success: false, error: "Organización no encontrada" };
    }

    await updateMemberAlias({
      organizationId: organization.id,
      userId: params.userId,
      alias: params.alias,
    });
    revalidatePath(`/org/${params.orgSlug}/configuracion/miembros`);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Error actualizando alias",
    };
  }
}
