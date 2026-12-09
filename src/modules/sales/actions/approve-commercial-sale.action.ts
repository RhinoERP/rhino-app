"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationSettings } from "@/modules/organizations/actions/get-organization-settings.action";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";

export async function approveCommercialSaleAction(
  orgSlug: string,
  saleId: string
) {
  await ensure("sales.commercial.approve", orgSlug);
  await ensure(
    ["collections.read.all", "collections.manage", "organization.admin"],
    orgSlug
  );
  const settings = await getOrganizationSettings(orgSlug);
  if (!(settings.success && settings.data)) {
    throw new Error("No se pudo verificar la configuración comercial");
  }
  if (!settings.data.commercial_sale_review_enabled) {
    throw new Error("La revisión comercial no está activa");
  }

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization?.id) {
    throw new Error("Organización no encontrada");
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("Sesión no válida");
  }

  const { data: sale, error } = await supabase
    .from("sales_orders")
    .update({
      commercial_approved_at: new Date().toISOString(),
      commercial_approved_by: user.id,
      updated_at: new Date().toISOString(),
    } as never)
    .eq("id", saleId)
    .eq("organization_id", organization.id)
    .eq("sales_channel", "WHOLESALE")
    .eq("document_type", "STANDARD")
    .eq("status", "CONFIRMED")
    .is("commercial_approved_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`No se pudo aprobar la venta: ${error.message}`);
  }
  if (!sale) {
    throw new Error("La venta ya fue aprobada o no está confirmada");
  }
  revalidatePath(`/org/${orgSlug}/ventas`);
  revalidatePath(`/org/${orgSlug}/ventas/${saleId}`);
  return { success: true };
}
