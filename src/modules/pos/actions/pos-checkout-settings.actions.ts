"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";
import {
  type PosPriceList,
  type ScaleLabelConfig,
  sanitizeScaleLabel,
} from "../utils/scale";

/*
 * Configuración de la caja que suma esta rama: listas de precio (F3) y
 * formato de las etiquetas de balanza.
 */

type Fail = { success: false; error: string };

export type PosCheckoutSettings = {
  lists: PosPriceList[];
  scaleLabel: ScaleLabelConfig;
};

async function orgIdFor(orgSlug: string): Promise<string> {
  await ensure("pos.manage", orgSlug);
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }
  return org.id;
}

function fail(error: unknown, fallback: string): Fail {
  console.error("Caja:", error);
  return {
    success: false,
    error: error instanceof Error ? error.message : fallback,
  };
}

/** Listas activas con sus precios propios y el formato de balanza. */
export async function getPosCheckoutSettingsAction(
  orgSlug: string
): Promise<PosCheckoutSettings> {
  const orgId = await orgIdFor(orgSlug);
  const admin = createAdminClient();
  const [{ data: lists }, { data: items }, { data: scale }] = await Promise.all(
    [
      admin
        .from("pos_price_lists" as never)
        .select("id, position, name, adjustment_percent")
        .eq("organization_id", orgId)
        .eq("is_active", true)
        .order("position"),
      admin
        .from("pos_price_list_items" as never)
        .select("list_id, product_id, price")
        .eq("organization_id", orgId)
        .limit(50_000),
      admin
        .from("pos_scale_settings" as never)
        .select("label_config")
        .eq("organization_id", orgId)
        .maybeSingle(),
    ]
  );
  const pricesByList = new Map<string, Record<string, number>>();
  for (const row of (items ?? []) as unknown as {
    list_id: string;
    product_id: string;
    price: number;
  }[]) {
    const prices = pricesByList.get(row.list_id) ?? {};
    prices[row.product_id] = Number(row.price);
    pricesByList.set(row.list_id, prices);
  }
  return {
    lists: (
      (lists ?? []) as unknown as {
        id: string;
        position: number;
        name: string;
        adjustment_percent: number;
      }[]
    ).map((l) => ({
      id: l.id,
      position: l.position,
      name: l.name,
      adjustmentPercent: Number(l.adjustment_percent) || 0,
      prices: pricesByList.get(l.id) ?? {},
    })),
    scaleLabel: sanitizeScaleLabel(
      (scale as { label_config?: unknown } | null)?.label_config
    ),
  };
}

const listsSchema = z
  .array(
    z.object({
      position: z.number().int().min(2).max(9),
      name: z.string().trim().min(1).max(60),
      adjustmentPercent: z.number().min(-90).max(500),
    })
  )
  .max(8);

/** Guarda las listas 2…9 (las que no vienen se desactivan). */
export async function savePosPriceListsAction(
  orgSlug: string,
  input: z.infer<typeof listsSchema>
): Promise<{ success: true } | Fail> {
  try {
    const lists = listsSchema.parse(input);
    if (new Set(lists.map((l) => l.position)).size !== lists.length) {
      throw new Error("Hay dos listas con el mismo número");
    }
    const orgId = await orgIdFor(orgSlug);
    const admin = createAdminClient();
    const now = new Date().toISOString();
    if (lists.length) {
      const { error } = await admin.from("pos_price_lists" as never).upsert(
        lists.map((l) => ({
          organization_id: orgId,
          position: l.position,
          name: l.name,
          adjustment_percent: l.adjustmentPercent,
          is_active: true,
          updated_at: now,
        })) as never,
        { onConflict: "organization_id,position" }
      );
      if (error) {
        throw new Error(error.message);
      }
    }
    const keep = lists.map((l) => l.position);
    let off = admin
      .from("pos_price_lists" as never)
      .update({ is_active: false, updated_at: now } as never)
      .eq("organization_id", orgId);
    if (keep.length) {
      off = off.not("position", "in", `(${keep.join(",")})`);
    }
    const { error: offError } = await off;
    if (offError) {
      throw new Error(offError.message);
    }
    revalidatePath(`/org/${orgSlug}/configuracion/venta-directa`);
    return { success: true };
  } catch (error) {
    return fail(error, "No pude guardar las listas.");
  }
}

const priceSchema = z.object({
  listId: z.uuid(),
  productId: z.uuid(),
  price: z.number().positive().max(1e12).nullable(),
});

/** Precio propio de un producto en una lista (null = usar el ajuste). */
export async function setPosListPriceAction(
  orgSlug: string,
  input: z.infer<typeof priceSchema>
): Promise<{ success: true } | Fail> {
  try {
    const { listId, productId, price } = priceSchema.parse(input);
    const orgId = await orgIdFor(orgSlug);
    const admin = createAdminClient();
    const { data: list } = await admin
      .from("pos_price_lists" as never)
      .select("id")
      .eq("id", listId)
      .eq("organization_id", orgId)
      .maybeSingle();
    if (!list) {
      throw new Error("No encontré esa lista");
    }
    const query =
      price === null
        ? admin
            .from("pos_price_list_items" as never)
            .delete()
            .eq("list_id", listId)
            .eq("product_id", productId)
        : admin.from("pos_price_list_items" as never).upsert(
            {
              list_id: listId,
              organization_id: orgId,
              product_id: productId,
              price,
              updated_at: new Date().toISOString(),
            } as never,
            { onConflict: "list_id,product_id" }
          );
    const { error } = await query;
    if (error) {
      throw new Error(error.message);
    }
    return { success: true };
  } catch (error) {
    return fail(error, "No pude guardar el precio.");
  }
}

/** Formato de las etiquetas que imprime la balanza. */
export async function savePosScaleLabelAction(
  orgSlug: string,
  input: unknown
): Promise<{ success: true; config: ScaleLabelConfig } | Fail> {
  try {
    const orgId = await orgIdFor(orgSlug);
    const config = sanitizeScaleLabel(input);
    const { error } = await createAdminClient()
      .from("pos_scale_settings" as never)
      .upsert(
        {
          organization_id: orgId,
          label_config: config,
          updated_at: new Date().toISOString(),
        } as never,
        { onConflict: "organization_id" }
      );
    if (error) {
      throw new Error(error.message);
    }
    return { success: true, config };
  } catch (error) {
    return fail(error, "No pude guardar la balanza.");
  }
}
