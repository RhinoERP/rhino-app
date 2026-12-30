import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { todayInArgentina } from "../service/commercial-ai.service";
import { addDays } from "./collections";
import {
  type CompetitorObservation,
  type CompetitorSummary,
  compareProducts,
  competitorSummary,
  type ProductComparison,
  priceIndex,
} from "./competitors";
import type { ReportAccess } from "./run-report";

/* Precios de la competencia: lo relevado contra nuestra lista general. */

export type CompetitorData = {
  today: string;
  comparisons: ProductComparison[];
  competitors: CompetitorSummary[];
  priceIndex: number | null;
  recent: (CompetitorObservation & { product: string; mine: boolean })[];
  names: string[];
};

type Row = Record<string, unknown>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SPACES = /\s+/;
const UNSAFE = /[%,()]/g;
const db = () => createAdminClient() as unknown as SupabaseClient;

async function userNames(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const admin = db();
  for (const id of [...new Set(ids.filter(Boolean))]) {
    try {
      const { data } = await admin.auth.admin.getUserById(id);
      out.set(
        id,
        (data.user?.user_metadata?.full_name as string | undefined) ??
          data.user?.email ??
          "Usuario"
      );
    } catch {
      out.set(id, "Usuario");
    }
  }
  return out;
}

export async function productPrices(
  organizationId: string,
  ids: string[]
): Promise<
  Map<string, { name: string; brand: string | null; price: number | null }>
> {
  const out = new Map<
    string,
    { name: string; brand: string | null; price: number | null }
  >();
  for (let i = 0; i < ids.length; i += 150) {
    const { data } = await db()
      .from("products_with_price")
      .select("id, name, brand, calculated_sale_price")
      .eq("organization_id", organizationId)
      .in("id", ids.slice(i, i + 150));
    for (const p of (data ?? []) as Row[]) {
      const price = Number(p.calculated_sale_price);
      out.set(String(p.id), {
        name: String(p.name),
        brand: (p.brand as string) || null,
        price: price > 0 ? price : null,
      });
    }
  }
  return out;
}

export async function loadCompetitorPrices(
  access: ReportAccess,
  days = 180
): Promise<CompetitorData> {
  const today = todayInArgentina();
  const { data, error } = await db()
    .from("competitor_prices")
    .select("*")
    .eq("organization_id", access.organizationId)
    .gte("observed_at", addDays(today, -days))
    .order("observed_at", { ascending: false })
    .limit(5000);
  if (error) {
    throw new Error(error.message);
  }
  const rows = (data ?? []) as Row[];
  const users = await userNames(rows.map((r) => String(r.created_by ?? "")));
  const obs: (CompetitorObservation & { createdById: string })[] = rows.map(
    (r) => ({
      id: String(r.id),
      productId: String(r.product_id),
      competitor: String(r.competitor),
      price: Number(r.price) || 0,
      date: String(r.observed_at).slice(0, 10),
      place: (r.place as string) || null,
      note: (r.note as string) || null,
      createdBy: users.get(String(r.created_by ?? "")) ?? "Usuario",
      createdById: String(r.created_by ?? ""),
    })
  );
  const products = await productPrices(access.organizationId, [
    ...new Set(obs.map((o) => o.productId)),
  ]);
  const comparisons = compareProducts(obs, products);
  return {
    today,
    comparisons,
    competitors: competitorSummary(obs, products),
    priceIndex: priceIndex(comparisons),
    recent: obs.slice(0, 150).map(({ createdById, ...o }) => ({
      ...o,
      product: products.get(o.productId)?.name ?? "Producto",
      mine: createdById === access.userId,
    })),
    names: [...new Set(obs.map((o) => o.competitor))].sort((a, b) =>
      a.localeCompare(b, "es")
    ),
  };
}

export async function insertCompetitorPrice(input: {
  organizationId: string;
  userId: string;
  productId: string;
  competitor: string;
  price: number;
  date: string;
  place: string | null;
  note: string | null;
  customerId?: string | null;
  source: "web" | "whatsapp";
}): Promise<{ product: string }> {
  const { data: product } = await db()
    .from("products")
    .select("id, name")
    .eq("organization_id", input.organizationId)
    .eq("id", input.productId)
    .maybeSingle();
  if (!product) {
    throw new Error("No encontré ese producto.");
  }
  let customerId: string | null = null;
  if (input.customerId && UUID.test(input.customerId)) {
    const { data: c } = await db()
      .from("customers")
      .select("id")
      .eq("organization_id", input.organizationId)
      .eq("id", input.customerId)
      .maybeSingle();
    customerId = c ? String(c.id) : null;
  }
  const { error } = await db().from("competitor_prices").insert({
    organization_id: input.organizationId,
    product_id: input.productId,
    competitor: input.competitor,
    price: input.price,
    observed_at: input.date,
    place: input.place,
    note: input.note,
    customer_id: customerId,
    source: input.source,
    created_by: input.userId,
  });
  if (error) {
    throw new Error(error.message);
  }
  return { product: String(product.name) };
}

export async function searchPriceProducts(
  organizationId: string,
  text: string
): Promise<
  {
    id: string;
    name: string;
    brand: string | null;
    sku: string | null;
    price: number | null;
  }[]
> {
  const words = text.trim().split(SPACES).filter(Boolean).slice(0, 5);
  let query = db()
    .from("products_with_price")
    .select("id, name, brand, sku, calculated_sale_price")
    .eq("organization_id", organizationId)
    .eq("is_active", true);
  for (const w of words) {
    const safe = w.replace(UNSAFE, "");
    query = query.or(
      `name.ilike.%${safe}%,sku.ilike.%${safe}%,brand.ilike.%${safe}%`
    );
  }
  const { data } = await query.order("name").limit(15);
  return ((data ?? []) as Row[]).map((p) => ({
    id: String(p.id),
    name: String(p.name),
    brand: (p.brand as string) || null,
    sku: (p.sku as string) || null,
    price:
      Number(p.calculated_sale_price) > 0
        ? Number(p.calculated_sale_price)
        : null,
  }));
}
