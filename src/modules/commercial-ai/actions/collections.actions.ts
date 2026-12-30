"use server";

import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin-client";
import {
  type CollectionsData,
  loadCollections,
} from "../reports/collections.service";
import { normalizeCompetitor } from "../reports/competitors";
import {
  type CompetitorData,
  insertCompetitorPrice,
  loadCompetitorPrices,
  searchPriceProducts,
} from "../reports/competitors.service";
import {
  type DevelopmentData,
  loadDevelopment,
} from "../reports/development.service";
import { ReportError, resolveReportAccess } from "../reports/run-report";

type Fail = { success: false; error: string };

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function fail(error: unknown, fallback: string): Fail {
  if (error instanceof ReportError) {
    return { success: false, error: error.message };
  }
  if (error instanceof z.ZodError) {
    return { success: false, error: "Revisá los datos cargados." };
  }
  if (error instanceof Error && error.message.includes("acceso")) {
    return { success: false, error: error.message };
  }
  console.error("Tablero de cobranzas:", error);
  return { success: false, error: fallback };
}

export async function getCollectionsAction(
  orgSlug: string,
  input: { sellerId?: string | null }
): Promise<{ success: true; data: CollectionsData } | Fail> {
  try {
    const { sellerId } = z
      .object({ sellerId: z.uuid().nullable().optional() })
      .parse(input);
    const access = await resolveReportAccess(orgSlug);
    return { success: true, data: await loadCollections(access, { sellerId }) };
  } catch (error) {
    return fail(error, "No pude armar el tablero de cobranzas.");
  }
}

const promiseSchema = z.object({
  customerId: z.uuid(),
  amount: z.number().positive().max(1e12),
  date: z.string().regex(ISO_DAY),
  note: z.string().trim().max(240).nullable(),
});

/** Registra lo que el cliente prometió pagar. */
export async function addPaymentPromiseAction(
  orgSlug: string,
  input: z.input<typeof promiseSchema>
): Promise<{ success: true } | Fail> {
  try {
    const v = promiseSchema.parse(input);
    const access = await resolveReportAccess(orgSlug);
    const db = createAdminClient();
    const { data: customer } = await db
      .from("customers")
      .select("id, assigned_seller_id")
      .eq("organization_id", access.organizationId)
      .eq("id", v.customerId)
      .maybeSingle();
    if (!customer) {
      throw new ReportError("No encontré el cliente.");
    }
    if (!access.isManager && customer.assigned_seller_id !== access.userId) {
      throw new ReportError("Ese cliente no es de tu cartera.");
    }
    const { error } = await db.from("collection_promises" as never).insert({
      organization_id: access.organizationId,
      customer_id: v.customerId,
      amount: v.amount,
      promised_date: v.date,
      note: v.note || null,
      created_by: access.userId,
    } as never);
    if (error) {
      throw new ReportError(`No se guardó: ${error.message}`);
    }
    return { success: true };
  } catch (error) {
    return fail(error, "No pude guardar el compromiso.");
  }
}

export async function cancelPaymentPromiseAction(
  orgSlug: string,
  id: string
): Promise<{ success: true } | Fail> {
  try {
    const promiseId = z.uuid().parse(id);
    const access = await resolveReportAccess(orgSlug);
    const db = createAdminClient();
    let query = db
      .from("collection_promises" as never)
      .update({ cancelled_at: new Date().toISOString() } as never)
      .eq("organization_id", access.organizationId)
      .eq("id", promiseId);
    if (!access.isManager) {
      query = query.eq("created_by", access.userId);
    }
    const { error } = await query;
    if (error) {
      throw new ReportError(error.message);
    }
    return { success: true };
  } catch (error) {
    return fail(error, "No pude borrar el compromiso.");
  }
}

const settingsSchema = z.object({
  overdueMax: z.number().min(0).max(1e13).nullable(),
  overduePctMax: z.number().min(0).max(100).nullable(),
  dsoMax: z.number().min(0).max(3650).nullable(),
  stages: z
    .array(
      z.object({
        days: z.number().int().min(1).max(3650),
        label: z.string().trim().min(1).max(40),
        action: z.string().trim().max(120),
      })
    )
    .min(1)
    .max(8),
});

export async function saveCollectionSettingsAction(
  orgSlug: string,
  input: z.input<typeof settingsSchema>
): Promise<{ success: true } | Fail> {
  try {
    const v = settingsSchema.parse(input);
    const access = await resolveReportAccess(orgSlug);
    if (!access.isManager) {
      throw new ReportError("Solo un gerente puede cambiar esto.");
    }
    const { error } = await createAdminClient()
      .from("collection_settings" as never)
      .upsert({
        organization_id: access.organizationId,
        overdue_max: v.overdueMax,
        overdue_pct_max: v.overduePctMax,
        dso_max: v.dsoMax,
        stages: [...v.stages].sort((a, b) => a.days - b.days),
        updated_at: new Date().toISOString(),
        updated_by: access.userId,
      } as never);
    if (error) {
      throw new ReportError(error.message);
    }
    return { success: true };
  } catch (error) {
    return fail(error, "No pude guardar la configuración.");
  }
}

export async function getDevelopmentAction(
  orgSlug: string,
  input: { sellerId?: string | null }
): Promise<{ success: true; data: DevelopmentData } | Fail> {
  try {
    const { sellerId } = z
      .object({ sellerId: z.uuid().nullable().optional() })
      .parse(input);
    const access = await resolveReportAccess(orgSlug);
    return { success: true, data: await loadDevelopment(access, { sellerId }) };
  } catch (error) {
    return fail(error, "No pude armar el desarrollo comercial.");
  }
}

// ─── Precios de la competencia ─────────────────────────────────────────────

export async function getCompetitorPricesAction(
  orgSlug: string
): Promise<{ success: true; data: CompetitorData } | Fail> {
  try {
    const access = await resolveReportAccess(orgSlug);
    return { success: true, data: await loadCompetitorPrices(access) };
  } catch (error) {
    return fail(error, "No pude leer los precios de la competencia.");
  }
}

export async function searchPriceProductsAction(
  orgSlug: string,
  text: string
): Promise<
  | {
      success: true;
      products: Awaited<ReturnType<typeof searchPriceProducts>>;
    }
  | Fail
> {
  try {
    const q = z.string().trim().min(2).max(80).parse(text);
    const access = await resolveReportAccess(orgSlug);
    return {
      success: true,
      products: await searchPriceProducts(access.organizationId, q),
    };
  } catch (error) {
    return fail(error, "No pude buscar productos.");
  }
}

const priceSchema = z.object({
  productId: z.uuid(),
  competitor: z.string().trim().min(2).max(80),
  price: z.number().positive().max(1e10),
  date: z.string().regex(ISO_DAY),
  place: z.string().trim().max(120).nullable(),
  note: z.string().trim().max(240).nullable(),
});

export async function addCompetitorPriceAction(
  orgSlug: string,
  input: z.input<typeof priceSchema>
): Promise<{ success: true } | Fail> {
  try {
    const v = priceSchema.parse(input);
    const access = await resolveReportAccess(orgSlug);
    await insertCompetitorPrice({
      organizationId: access.organizationId,
      userId: access.userId,
      productId: v.productId,
      competitor: normalizeCompetitor(v.competitor),
      price: v.price,
      date: v.date,
      place: v.place || null,
      note: v.note || null,
      source: "web",
    });
    return { success: true };
  } catch (error) {
    if (error instanceof Error && error.message.includes("producto")) {
      return { success: false, error: error.message };
    }
    return fail(error, "No pude guardar el precio.");
  }
}

export async function deleteCompetitorPriceAction(
  orgSlug: string,
  id: string
): Promise<{ success: true } | Fail> {
  try {
    const priceId = z.uuid().parse(id);
    const access = await resolveReportAccess(orgSlug);
    let query = createAdminClient()
      .from("competitor_prices" as never)
      .delete()
      .eq("organization_id", access.organizationId)
      .eq("id", priceId);
    if (!access.isManager) {
      query = query.eq("created_by", access.userId);
    }
    const { error } = await query;
    if (error) {
      throw new ReportError(error.message);
    }
    return { success: true };
  } catch (error) {
    return fail(error, "No pude borrar el precio.");
  }
}
