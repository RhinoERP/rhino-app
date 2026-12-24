"use server";

import { createClient } from "@/lib/supabase/server";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";
import type { Presentation } from "../utils/product-catalog";

async function context(orgSlug: string) {
  await ensure("inventory.manage", orgSlug);
  const org = await getOrganizationBySlug(orgSlug);
  if (!org) {
    throw new Error("Organización no encontrada");
  }
  return { db: await createClient(), orgId: org.id };
}

export async function getProductPresentations(orgSlug: string) {
  const { db, orgId } = await context(orgSlug);
  const { data, error } = await db
    .from("product_presentations")
    .select("id,code,name")
    .eq("organization_id", orgId)
    .order("name");
  if (error) {
    throw new Error("No se pudieron cargar las presentaciones");
  }
  return { orgId, presentations: data };
}

export async function saveProductPresentation(
  orgSlug: string,
  input: Presentation
) {
  const { db, orgId } = await context(orgSlug);
  const fields = {
    code: input.code.trim().toUpperCase(),
    name: input.name.trim(),
  };
  const table = db.from("product_presentations");
  const query = input.id
    ? table.update(fields).eq("organization_id", orgId).eq("id", input.id)
    : table.insert({ ...fields, organization_id: orgId });
  const { error } = await query.select("id").single();
  if (error) {
    return error.code === "23505"
      ? "Ese código ya existe."
      : "No se pudo guardar la presentación.";
  }
  return null;
}
