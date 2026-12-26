import "server-only";

import { createAdminClient } from "@/lib/supabase/admin-client";
import { organizationSettingsSchema } from "@/modules/organizations/types/organization-settings";

export async function readReportSettings(organizationId: string) {
  const { data, error } = await createAdminClient()
    .from("organization_settings")
    .select("settings")
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) {
    throw new Error("No se pudo leer la configuración de reportes.");
  }
  const settings = organizationSettingsSchema.parse(data?.settings ?? {});
  return {
    seller_reports_enabled: settings.seller_reports_enabled,
    report_sales_by_dispatch: settings.report_sales_by_dispatch,
    report_excluded_customer_ids: settings.report_excluded_customer_ids,
    report_excluded_seller_ids: settings.report_excluded_seller_ids,
  };
}
