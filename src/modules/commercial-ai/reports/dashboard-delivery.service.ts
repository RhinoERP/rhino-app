import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { getCreditStatus } from "../service/usage.service";
import { loadDashboard } from "./dashboard.service";
import {
  counterToWhatsApp,
  dashboardToWhatsApp,
  zonesToWhatsApp,
} from "./dashboard-text";
import {
  appLink,
  type DeliveryOutcome,
  deliverText,
  reportAccessForUser,
  sellerTargetFor,
} from "./report-delivery.service";
import type { ReportAccess } from "./run-report";
import { argentinaClock } from "./whatsapp-report";

/*
 * Tablero diario por WhatsApp: a la hora elegida (días hábiles), cada vendedor
 * con su celular cargado recibe su avance; el gerente, el de la empresa y el
 * resumen por zona. Solo sale si hay objetivo cargado para el mes.
 */

export type DashboardSchedule = { active: boolean; hour: number };

export const DEFAULT_DASHBOARD_SCHEDULE: DashboardSchedule = {
  active: false,
  hour: 17,
};

export function sanitizeDashboardSchedule(input: unknown): DashboardSchedule {
  const raw = (input && typeof input === "object" ? input : {}) as Record<
    string,
    unknown
  >;
  const hour = Math.round(Number(raw.hour));
  return {
    active: raw.active === true,
    hour:
      Number.isFinite(hour) && hour >= 0 && hour <= 23
        ? hour
        : DEFAULT_DASHBOARD_SCHEDULE.hour,
  };
}

export const DASHBOARD_TITLE = "Tablero comercial";

export type DashboardSendOutcome = DeliveryOutcome | "sin_objetivo";

/** Arma el tablero de este usuario y se lo manda. */
export async function deliverDashboard(
  admin: SupabaseClient,
  access: ReportAccess
): Promise<DashboardSendOutcome> {
  const target = await sellerTargetFor(
    admin,
    access.organizationId,
    access.userId
  );
  if (!target) {
    return "sin_whatsapp";
  }
  const data = await loadDashboard(access, { withoutSession: true });
  if (!data.hasGoals) {
    return "sin_objetivo";
  }
  target.userName = access.userName;
  const link = appLink(access.orgSlug, "seccion=reportes&tablero=1");
  const parts = [
    dashboardToWhatsApp(data, {
      title: access.isManager
        ? "Avance de la empresa"
        : `Tu avance, ${access.userName.split(" ")[0]}`,
      link: data.zones?.length ? null : link,
    }),
  ];
  if (data.counter) {
    parts.push(counterToWhatsApp(data.counter));
  }
  if (data.zones?.length) {
    parts.push(zonesToWhatsApp(data.zones, { today: data.today, link }));
  }
  return deliverText(admin, target, {
    userName: access.userName,
    title: DASHBOARD_TITLE,
    text: parts.join("\n\n"),
  });
}

/** "Mandámelo ahora" desde el tablero. */
export function deliverDashboardNow(
  access: ReportAccess
): Promise<DashboardSendOutcome> {
  return deliverDashboard(
    createAdminClient() as unknown as SupabaseClient,
    access
  );
}

type SettingsRow = {
  organization_id: string;
  config: Record<string, unknown> | null;
};

async function sendForOrganization(
  admin: SupabaseClient,
  organizationId: string,
  result: Record<string, number>
) {
  if ((await getCreditStatus(organizationId)).level === "agotado") {
    result.sin_creditos = (result.sin_creditos ?? 0) + 1;
    return;
  }
  const { data: phones } = await admin
    .from("commercial_ai_seller_phones")
    .select("user_id")
    .eq("organization_id", organizationId);
  for (const { user_id: userId } of (phones ?? []) as { user_id: string }[]) {
    try {
      const access = await reportAccessForUser(admin, organizationId, userId);
      const outcome = access
        ? await deliverDashboard(admin, access)
        : "sin_whatsapp";
      result[outcome] = (result[outcome] ?? 0) + 1;
    } catch (error) {
      console.error("IA Comercial: falló el tablero diario", userId, error);
      result.fallidos = (result.fallidos ?? 0) + 1;
    }
  }
}

/** Cron de cada hora: tablero diario de las empresas que lo tienen activo. */
export async function runDashboardSchedules(
  now = new Date()
): Promise<Record<string, number>> {
  const clock = argentinaClock(now);
  const result: Record<string, number> = { empresas: 0 };
  if (clock.weekday === 0 || clock.weekday === 6) {
    return result;
  }
  const admin = createAdminClient() as unknown as SupabaseClient;
  const { data } = await admin
    .from("commercial_ai_settings")
    .select("organization_id, config");
  for (const row of (data ?? []) as SettingsRow[]) {
    const config = row.config ?? {};
    const schedule = sanitizeDashboardSchedule(config.tablero_whatsapp);
    if (
      !schedule.active ||
      schedule.hour !== clock.hour ||
      config.tablero_whatsapp_enviado === clock.date
    ) {
      continue;
    }
    // Se marca antes de mandar para que no salga dos veces.
    await admin
      .from("commercial_ai_settings")
      .update({ config: { ...config, tablero_whatsapp_enviado: clock.date } })
      .eq("organization_id", row.organization_id);
    result.empresas += 1;
    await sendForOrganization(admin, row.organization_id, result);
  }
  return result;
}
