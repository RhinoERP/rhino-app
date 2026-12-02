import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { formatShort } from "@/components/reports/report-format";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { organizationSettingsSchema } from "@/modules/organizations/types/organization-settings";
import { loadDashboard } from "./dashboard.service";
import {
  dashboardToWhatsApp,
  progressText,
  zonesToWhatsApp,
} from "./dashboard-text";
import { type ReportAccess, ReportError, reportCanEnter } from "./run-report";

export type DashboardSchedule = { active: boolean; hour: number };
export const DEFAULT_DASHBOARD_SCHEDULE: DashboardSchedule = {
  active: false,
  hour: 17,
};
export const DASHBOARD_DELIVERY_MIGRATION_MESSAGE =
  "Falta aplicar la migración 20261202020000_reports_dashboard_whatsapp_delivery.sql para configurar el envío del tablero por WhatsApp.";

export function isMissingDashboardDeliveryTable(error: {
  code?: string;
}): boolean {
  return error.code === "PGRST205" || error.code === "42P01";
}
export type DeliveryOutcome =
  | "texto"
  | "plantilla"
  | "sin_whatsapp"
  | "sin_objetivo"
  | "sin_plantilla";

export function sanitizeDashboardSchedule(input: unknown): DashboardSchedule {
  const raw =
    input && typeof input === "object"
      ? (input as Record<string, unknown>)
      : {};
  const hour = Number(raw.hour);
  return {
    active: raw.active === true,
    hour:
      Number.isInteger(hour) && hour >= 0 && hour <= 23
        ? hour
        : DEFAULT_DASHBOARD_SCHEDULE.hour,
  };
}

export function argentinaClock(now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(now);
  const get = (key: string) => parts.find((p) => p.type === key)?.value ?? "";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")),
    weekday: get("weekday"),
  };
}

const TRAILING_SLASH = /\/$/;
function appLink(slug: string): string | null {
  const base =
    (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_BRANCH_URL
      ? `https://${process.env.VERCEL_BRANCH_URL}`
      : null) ??
    process.env.NEXT_PUBLIC_APP_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null);
  return base
    ? `${base.replace(TRAILING_SLASH, "")}/org/${encodeURIComponent(slug)}/reportes`
    : null;
}

/** Revalida membresía, permisos y preferencia de la organización en cada ejecución del cron. */
export async function reportAccessForUser(
  admin: SupabaseClient,
  organizationId: string,
  userId: string
): Promise<ReportAccess | null> {
  const [memberResult, orgResult, authResult, settingsResult] =
    await Promise.all([
      admin
        .from("organization_members")
        .select("role_id, is_owner, is_active, disabled_at")
        .eq("organization_id", organizationId)
        .eq("user_id", userId)
        .maybeSingle(),
      admin
        .from("organizations")
        .select("slug")
        .eq("id", organizationId)
        .maybeSingle(),
      admin.auth.admin.getUserById(userId),
      admin
        .from("organization_settings")
        .select("settings")
        .eq("organization_id", organizationId)
        .maybeSingle(),
    ]);
  if (
    memberResult.error ||
    orgResult.error ||
    authResult.error ||
    settingsResult.error
  ) {
    throw new Error("No se pudo comprobar el acceso al tablero.");
  }
  const member = memberResult.data;
  if (
    !(member && orgResult.data && authResult.data.user) ||
    member.is_active === false ||
    member.disabled_at ||
    !member.role_id
  ) {
    return null;
  }
  const [rolesResult, rolePermissionsResult] = await Promise.all([
    admin
      .from("roles")
      .select("key")
      .eq("id", member.role_id)
      .eq("organization_id", organizationId)
      .maybeSingle(),
    admin
      .from("role_permissions")
      .select("permissions(key)")
      .eq("role_id", member.role_id),
  ]);
  if (rolesResult.error || !rolesResult.data || rolePermissionsResult.error) {
    throw new Error("No se pudieron comprobar los permisos del vendedor.");
  }
  const rolePermissions = rolePermissionsResult.data;
  const permissions = (
    (rolePermissions ?? []) as unknown as {
      permissions: { key: string } | null;
    }[]
  )
    .map((p) => p.permissions?.key)
    .filter((key): key is string => Boolean(key));
  if (member.is_owner) {
    permissions.push("organization.admin");
  }
  const sellerReportsEnabled =
    organizationSettingsSchema.safeParse(settingsResult.data?.settings ?? {})
      .data?.seller_reports_enabled === true;
  const isSeller = rolesResult.data.key === "vendedor";
  if (!reportCanEnter(permissions, sellerReportsEnabled, isSeller)) {
    return null;
  }
  const user = authResult.data.user;
  return {
    orgSlug: orgResult.data.slug,
    organizationId,
    userId,
    userName: String(user.user_metadata?.full_name ?? user.email ?? "Usuario"),
    isManager: !isSeller && permissions.includes("organization.admin"),
    permissions,
    sellerReportsEnabled,
    isSeller,
  };
}

async function sendMeta(
  phoneNumberId: string,
  phone: string,
  message: Record<string, unknown>
) {
  const token = process.env.WHATSAPP_META_ACCESS_TOKEN;
  if (!token) {
    throw new Error("Falta configurar WHATSAPP_META_ACCESS_TOKEN.");
  }
  const version = process.env.WHATSAPP_META_GRAPH_VERSION ?? "v23.0";
  const response = await fetch(
    `https://graph.facebook.com/${version}/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: phone,
        ...message,
      }),
      signal: AbortSignal.timeout(15_000),
    }
  );
  if (!response.ok) {
    throw new Error(`Meta rechazó el envío del tablero (${response.status}).`);
  }
  const payload = (await response.json()) as {
    messages?: { id?: string }[];
  };
  if (!payload.messages?.[0]?.id) {
    throw new Error("Meta no confirmó el envío del tablero.");
  }
}

export async function deliverDashboard(
  admin: SupabaseClient,
  access: ReportAccess
): Promise<DeliveryOutcome> {
  const [phoneResult, integrationResult] = await Promise.all([
    admin
      .from("report_dashboard_delivery_phones" as never)
      .select("phone")
      .eq("organization_id", access.organizationId)
      .eq("user_id", access.userId)
      .maybeSingle(),
    admin
      .from("whatsapp_integrations")
      .select("id, phone_number_id")
      .eq("organization_id", access.organizationId)
      .eq("status", "ACTIVE")
      .not("phone_number_id", "like", "rhinos-local-simulator:%")
      .limit(1)
      .maybeSingle(),
  ]);
  if (phoneResult.error || integrationResult.error) {
    throw new Error("No se pudo comprobar la configuración de WhatsApp.");
  }
  const phone = (phoneResult.data as { phone?: string } | null)?.phone;
  const integration = integrationResult.data;
  if (!(phone && integration)) {
    return "sin_whatsapp";
  }
  const data = await loadDashboard(access, { withoutSession: true });
  if (!data.hasGoals) {
    return "sin_objetivo";
  }
  const link = appLink(access.orgSlug);
  const text = [
    dashboardToWhatsApp(data, {
      title: access.isManager
        ? "Avance de la empresa"
        : `Tu avance, ${access.userName.split(" ")[0]}`,
      link: data.zones?.length ? null : link,
    }),
    ...(data.zones?.length
      ? [zonesToWhatsApp(data.zones, { today: data.today, link })]
      : []),
  ].join("\n\n");
  const { data: conversation, error } = await admin
    .from("whatsapp_conversations")
    .select("last_customer_message_at")
    .eq("integration_id", integration.id)
    .eq("customer_phone", phone)
    .maybeSingle();
  if (error) {
    throw new Error("No se pudo comprobar la ventana de WhatsApp.");
  }
  const lastInbound = conversation?.last_customer_message_at;
  if (
    lastInbound &&
    Date.now() - new Date(lastInbound).getTime() < 24 * 60 * 60 * 1000
  ) {
    await sendMeta(integration.phone_number_id, phone, {
      type: "text",
      text: { body: text },
    });
    return "texto";
  }
  // Fuera de las 24 h, una plantilla aprobada muestra el avance resumido.
  // Body: {{1}} nombre, {{2}} unidades, {{3}} PDV, {{4}} pesos netos.
  // Botón URL: {{1}} sufijo /org/<slug>/reportes.
  const template = process.env.WHATSAPP_DASHBOARD_TEMPLATE?.trim();
  if (!template) {
    return "sin_plantilla";
  }
  await sendMeta(integration.phone_number_id, phone, {
    type: "template",
    template: {
      name: template,
      language: { code: "es_AR" },
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", text: access.userName.split(" ")[0] },
            { type: "text", text: progressText(data.units) },
            { type: "text", text: progressText(data.outlets) },
            {
              type: "text",
              text: progressText(data.revenue, (n) => formatShort(n, "money")),
            },
          ],
        },
        {
          type: "button",
          sub_type: "url",
          index: "0",
          parameters: [
            {
              type: "text",
              text: `org/${encodeURIComponent(access.orgSlug)}/reportes`,
            },
          ],
        },
      ],
    },
  });
  return "plantilla";
}

export async function readDashboardSchedule(
  admin: SupabaseClient,
  organizationId: string
): Promise<DashboardSchedule> {
  const { data, error } = await admin
    .from("report_dashboard_delivery_settings" as never)
    .select("active, hour")
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) {
    if (isMissingDashboardDeliveryTable(error)) {
      throw new ReportError(DASHBOARD_DELIVERY_MIGRATION_MESSAGE);
    }
    throw new ReportError("No se pudo leer el horario del tablero.");
  }
  return sanitizeDashboardSchedule(data);
}

/** Un solo envío por organización y fecha; el UPDATE condicional evita carreras entre crons. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: controla reclamos y resultados independientes por destinatario
export async function runDashboardSchedules(now = new Date()) {
  const clock = argentinaClock(now);
  const result: Record<string, number> = { empresas: 0, fallidos: 0 };
  if (clock.weekday === "Sat" || clock.weekday === "Sun") {
    return result;
  }
  const admin = createAdminClient() as unknown as SupabaseClient;
  const { data: due, error } = await admin
    .from("report_dashboard_delivery_settings" as never)
    .select("organization_id")
    .eq("active", true)
    .eq("hour", clock.hour)
    .or(`last_sent_date.is.null,last_sent_date.lt.${clock.date}`);
  if (error) {
    throw new Error("No se pudieron leer los envíos programados.");
  }
  for (const row of (due ?? []) as { organization_id: string }[]) {
    const { data: claimed, error: claimError } = await admin
      .from("report_dashboard_delivery_settings" as never)
      .update({ last_sent_date: clock.date } as never)
      .eq("organization_id", row.organization_id)
      .eq("active", true)
      .eq("hour", clock.hour)
      .or(`last_sent_date.is.null,last_sent_date.lt.${clock.date}`)
      .select("organization_id");
    if (claimError) {
      result.fallidos += 1;
      continue;
    }
    if (!claimed?.length) {
      continue;
    }
    result.empresas += 1;
    const { data: phones, error: phonesError } = await admin
      .from("report_dashboard_delivery_phones" as never)
      .select("user_id")
      .eq("organization_id", row.organization_id);
    if (phonesError) {
      result.fallidos += 1;
      continue;
    }
    for (const { user_id } of (phones ?? []) as { user_id: string }[]) {
      try {
        const access = await reportAccessForUser(
          admin,
          row.organization_id,
          user_id
        );
        const outcome = access
          ? await deliverDashboard(admin, access)
          : "sin_acceso";
        result[outcome] = (result[outcome] ?? 0) + 1;
      } catch (sendError) {
        console.error(
          "Falló el envío del tablero",
          row.organization_id,
          user_id,
          sendError instanceof Error ? sendError.message : "error"
        );
        result.fallidos += 1;
      }
    }
  }
  return result;
}
