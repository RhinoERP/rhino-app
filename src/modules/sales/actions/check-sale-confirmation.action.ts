"use server";

import { createClient } from "@/lib/supabase/server";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";

export async function checkSaleConfirmation(orgSlug: string, saleId: string) {
  await ensure("sales.confirm", orgSlug);
  const org = await getOrganizationBySlug(orgSlug);
  if (!org) {
    throw new Error("Organización no encontrada");
  }
  if (org.production_enabled) {
    return false;
  }
  const client = await createClient();
  const { data, error } = await client
    .from("orders")
    .select("id")
    .eq("organization_id", org.id)
    .eq("sales_order_id", saleId)
    .limit(1);
  if (error) {
    throw new Error("No se pudo verificar el pedido de la venta.");
  }
  return data.length === 0;
}
