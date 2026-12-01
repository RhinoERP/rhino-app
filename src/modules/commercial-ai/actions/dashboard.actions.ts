"use server";

import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { KPI_GOAL_KINDS } from "../reports/dashboard";
import {
  type DashboardData,
  loadDashboard,
} from "../reports/dashboard.service";
import {
  type DashboardSchedule,
  type DashboardSendOutcome,
  deliverDashboardNow,
  sanitizeDashboardSchedule,
} from "../reports/dashboard-delivery.service";
import { ReportError, resolveReportAccess } from "../reports/run-report";
import { todayInArgentina } from "../service/commercial-ai.service";

type Fail = { success: false; error: string };

function fail(error: unknown, fallback: string): Fail {
  if (error instanceof ReportError) {
    return { success: false, error: error.message };
  }
  if (error instanceof Error && error.message.includes("acceso")) {
    return { success: false, error: error.message };
  }
  console.error("Tablero comercial:", error);
  return { success: false, error: fallback };
}

async function managerAccess(orgSlug: string) {
  const access = await resolveReportAccess(orgSlug);
  if (!access.isManager) {
    throw new ReportError("Solo un gerente puede cambiar esto.");
  }
  return access;
}

async function readSchedule(orgId: string): Promise<{
  schedule: DashboardSchedule;
  config: Record<string, unknown>;
}> {
  const { data } = await createAdminClient()
    .from("commercial_ai_settings")
    .select("config")
    .eq("organization_id", orgId)
    .maybeSingle();
  const config = (data?.config as Record<string, unknown> | null) ?? {};
  return {
    schedule: sanitizeDashboardSchedule(config.tablero_whatsapp),
    config,
  };
}

const filtersSchema = z.object({
  sellerId: z.uuid().nullable().optional(),
  supplier: z.string().max(200).nullable().optional(),
});

/** El tablero con los permisos y la cartera del usuario. */
export async function getDashboardAction(
  orgSlug: string,
  input: z.infer<typeof filtersSchema>
): Promise<
  { success: true; data: DashboardData; schedule: DashboardSchedule } | Fail
> {
  try {
    const filters = filtersSchema.parse(input);
    const access = await resolveReportAccess(orgSlug);
    const [data, { schedule }] = await Promise.all([
      loadDashboard(access, filters),
      readSchedule(access.organizationId),
    ]);
    return { success: true, data, schedule };
  } catch (error) {
    return fail(error, "No pude armar el tablero.");
  }
}

const goalSchema = z.object({
  sellerId: z.uuid().nullable(),
  kind: z.enum(KPI_GOAL_KINDS),
  supplier: z.string().trim().max(200).default(""),
  ref: z.string().trim().max(200).default(""),
  target: z.number().min(0).max(1e12),
});

const saveGoalsSchema = z.object({
  goals: z.array(goalSchema).max(2000),
});

/** Reemplaza los objetivos del tablero del mes en curso. */
export async function saveKpiGoalsAction(
  orgSlug: string,
  input: z.infer<typeof saveGoalsSchema>
): Promise<{ success: true } | Fail> {
  try {
    const { goals } = saveGoalsSchema.parse(input);
    const access = await managerAccess(orgSlug);
    const admin = createAdminClient();
    const periodMonth = `${todayInArgentina().slice(0, 7)}-01`;
    const { error: deleteError } = await admin
      .from("commercial_ai_kpi_goals" as never)
      .delete()
      .eq("organization_id", access.organizationId)
      .eq("period_month", periodMonth);
    if (deleteError) {
      throw new Error(deleteError.message);
    }
    const rows = goals
      .filter((g) => g.target > 0)
      .map((g) => ({
        organization_id: access.organizationId,
        period_month: periodMonth,
        seller_id: g.sellerId,
        kind: g.kind,
        supplier: g.supplier,
        ref: g.ref,
        target: g.target,
        updated_by: access.userId,
      }));
    if (rows.length) {
      const { error } = await admin
        .from("commercial_ai_kpi_goals" as never)
        .upsert(rows as never, {
          onConflict:
            "organization_id,period_month,seller_id,kind,supplier,ref",
        });
      if (error) {
        throw new Error(error.message);
      }
    }
    return { success: true };
  } catch (error) {
    return fail(error, "No pude guardar los objetivos.");
  }
}

/** Marca o desmarca un cliente como volumétrico (subdistribuidor). */
export async function setVolumetricAction(
  orgSlug: string,
  customerId: string,
  volumetric: boolean
): Promise<{ success: true } | Fail> {
  if (!z.uuid().safeParse(customerId).success) {
    return { success: false, error: "Cliente inválido" };
  }
  try {
    const access = await managerAccess(orgSlug);
    const admin = createAdminClient();
    const { data: customer } = await admin
      .from("customers")
      .select("id")
      .eq("id", customerId)
      .eq("organization_id", access.organizationId)
      .maybeSingle();
    if (!customer) {
      return { success: false, error: "No encontré ese cliente." };
    }
    const { error } = await admin
      .from("commercial_ai_customer_flags" as never)
      .upsert(
        {
          organization_id: access.organizationId,
          customer_id: customerId,
          volumetric,
          updated_by: access.userId,
          updated_at: new Date().toISOString(),
        } as never,
        { onConflict: "organization_id,customer_id" }
      );
    if (error) {
      throw new Error(error.message);
    }
    return { success: true };
  } catch (error) {
    return fail(error, "No pude guardar el cambio.");
  }
}

/** ¿Este cliente es volumétrico? */
export async function getVolumetricAction(
  orgSlug: string,
  customerId: string
): Promise<boolean> {
  if (!z.uuid().safeParse(customerId).success) {
    return false;
  }
  const access = await resolveReportAccess(orgSlug);
  const { data } = await createAdminClient()
    .from("commercial_ai_customer_flags" as never)
    .select("volumetric")
    .eq("organization_id", access.organizationId)
    .eq("customer_id", customerId)
    .maybeSingle();
  return Boolean((data as { volumetric?: boolean } | null)?.volumetric);
}

/** Envío diario del tablero por WhatsApp (para toda la empresa). */
export async function saveDashboardScheduleAction(
  orgSlug: string,
  input: unknown
): Promise<{ success: true; schedule: DashboardSchedule } | Fail> {
  try {
    const access = await managerAccess(orgSlug);
    const schedule = sanitizeDashboardSchedule(input);
    const { config } = await readSchedule(access.organizationId);
    const { error } = await createAdminClient()
      .from("commercial_ai_settings")
      .upsert(
        {
          organization_id: access.organizationId,
          config: { ...config, tablero_whatsapp: schedule },
          updated_by: access.userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "organization_id" }
      );
    if (error) {
      throw new Error(error.message);
    }
    return { success: true, schedule };
  } catch (error) {
    return fail(error, "No pude guardar el envío.");
  }
}

const NOW_MESSAGES: Record<DashboardSendOutcome, string> = {
  texto: "Listo, te llegó por WhatsApp.",
  plantilla:
    "Te mandamos un aviso por WhatsApp: tocá “Ver reporte” y te llega completo.",
  sin_whatsapp:
    "Falta cargar tu celular en IA Comercial → Configuración → Celulares.",
  sin_creditos: "No quedan créditos de IA Comercial para mandar mensajes.",
  sin_plantilla:
    "Hace más de 24 h que no le escribís a RHINO por WhatsApp: mandale un “hola” y probá de nuevo.",
  sin_objetivo:
    "Todavía no hay objetivos cargados para este mes: el tablero sale cuando estén.",
};

export async function sendDashboardNowAction(
  orgSlug: string
): Promise<{ success: true; message: string; sent: boolean } | Fail> {
  try {
    const access = await resolveReportAccess(orgSlug);
    const outcome = await deliverDashboardNow(access);
    return {
      success: true,
      message: NOW_MESSAGES[outcome],
      sent: outcome === "texto" || outcome === "plantilla",
    };
  } catch (error) {
    return fail(error, "No pude mandar el tablero.");
  }
}
