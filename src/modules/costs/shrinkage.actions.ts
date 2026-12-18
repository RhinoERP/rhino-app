"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CostsError, resolveCostsAccess, serviceDb } from "./costs.service";
import type { ShrinkageMotive, ShrinkageSettings } from "./shrinkage";
import {
  decideShrinkage,
  type ExpiredLot,
  expiredLots,
  loadMotives,
  loadShrinkageSettings,
  type PendingShrinkage,
  pendingShrinkage,
  productLots,
  type RegisterResult,
  registerShrinkage,
  type ShrinkageLot,
  type ShrinkageProduct,
} from "./shrinkage.service";

/* Merma: registrar (con aprobación), lotes vencidos, motivos y configuración. */

type Fail = { success: false; error: string };

const arDay = (d: string | null) =>
  d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "?";

function fail(error: unknown, fallback: string): Fail {
  if (error instanceof CostsError) {
    return { success: false, error: error.message };
  }
  if (error instanceof z.ZodError) {
    return { success: false, error: "Revisá los datos cargados." };
  }
  if (error instanceof Error && error.message) {
    return { success: false, error: error.message };
  }
  console.error("[merma]", error);
  return { success: false, error: fallback };
}

async function requireRegister(orgSlug: string) {
  const access = await resolveCostsAccess(orgSlug);
  if (!access.canManage) {
    throw new CostsError(
      "Solo un administrador o quien gestiona inventario puede cargar mermas."
    );
  }
  return access;
}

function refresh(orgSlug: string, productId?: string) {
  revalidatePath(`/org/${orgSlug}/stock`);
  if (productId) {
    revalidatePath(`/org/${orgSlug}/stock/${productId}`);
  }
}

export type ShrinkageSetup = {
  motives: ShrinkageMotive[];
  settings: ShrinkageSettings;
  canRegister: boolean;
  canApprove: boolean;
  pending: PendingShrinkage[];
  expiredCount: number;
  expiredValue: number;
};

export async function getShrinkageSetupAction(
  orgSlug: string
): Promise<{ success: true; setup: ShrinkageSetup } | Fail> {
  try {
    const access = await resolveCostsAccess(orgSlug);
    const db = serviceDb();
    const [motives, settings, pending, expired] = await Promise.all([
      loadMotives(db, access.organizationId),
      loadShrinkageSettings(db, access.organizationId),
      pendingShrinkage(db, access),
      expiredLots(db, access.organizationId),
    ]);
    return {
      success: true,
      setup: {
        motives,
        settings,
        canRegister: access.canManage,
        canApprove: access.canApprove,
        pending,
        expiredCount: expired.length,
        expiredValue: expired.reduce((s, l) => s + l.value, 0),
      },
    };
  } catch (error) {
    return fail(error, "No se pudo leer la merma.");
  }
}

export async function getShrinkageLotsAction(
  orgSlug: string,
  productId: string
): Promise<
  | {
      success: true;
      product: ShrinkageProduct;
      lots: ShrinkageLot[];
      motives: ShrinkageMotive[];
      settings: ShrinkageSettings;
      canApprove: boolean;
    }
  | Fail
> {
  try {
    const id = z.string().uuid().parse(productId);
    const access = await requireRegister(orgSlug);
    const db = serviceDb();
    const [data, motives, settings] = await Promise.all([
      productLots(db, access.organizationId, id),
      loadMotives(db, access.organizationId),
      loadShrinkageSettings(db, access.organizationId),
    ]);
    return {
      success: true,
      ...data,
      motives: motives.filter((m) => m.isActive),
      settings,
      canApprove: access.canApprove,
    };
  } catch (error) {
    return fail(error, "No se pudieron leer los lotes.");
  }
}

const registerSchema = z.object({
  productId: z.string().uuid(),
  lotId: z.string().uuid(),
  quantity: z.number().positive().max(1e9),
  unitQuantity: z.number().int().positive().max(1e8).nullable(),
  motiveId: z.string().uuid(),
  note: z.string().trim().max(240).nullable(),
  origin: z.enum(["manual", "vencidos", "ficha"]),
});

export async function registerShrinkageAction(
  orgSlug: string,
  input: z.input<typeof registerSchema>
): Promise<{ success: true; result: RegisterResult } | Fail> {
  try {
    const v = registerSchema.parse(input);
    const access = await requireRegister(orgSlug);
    const result = await registerShrinkage(serviceDb(), access, {
      ...v,
      note: v.note || null,
    });
    refresh(orgSlug, v.productId);
    return { success: true, result };
  } catch (error) {
    return fail(error, "No se pudo registrar la merma.");
  }
}

export async function decideShrinkageAction(
  orgSlug: string,
  input: { id: string; approve: boolean; note?: string | null }
): Promise<{ success: true } | Fail> {
  try {
    const v = z
      .object({
        id: z.string().uuid(),
        approve: z.boolean(),
        note: z.string().trim().max(240).nullable().optional(),
      })
      .parse(input);
    const access = await resolveCostsAccess(orgSlug);
    if (!access.canApprove) {
      throw new CostsError("Solo un administrador aprueba mermas.");
    }
    await decideShrinkage(serviceDb(), access, {
      id: v.id,
      approve: v.approve,
      note: v.note || null,
    });
    refresh(orgSlug);
    return { success: true };
  } catch (error) {
    return fail(error, "No se pudo resolver la merma.");
  }
}

export async function getExpiredLotsAction(
  orgSlug: string
): Promise<
  { success: true; lots: ExpiredLot[]; motive: ShrinkageMotive | null } | Fail
> {
  try {
    const access = await requireRegister(orgSlug);
    const db = serviceDb();
    const [lots, motives] = await Promise.all([
      expiredLots(db, access.organizationId),
      loadMotives(db, access.organizationId),
    ]);
    return {
      success: true,
      lots,
      motive: motives.find((m) => m.code === "vencido" && m.isActive) ?? null,
    };
  } catch (error) {
    return fail(error, "No se pudieron leer los lotes vencidos.");
  }
}

/** Da de baja lotes vencidos completos con el motivo "Vencido". */
export async function writeOffExpiredAction(
  orgSlug: string,
  input: { lotIds: string[]; motiveId: string }
): Promise<
  | {
      success: true;
      applied: number;
      pending: number;
      failed: number;
      value: number;
    }
  | Fail
> {
  try {
    const v = z
      .object({
        lotIds: z.array(z.string().uuid()).min(1).max(200),
        motiveId: z.string().uuid(),
      })
      .parse(input);
    const access = await requireRegister(orgSlug);
    const db = serviceDb();
    const wanted = new Set(v.lotIds);
    const lots = (await expiredLots(db, access.organizationId)).filter((l) =>
      wanted.has(l.id)
    );
    let applied = 0;
    let pending = 0;
    let failed = 0;
    let value = 0;
    for (const lot of lots) {
      try {
        const res = await registerShrinkage(db, access, {
          productId: lot.productId,
          lotId: lot.id,
          quantity: lot.qty,
          unitQuantity: lot.units && lot.units > 0 ? lot.units : null,
          motiveId: v.motiveId,
          note: `Lote ${lot.lotNumber} vencido el ${arDay(lot.expiration)}`,
          origin: "vencidos",
        });
        value += res.value;
        if (res.status === "pendiente") {
          pending += 1;
        } else {
          applied += 1;
        }
      } catch (error) {
        console.error("[merma] lote vencido", lot.id, error);
        failed += 1;
      }
    }
    refresh(orgSlug);
    return { success: true, applied, pending, failed, value };
  } catch (error) {
    return fail(error, "No se pudieron dar de baja los vencidos.");
  }
}

// ─── Configuración ─────────────────────────────────────────────────────────

async function requireAdmin(orgSlug: string) {
  const access = await resolveCostsAccess(orgSlug);
  if (!(access.canApprove || access.canManage)) {
    throw new CostsError("No tenés permiso para cambiar esto.");
  }
  return access;
}

export async function saveShrinkageSettingsAction(
  orgSlug: string,
  input: ShrinkageSettings
): Promise<{ success: true } | Fail> {
  try {
    const s = z
      .object({
        approvalThreshold: z.number().min(0).max(1e12),
        targetPct: z.number().min(0).max(100),
        notifyWhatsapp: z.boolean(),
      })
      .parse(input);
    const access = await requireAdmin(orgSlug);
    const { error } = await serviceDb()
      .from("shrinkage_settings")
      .upsert({
        organization_id: access.organizationId,
        approval_threshold: s.approvalThreshold,
        target_pct: s.targetPct,
        notify_whatsapp: s.notifyWhatsapp,
        updated_at: new Date().toISOString(),
        updated_by: access.userId || null,
      });
    if (error) {
      throw new CostsError(`No se pudo guardar: ${error.message}`);
    }
    return { success: true };
  } catch (error) {
    return fail(error, "No se pudo guardar la configuración.");
  }
}

const motiveSchema = z.object({
  id: z.string().uuid().nullable(),
  name: z.string().trim().min(2).max(60),
  kind: z.enum(["normal", "anormal"]),
  restricted: z.boolean(),
  approvalThreshold: z.number().min(0).max(1e12).nullable(),
  isActive: z.boolean(),
});

export async function saveShrinkageMotiveAction(
  orgSlug: string,
  input: z.input<typeof motiveSchema>
): Promise<{ success: true } | Fail> {
  try {
    const m = motiveSchema.parse(input);
    const access = await requireAdmin(orgSlug);
    const db = serviceDb();
    const row = {
      name: m.name,
      kind: m.kind,
      restricted: m.restricted,
      approval_threshold: m.approvalThreshold,
      is_active: m.isActive,
    };
    const { error } = m.id
      ? await db
          .from("shrinkage_motives")
          .update(row)
          .eq("organization_id", access.organizationId)
          .eq("id", m.id)
      : await db.from("shrinkage_motives").insert({
          ...row,
          organization_id: access.organizationId,
          sort: 200,
        });
    if (error) {
      throw new CostsError(
        error.message.includes("duplicate")
          ? "Ya hay un motivo con ese nombre."
          : `No se pudo guardar: ${error.message}`
      );
    }
    return { success: true };
  } catch (error) {
    return fail(error, "No se pudo guardar el motivo.");
  }
}
