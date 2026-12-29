import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { getSalesAccessContext } from "@/modules/sales/service/sales.service";
import type {
  GoalCatalog,
  GoalDestination,
  GoalProduct,
  GoalUnit,
  OrganizationProductGoal,
} from "./goals";
import { todayInArgentina } from "./goals";

const dateSchema = z.iso.date();
const goalSchema = z
  .object({
    id: z.uuid().optional(),
    productId: z.uuid(),
    supplierId: z.uuid(),
    categoryId: z.uuid(),
    quantity: z.number().positive().max(1_000_000_000_000),
    unit: z.enum(["UN", "CAJA", "KG", "LT", "MT"]),
    startsOn: dateSchema,
    endsOn: dateSchema,
    alertOnSale: z.boolean(),
    alertOnPurchase: z.boolean(),
  })
  .refine(
    (value) => value.startsOn <= value.endsOn,
    "Rango de fechas inválido."
  )
  .refine(
    (value) => value.alertOnSale || value.alertOnPurchase,
    "Elegí al menos un lugar para mostrar la alerta."
  )
  .refine(
    (value) =>
      !["UN", "CAJA"].includes(value.unit) ||
      Number.isSafeInteger(value.quantity),
    "Las unidades y cajas deben ser números enteros."
  );

export type GoalInput = z.infer<typeof goalSchema>;

type Row = Record<string, unknown>;
const MISSING_TABLE = new Set(["PGRST205", "42P01"]);

async function context(orgSlug: string) {
  const session = await createClient();
  const { data: auth, error: authError } = await session.auth.getUser();
  if (authError || !auth.user) {
    throw new Error("Iniciá sesión para ver las metas.");
  }
  const org = await getOrganizationBySlug(orgSlug, session);
  if (!org?.id) {
    throw new Error("Organización no encontrada.");
  }
  const { data: member, error } = await session
    .from("organization_members")
    .select("user_id")
    .eq("organization_id", org.id)
    .eq("user_id", auth.user.id)
    .eq("is_active", true)
    .is("disabled_at", null)
    .maybeSingle();
  if (error || !member) {
    throw new Error("Sin membresía activa.");
  }
  return {
    db: session as unknown as SupabaseClient,
    orgId: org.id,
    userId: auth.user.id,
  };
}

function toGoal(row: Row): OrganizationProductGoal {
  const product = row.products as { name?: string } | null;
  return {
    id: String(row.id),
    productId: String(row.product_id),
    productName: product?.name ?? "Producto",
    supplierId: String(row.supplier_id),
    categoryId: String(row.category_id),
    quantity: Number(row.target_quantity),
    unit: row.unit_of_measure as GoalUnit,
    startsOn: String(row.starts_on),
    endsOn: String(row.ends_on),
    alertOnSale: row.alert_on_sale === true,
    alertOnPurchase: row.alert_on_purchase === true,
  };
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: pagina metas con filtros opcionales y errores diferenciados de migración
async function goalRows(
  db: SupabaseClient,
  orgId: string,
  destination?: GoalDestination
): Promise<OrganizationProductGoal[]> {
  const today = todayInArgentina();
  const rows: OrganizationProductGoal[] = [];
  for (let start = 0; ; start += 500) {
    let query = db
      .from("organization_product_goals")
      .select(
        "id, product_id, supplier_id, category_id, target_quantity, unit_of_measure, starts_on, ends_on, alert_on_sale, alert_on_purchase, products(name)"
      )
      .eq("organization_id", orgId)
      .order("id")
      .range(start, start + 499);
    if (destination) {
      query = query
        .lte("starts_on", today)
        .gte("ends_on", today)
        .eq(
          destination === "sale" ? "alert_on_sale" : "alert_on_purchase",
          true
        );
    }
    const { data, error } = await query;
    if (error) {
      if (MISSING_TABLE.has(error.code ?? "") && destination) {
        return [];
      }
      throw new Error(
        MISSING_TABLE.has(error.code ?? "")
          ? "Falta aplicar la migración de metas de productos."
          : error.message
      );
    }
    rows.push(...((data ?? []) as Row[]).map(toGoal));
    if (!data || data.length < 500) {
      return rows;
    }
  }
}

export async function getActiveProductGoals(
  orgSlug: string,
  destination: GoalDestination
): Promise<OrganizationProductGoal[]> {
  const { db, orgId } = await context(orgSlug);
  return goalRows(db, orgId, destination);
}

export async function getGoalCatalog(orgSlug: string): Promise<GoalCatalog> {
  const access = await getSalesAccessContext(orgSlug);
  if (!access.isOrganizationAdmin) {
    throw new Error("Solo el administrador puede configurar metas.");
  }
  const { db, orgId } = await context(orgSlug);
  const products: GoalProduct[] = [];
  for (let start = 0; ; start += 500) {
    const { data, error } = await db
      .from("products")
      .select("id, name, supplier_id, category_id, unit_of_measure")
      .eq("organization_id", orgId)
      .eq("is_active", true)
      .order("id")
      .range(start, start + 499);
    if (error) {
      throw new Error(error.message);
    }
    products.push(
      ...(data ?? []).map((row) => ({
        id: row.id as string,
        name: row.name as string,
        supplierId: row.supplier_id as string | null,
        categoryId: row.category_id as string | null,
        unit: row.unit_of_measure as GoalUnit,
      }))
    );
    if (!data || data.length < 500) {
      break;
    }
  }
  const [suppliers, categories, goals] = await Promise.all([
    db
      .from("suppliers")
      .select("id, name")
      .eq("organization_id", orgId)
      .order("name"),
    db
      .from("categories")
      .select("id, name")
      .eq("organization_id", orgId)
      .order("name"),
    goalRows(db, orgId),
  ]);
  if (suppliers.error || categories.error) {
    throw new Error(suppliers.error?.message ?? categories.error?.message);
  }
  return {
    products,
    suppliers: suppliers.data ?? [],
    categories: categories.data ?? [],
    goals,
  };
}

export async function saveProductGoal(
  orgSlug: string,
  raw: GoalInput
): Promise<void> {
  const access = await getSalesAccessContext(orgSlug);
  if (!access.isOrganizationAdmin) {
    throw new Error("Solo el administrador puede configurar metas.");
  }
  const parsed = goalSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Meta inválida.");
  }
  const input = parsed.data;
  const { db, orgId, userId } = await context(orgSlug);
  const { data: product, error: productError } = await db
    .from("products")
    .select("id, supplier_id, category_id, unit_of_measure")
    .eq("id", input.productId)
    .eq("organization_id", orgId)
    .eq("is_active", true)
    .maybeSingle();
  if (productError || !product) {
    throw new Error("Producto inválido.");
  }
  if (
    product.supplier_id !== input.supplierId ||
    product.category_id !== input.categoryId ||
    (product.unit_of_measure !== input.unit &&
      !(product.unit_of_measure === "CAJA" && input.unit === "UN"))
  ) {
    throw new Error(
      "El proveedor, la categoría o la unidad no coinciden con el producto."
    );
  }
  const record = {
    organization_id: orgId,
    product_id: input.productId,
    supplier_id: input.supplierId,
    category_id: input.categoryId,
    target_quantity: input.quantity,
    unit_of_measure: input.unit,
    starts_on: input.startsOn,
    ends_on: input.endsOn,
    alert_on_sale: input.alertOnSale,
    alert_on_purchase: input.alertOnPurchase,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  };
  if (input.id) {
    const { data, error: updateError } = await db
      .from("organization_product_goals")
      .update(record)
      .eq("id", input.id)
      .eq("organization_id", orgId)
      .select("id")
      .maybeSingle();
    if (updateError || !data) {
      throw new Error(updateError?.message ?? "No se encontró la meta.");
    }
    return;
  }
  const { error } = await db.from("organization_product_goals").insert(record);
  if (error) {
    throw new Error(error.message);
  }
}
