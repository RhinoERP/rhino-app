"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getAvailableWarehouses } from "@/modules/inventory/service/warehouse-stock.service";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";
import { updatePurchaseOrderStatus } from "../service/purchases.service";
import type { ReceivedItemWithLotsInput, VariantStockInput } from "../types";
import { receivePurchaseAction } from "./receive-purchase.action";

/*
 * Compra directa: "pido y recibo". Apenas se guarda la compra la pasa por
 * "en tránsito" y la recibe completa (todos los ítems, al costo cargado), con
 * la misma recepción de siempre: lotes, stock, deuda y asientos.
 */

const inputSchema = z.object({
  orgSlug: z.string().min(1),
  purchaseOrderId: z.uuid(),
  warehouseId: z.uuid().optional(),
  lotNumber: z.string().trim().min(1).max(80),
  expirationDate: z.iso.date(),
});

export type ReceivePurchaseNowInput = z.infer<typeof inputSchema>;

type OrderItem = {
  id: string;
  product_id: string;
  quantity: number | null;
  unit_quantity: number | null;
  unit_cost: number | null;
  variant_stocks: Record<string, Record<string, number>> | null;
  product: { has_variants: boolean | null } | null;
};

/** Depósitos donde el usuario puede recibir (para elegir antes de guardar). */
export async function getDirectReceiptWarehousesAction(orgSlug: string) {
  await ensure("purchases.manage", orgSlug);
  const warehouses = await getAvailableWarehouses(orgSlug);
  return warehouses.map((w) => ({ id: w.id, name: w.name }));
}

async function variantIdsFor(
  orgId: string,
  productIds: string[]
): Promise<Map<string, string>> {
  if (!productIds.length) {
    return new Map();
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_variants")
    .select("id, product_id, color, talle")
    .eq("organization_id", orgId)
    .in("product_id", productIds);
  if (error) {
    throw new Error(`No se pudieron leer las variantes: ${error.message}`);
  }
  return new Map(
    (data ?? []).map((v) => [`${v.product_id}|${v.color}|${v.talle}`, v.id])
  );
}

function variantStocksOf(
  item: OrderItem,
  variantIds: Map<string, string>
): VariantStockInput[] {
  const stocks: VariantStockInput[] = [];
  for (const [color, sizes] of Object.entries(item.variant_stocks ?? {})) {
    for (const [talle, quantity] of Object.entries(sizes)) {
      const variantId = variantIds.get(`${item.product_id}|${color}|${talle}`);
      if (variantId && quantity > 0) {
        stocks.push({ variantId, color, talle, quantity });
      }
    }
  }
  return stocks;
}

function toReceivedItem(
  item: OrderItem,
  input: ReceivePurchaseNowInput,
  variantIds: Map<string, string>
): ReceivedItemWithLotsInput {
  const base = {
    itemId: item.id,
    productId: item.product_id,
    received: true,
    unitCost: Number(item.unit_cost ?? 0),
  };
  if (item.product?.has_variants) {
    return {
      ...base,
      lots: [],
      variantStocks: variantStocksOf(item, variantIds),
    };
  }
  return {
    ...base,
    lots: [
      {
        lotNumber: input.lotNumber,
        expirationDate: input.expirationDate,
        quantity: Number(item.quantity ?? 0),
        unitQuantity: Number(item.unit_quantity ?? 0),
      },
    ],
  };
}

export async function receivePurchaseNowAction(
  raw: ReceivePurchaseNowInput
): Promise<{ success: true } | { success: false; error: string }> {
  const input = inputSchema.parse(raw);
  await ensure("purchases.manage", input.orgSlug);
  try {
    const org = await getOrganizationBySlug(input.orgSlug);
    if (!org?.id) {
      throw new Error("Organización no encontrada");
    }
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("purchase_order_items")
      .select(
        "id, product_id, quantity, unit_quantity, unit_cost, variant_stocks, product:products(has_variants)"
      )
      .eq("organization_id", org.id)
      .eq("purchase_order_id", input.purchaseOrderId);
    if (error) {
      throw new Error(`No se pudieron leer los productos: ${error.message}`);
    }
    const items = (data ?? []) as unknown as OrderItem[];
    if (!items.length) {
      throw new Error("La compra no tiene productos");
    }
    const variantIds = await variantIdsFor(
      org.id,
      items.filter((i) => i.product?.has_variants).map((i) => i.product_id)
    );
    await updatePurchaseOrderStatus(
      input.orgSlug,
      input.purchaseOrderId,
      "IN_TRANSIT",
      { delivery_date: new Date().toISOString().slice(0, 10) }
    );
    const result = await receivePurchaseAction({
      orgSlug: input.orgSlug,
      purchaseOrderId: input.purchaseOrderId,
      receiptId: crypto.randomUUID(),
      warehouseId: input.warehouseId,
      closePurchase: true,
      receivedItems: items.map((i) => toReceivedItem(i, input, variantIds)),
    });
    if (!result.success) {
      return {
        success: false,
        error: `La compra se guardó pero no se pudo recibir: ${result.error ?? "error desconocido"}. Podés recibirla desde el detalle.`,
      };
    }
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? `La compra se guardó pero no se pudo recibir: ${error.message}. Podés recibirla desde el detalle.`
          : "La compra se guardó pero no se pudo recibir.",
    };
  }
}
