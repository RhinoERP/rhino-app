import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/supabase";

export type PreSaleCreationSnapshot = {
  sale_date: string;
  expiration_date: string | null;
  credit_days: number | null;
  items: Array<{
    id: string;
    productId: string | null;
    productVariantId: string | null;
    name: string;
    quantity: number;
    unitQuantity: number | null;
    unitOfMeasure: string;
  }>;
};

type SnapshotClient = SupabaseClient<Database>;

function isMigrationMissing(error: { code?: string }): boolean {
  return ["PGRST202", "PGRST205", "42P01", "42883"].includes(error.code ?? "");
}

/** Capture persisted values, never values provided by the browser. */
export async function capturePreSaleCreationSnapshot(
  supabase: SnapshotClient,
  organizationId: string,
  saleId: string
): Promise<void> {
  const { error } = await supabase.rpc(
    "capture_pre_sale_creation_snapshot" as never,
    { p_org_id: organizationId, p_sale_id: saleId } as never
  );
  if (error && !isMigrationMissing(error)) {
    throw new Error(
      `No se pudo guardar el original de la preventa: ${error.message}`
    );
  }
}

/** Only administrators can read the baseline (enforced again by RLS). */
export async function getPreSaleCreationSnapshot(
  organizationId: string,
  saleId: string
): Promise<PreSaleCreationSnapshot | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pre_sale_creation_snapshots" as never)
    .select("sale_date, expiration_date, credit_days, items")
    .eq("organization_id", organizationId)
    .eq("sales_order_id", saleId)
    .maybeSingle();
  if (error) {
    if (isMigrationMissing(error)) {
      return null;
    }
    throw new Error(
      `No se pudo leer el original de la preventa: ${error.message}`
    );
  }
  return (data as PreSaleCreationSnapshot | null) ?? null;
}
