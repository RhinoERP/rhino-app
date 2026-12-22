"use server";

import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { organizationSettingsSchema } from "@/modules/organizations/types/organization-settings";
import { KPI_GOAL_KINDS } from "./dashboard";
import { type DashboardData, loadDashboard } from "./dashboard.service";
import {
  DASHBOARD_DELIVERY_MIGRATION_MESSAGE,
  type DashboardSchedule,
  deliverDashboard,
  isMissingDashboardDeliveryTable,
  readDashboardSchedule,
} from "./dashboard-delivery.service";
import type { DashboardWidgetKey } from "./dashboard-layout";
import { ReportError, resolveReportAccess } from "./run-report";

type Failure = { success: false; error: string };
const PHONE_FORMAT = /^[1-9][0-9]{7,14}$/;

function failure(error: unknown): Failure {
  if (error instanceof ReportError) {
    return { success: false, error: error.message };
  }
  if (error instanceof z.ZodError) {
    return {
      success: false,
      error: error.issues[0]?.message ?? "Datos inválidos.",
    };
  }
  console.error("Tablero comercial:", error);
  return { success: false, error: "No se pudo completar la operación." };
}

const filtersSchema = z.object({
  sellerId: z.uuid().nullable().optional(),
  supplier: z.string().max(200).nullable().optional(),
});

export async function getDashboardAction(
  orgSlug: string,
  input: z.infer<typeof filtersSchema>
): Promise<
  | {
      success: true;
      data: DashboardData;
      hiddenWidgets: DashboardWidgetKey[];
      sellerView: boolean;
    }
  | Failure
> {
  try {
    const filters = filtersSchema.parse(input);
    const access = await resolveReportAccess(orgSlug);
    const admin = createAdminClient();
    const [membership, settings] = await Promise.all([
      admin
        .from("organization_members")
        .select("role_id")
        .eq("organization_id", access.organizationId)
        .eq("user_id", access.userId)
        .eq("is_active", true)
        .is("disabled_at", null)
        .maybeSingle(),
      admin
        .from("organization_settings")
        .select("settings")
        .eq("organization_id", access.organizationId)
        .maybeSingle(),
    ]);
    if (membership.error || !membership.data || settings.error) {
      throw new ReportError("No se pudo comprobar la vista del tablero.");
    }
    if (!membership.data.role_id) {
      throw new ReportError("No se pudo comprobar el rol del usuario.");
    }
    const { data: role, error: roleError } = await admin
      .from("roles")
      .select("key")
      .eq("id", membership.data.role_id)
      .eq("organization_id", access.organizationId)
      .maybeSingle();
    if (roleError || !role) {
      throw new ReportError("No se pudo comprobar el rol del usuario.");
    }
    const sellerView = role.key === "vendedor";
    // El rol vendedor siempre usa su cartera, aunque tenga un permiso elevado.
    const dashboard = await loadDashboard(
      sellerView ? { ...access, isManager: false } : access,
      sellerView ? { ...filters, sellerId: null, supplier: null } : filters
    );
    const parsedSettings = organizationSettingsSchema.safeParse(
      settings.data?.settings ?? {}
    );
    if (!parsedSettings.success) {
      throw new ReportError("No se pudo leer el diseño del tablero.");
    }
    const data: DashboardData = sellerView
      ? {
          ...dashboard,
          categories: [],
          suppliers: [],
          breakdown: { categoria: [], producto: [], proveedor: [] },
          buyers: {
            months: [],
            counts: {
              dejo_de_comprar: 0,
              no_compro_mes: 0,
              en_baja: 0,
              nuevo: 0,
              en_alza: 0,
            },
            volumetric: 0,
            customers: [],
            topUp: [],
            topDown: [],
          },
          options: { suppliers: [], categories: [], brandsBySupplier: {} },
          goals: dashboard.goals.filter(
            (goal) =>
              goal.kind === "unidades" ||
              goal.kind === "puntos_venta" ||
              goal.kind === "kilos" ||
              goal.kind === "cajas"
          ),
          zones: null,
        }
      : dashboard;
    return {
      success: true,
      data,
      hiddenWidgets: parsedSettings.data.report_dashboard_hidden_widgets,
      sellerView,
    };
  } catch (error) {
    return failure(error);
  }
}

const goalSchema = z
  .object({
    sellerId: z.uuid().nullable(),
    kind: z.enum(KPI_GOAL_KINDS),
    supplier: z.string().trim().max(200).default(""),
    ref: z.string().trim().max(200).default(""),
    target: z.number().finite().min(0).max(1e12),
  })
  .refine(
    (goal) => goal.kind !== "cajas" || Number.isSafeInteger(goal.target),
    { message: "El objetivo de cajas debe ser un número entero." }
  );

type GoalIdentity = {
  seller_id: string | null;
  kind: string;
  supplier: string;
  ref: string;
};

function goalKey(row: GoalIdentity): string {
  return JSON.stringify([row.seller_id, row.kind, row.supplier, row.ref]);
}

async function persistKpiGoals(
  admin: ReturnType<typeof createAdminClient>,
  {
    organizationId,
    userId,
    periodMonth,
    goals,
  }: {
    organizationId: string;
    userId: string;
    periodMonth: string;
    goals: z.infer<typeof goalSchema>[];
  }
): Promise<void> {
  const rows = goals
    .filter((goal) => goal.target > 0)
    .map((goal) => ({
      organization_id: organizationId,
      period_month: periodMonth,
      seller_id: goal.sellerId,
      kind: goal.kind,
      supplier: goal.supplier,
      ref: goal.ref,
      target: goal.target,
      updated_by: userId,
    }));
  const { data: existing, error: readError } = await admin
    .from("report_dashboard_kpi_goals" as never)
    .select("id, seller_id, kind, supplier, ref")
    .eq("organization_id", organizationId)
    .eq("period_month", periodMonth);
  if (readError) {
    throw new ReportError(readError.message);
  }
  if (rows.length) {
    const { error } = await admin
      .from("report_dashboard_kpi_goals" as never)
      .upsert(rows as never, {
        onConflict: "organization_id,period_month,seller_id,kind,supplier,ref",
      });
    if (error) {
      if (
        error.code === "23514" &&
        rows.some((row) => row.kind === "kilos" || row.kind === "cajas")
      ) {
        throw new ReportError(
          "Para guardar objetivos de Kilos y Cajas/bultos hay que aplicar la migración 20261202030000_reports_dashboard_weight_boxes_goals.sql."
        );
      }
      throw new ReportError(error.message);
    }
  }
  const wanted = new Set(
    rows.map((row) =>
      goalKey({
        seller_id: row.seller_id,
        kind: row.kind,
        supplier: row.supplier,
        ref: row.ref,
      })
    )
  );
  const staleIds = (
    (existing ?? []) as unknown as (GoalIdentity & { id: string })[]
  )
    .filter((row) => !wanted.has(goalKey(row)))
    .map((row) => row.id);
  if (staleIds.length) {
    const { error: deleteError } = await admin
      .from("report_dashboard_kpi_goals" as never)
      .delete()
      .eq("organization_id", organizationId)
      .eq("period_month", periodMonth)
      .in("id", staleIds);
    if (deleteError) {
      throw new ReportError(deleteError.message);
    }
  }
}

export async function saveKpiGoalsAction(
  orgSlug: string,
  input: { goals: z.input<typeof goalSchema>[] }
): Promise<{ success: true } | Failure> {
  try {
    const { goals } = z
      .object({ goals: z.array(goalSchema).max(2000) })
      .parse(input);
    const access = await resolveReportAccess(orgSlug);
    if (!access.isManager) {
      throw new ReportError("Solo un administrador puede cambiar objetivos.");
    }
    const admin = createAdminClient();
    const periodMonth = `${new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Argentina/Buenos_Aires",
    })
      .format(new Date())
      .slice(0, 7)}-01`;
    const sellerIds = [
      ...new Set(
        goals.flatMap((goal) => (goal.sellerId ? [goal.sellerId] : []))
      ),
    ];
    if (sellerIds.length) {
      const { data: members, error: memberError } = await admin
        .from("organization_members")
        .select("user_id")
        .eq("organization_id", access.organizationId)
        .eq("is_active", true)
        .is("disabled_at", null)
        .in("user_id", sellerIds);
      if (memberError || members?.length !== sellerIds.length) {
        throw new ReportError(
          "Hay vendedores que no pertenecen a la organización."
        );
      }
    }
    await persistKpiGoals(admin, {
      organizationId: access.organizationId,
      userId: access.userId,
      periodMonth,
      goals,
    });
    return { success: true };
  } catch (error) {
    return failure(error);
  }
}

export async function setVolumetricAction(
  orgSlug: string,
  customerId: string,
  volumetric: boolean
): Promise<{ success: true } | Failure> {
  try {
    if (
      !z.uuid().safeParse(customerId).success ||
      typeof volumetric !== "boolean"
    ) {
      throw new ReportError("Cliente o valor inválido.");
    }
    const access = await resolveReportAccess(orgSlug);
    if (!access.isManager) {
      throw new ReportError(
        "Solo un administrador puede marcar clientes volumétricos."
      );
    }
    const admin = createAdminClient();
    const { data: customer, error: customerError } = await admin
      .from("customers")
      .select("id")
      .eq("id", customerId)
      .eq("organization_id", access.organizationId)
      .maybeSingle();
    if (customerError || !customer) {
      throw new ReportError("No encontré ese cliente.");
    }
    const { error } = await admin
      .from("report_dashboard_customer_flags" as never)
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
      throw new ReportError(error.message);
    }
    return { success: true };
  } catch (error) {
    return failure(error);
  }
}

/** Opciones de exclusión para la pestaña de configuración; nunca se exponen a vendedores. */
async function configurationCustomers(
  admin: ReturnType<typeof createAdminClient>,
  organizationId: string
) {
  const customers: {
    id: string;
    business_name: string | null;
    fantasy_name: string | null;
    assigned_seller_id: string | null;
  }[] = [];
  for (let offset = 0; offset < 10_000; offset += 1000) {
    const { data, error } = await admin
      .from("customers")
      .select("id, business_name, fantasy_name, assigned_seller_id")
      .eq("organization_id", organizationId)
      .order("id")
      .range(offset, offset + 999);
    if (error) {
      throw new ReportError("No se pudo leer la lista de clientes.");
    }
    customers.push(...(data ?? []));
    if ((data ?? []).length < 1000) {
      return customers;
    }
  }
  throw new ReportError(
    "Hay más de 10.000 clientes. Contactá soporte para configurar exclusiones."
  );
}

export async function getReportConfigurationAction(orgSlug: string) {
  try {
    const access = await resolveReportAccess(orgSlug);
    if (!access.isManager) {
      throw new ReportError("Solo un administrador puede configurar reportes.");
    }
    const admin = createAdminClient();
    const [settings, customers] = await Promise.all([
      admin
        .from("organization_settings")
        .select("settings")
        .eq("organization_id", access.organizationId)
        .maybeSingle(),
      configurationCustomers(admin, access.organizationId),
    ]);
    if (settings.error) {
      throw new ReportError("No se pudo leer la configuración de reportes.");
    }
    const parsed = organizationSettingsSchema.parse(
      settings.data?.settings ?? {}
    );
    const sellerIds = [
      ...new Set(
        customers.flatMap((c) =>
          c.assigned_seller_id ? [c.assigned_seller_id] : []
        )
      ),
    ];
    const sellers = await Promise.all(
      sellerIds.map(async (id) => {
        const { data } = await admin.auth.admin.getUserById(id);
        return {
          id,
          name: String(
            data.user?.user_metadata?.full_name ||
              data.user?.email ||
              "Vendedor"
          ),
        };
      })
    );
    return {
      success: true as const,
      sellers: sellers.sort((a, b) => a.name.localeCompare(b.name, "es")),
      customers: customers.map((c) => ({
        id: c.id,
        name: c.fantasy_name || c.business_name || "Sin nombre",
        sellerId: c.assigned_seller_id,
      })),
      salesByDispatch: parsed.report_sales_by_dispatch,
      exclusions: {
        report_excluded_seller_ids: parsed.report_excluded_seller_ids,
        report_excluded_customer_ids: parsed.report_excluded_customer_ids,
      },
    };
  } catch (error) {
    return failure(error);
  }
}

export async function getDashboardDeliverySettingsAction(orgSlug: string) {
  try {
    const access = await resolveReportAccess(orgSlug);
    const admin = createAdminClient();
    const [schedule, phoneResult, membersResult] = await Promise.all([
      readDashboardSchedule(admin, access.organizationId),
      admin
        .from("report_dashboard_delivery_phones" as never)
        .select("user_id, phone")
        .eq("organization_id", access.organizationId),
      access.isManager
        ? admin
            .from("organization_members")
            .select("user_id")
            .eq("organization_id", access.organizationId)
            .eq("is_active", true)
            .is("disabled_at", null)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (
      phoneResult.error &&
      isMissingDashboardDeliveryTable(phoneResult.error)
    ) {
      throw new ReportError(DASHBOARD_DELIVERY_MIGRATION_MESSAGE);
    }
    if (phoneResult.error || membersResult.error) {
      throw new ReportError("No se pudo leer la configuración de WhatsApp.");
    }
    const phones = (phoneResult.data ?? []) as unknown as {
      user_id: string;
      phone: string;
    }[];
    const visible = access.isManager
      ? (membersResult.data ?? []).map(({ user_id }) => user_id)
      : [access.userId];
    return {
      success: true as const,
      schedule,
      phones: Object.fromEntries(
        phones
          .filter((row) => visible.includes(row.user_id))
          .map((row) => [row.user_id, row.phone])
      ) as Record<string, string>,
      userId: access.userId,
    };
  } catch (error) {
    return failure(error);
  }
}

const scheduleSchema = z.object({
  active: z.boolean(),
  hour: z.number().int().min(0).max(23),
});

export async function saveDashboardScheduleAction(
  orgSlug: string,
  input: DashboardSchedule
): Promise<{ success: true; schedule: DashboardSchedule } | Failure> {
  try {
    const schedule = scheduleSchema.parse(input);
    const access = await resolveReportAccess(orgSlug);
    if (!access.isManager) {
      throw new ReportError("Solo un administrador puede programar envíos.");
    }
    if (
      schedule.active &&
      !(
        process.env.WHATSAPP_DASHBOARD_TEMPLATE &&
        process.env.WHATSAPP_META_ACCESS_TOKEN
      )
    ) {
      throw new ReportError(
        "Para activar el envío diario hay que configurar el token de Meta y una plantilla de tablero aprobada."
      );
    }
    const { error } = await createAdminClient()
      .from("report_dashboard_delivery_settings" as never)
      .upsert(
        {
          organization_id: access.organizationId,
          ...schedule,
          updated_at: new Date().toISOString(),
        } as never,
        { onConflict: "organization_id" }
      );
    if (error) {
      throw new ReportError(error.message);
    }
    return { success: true, schedule };
  } catch (error) {
    return failure(error);
  }
}

/** El administrador carga únicamente teléfonos de miembros activos de su organización. */
export async function saveDashboardPhoneAction(
  orgSlug: string,
  userId: string,
  phone: string
): Promise<{ success: true } | Failure> {
  try {
    z.uuid().parse(userId);
    const normalized = phone.replace(/[\s()+-]/g, "");
    if (normalized && !PHONE_FORMAT.test(normalized)) {
      throw new ReportError(
        "Ingresá el teléfono con código de país, sin 0 ni +."
      );
    }
    const access = await resolveReportAccess(orgSlug);
    if (!access.isManager) {
      throw new ReportError(
        "Solo un administrador puede configurar celulares."
      );
    }
    const admin = createAdminClient();
    const { data: member, error: memberError } = await admin
      .from("organization_members")
      .select("user_id")
      .eq("organization_id", access.organizationId)
      .eq("user_id", userId)
      .eq("is_active", true)
      .is("disabled_at", null)
      .maybeSingle();
    if (memberError || !member) {
      throw new ReportError(
        "El usuario no es un miembro activo de la organización."
      );
    }
    const query = admin.from("report_dashboard_delivery_phones" as never);
    const { error } = normalized
      ? await query.upsert(
          {
            organization_id: access.organizationId,
            user_id: userId,
            phone: normalized,
          } as never,
          { onConflict: "organization_id,user_id" }
        )
      : await query
          .delete()
          .eq("organization_id", access.organizationId)
          .eq("user_id", userId);
    if (error) {
      throw new ReportError(error.message);
    }
    return { success: true };
  } catch (error) {
    return failure(error);
  }
}

const NOW_MESSAGES: Record<
  Awaited<ReturnType<typeof deliverDashboard>>,
  string
> = {
  texto: "Listo, enviamos tu tablero completo por WhatsApp.",
  plantilla:
    "Te enviamos el avance resumido por WhatsApp con un botón al tablero completo.",
  sin_whatsapp:
    "Falta cargar tu celular o activar una integración real de WhatsApp.",
  sin_objetivo: "El tablero se envía cuando hay objetivos cargados este mes.",
  sin_plantilla:
    "Fuera de las 24 horas de conversación se necesita una plantilla aprobada de Meta.",
};

export async function sendDashboardNowAction(orgSlug: string) {
  try {
    const access = await resolveReportAccess(orgSlug);
    const outcome = await deliverDashboard(createAdminClient(), access);
    return {
      success: true as const,
      message: NOW_MESSAGES[outcome],
      sent: outcome === "texto" || outcome === "plantilla",
    };
  } catch (error) {
    return failure(error);
  }
}
