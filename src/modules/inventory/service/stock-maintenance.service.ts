import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import type { Database } from "@/types/supabase";
import {
  type ManualAdjustmentCostInput,
  manualAdjustmentCostSchema,
  manualCostPerStockUnit,
} from "../kardex/manual-adjustment-cost";
import { manualAdjustmentDb } from "../kardex/manual-adjustment-db";
import { getAvailableWarehouses } from "./warehouse-stock.service";

export async function resolveInventoryWarehouseId(
  orgSlug: string,
  requestedId?: string
): Promise<string> {
  if (requestedId) {
    z.uuid().parse(requestedId);
  }
  const warehouses = await getAvailableWarehouses(orgSlug);
  const selectedId =
    requestedId ?? (warehouses.length === 1 ? warehouses[0].id : undefined);
  const warehouse = warehouses.find((row) => row.id === selectedId);
  if (!warehouse) {
    throw new Error("Seleccioná un depósito activo habilitado para tu usuario");
  }
  return warehouse.id;
}

export async function setWarehouseStockBalance(input: {
  orgSlug: string;
  warehouseId: string;
  productId: string;
  productVariantId?: string | null;
  lotId?: string;
  lotNumber: string;
  expirationDate: string | null;
  quantity: number;
  unitQuantity?: number | null;
  reason: string;
  source: "MANUAL" | "IMPORT";
}): Promise<string> {
  const org = await getOrganizationBySlug(input.orgSlug);
  if (!org) {
    throw new Error("Organización no encontrada");
  }
  const supabase = await createClient();
  const { data: product, error: productError } = await supabase
    .from("products")
    .select("unit_of_measure")
    .eq("organization_id", org.id)
    .eq("id", input.productId)
    .maybeSingle();
  if (productError || !product) {
    throw new Error("Producto no encontrado para esta organización");
  }
  if (
    product.unit_of_measure === "CAJA" &&
    !Number.isSafeInteger(input.quantity)
  ) {
    throw new Error("El stock por caja debe expresarse en unidades enteras");
  }
  const { data, error } = await supabase.rpc("set_warehouse_stock_balance", {
    p_org_id: org.id,
    p_warehouse_id: input.warehouseId,
    p_product_id: input.productId,
    p_product_variant_id: input.productVariantId ?? undefined,
    p_lot_id: input.lotId,
    p_lot_number: input.lotNumber,
    p_expiration_date: input.expirationDate ?? undefined,
    p_quantity: input.quantity,
    p_unit_quantity: input.unitQuantity ?? undefined,
    p_reason: input.reason,
    p_source: input.source,
  });
  if (error || !data) {
    throw new Error(error?.message ?? "No se pudo ajustar el saldo del lote");
  }
  return data;
}

export async function setVariantWarehouseStock(input: {
  orgSlug: string;
  warehouseId: string;
  variantId: string;
  quantity: number;
}): Promise<string> {
  const org = await getOrganizationBySlug(input.orgSlug);
  if (!org) {
    throw new Error("Organización no encontrada");
  }
  const supabase = await createClient();
  const { data: variant, error: variantError } = await supabase
    .from("product_variants")
    .select("product_id")
    .eq("organization_id", org.id)
    .eq("id", input.variantId)
    .single();
  if (variantError || !variant) {
    throw new Error("Variante no encontrada en esta organización");
  }
  const { data: lots, error: lotError } = await supabase
    .from("product_lots")
    .select("id, lot_number, expiration_date")
    .eq("organization_id", org.id)
    .eq("warehouse_id", input.warehouseId)
    .eq("product_variant_id", input.variantId)
    .limit(2);
  if (lotError || !lots) {
    throw new Error("No se pudo consultar el saldo de la variante");
  }
  if (lots.length > 1) {
    throw new Error(
      "La variante tiene varios lotes en este depósito; ajustá cada lote desde Movimientos"
    );
  }
  await setWarehouseStockBalance({
    orgSlug: input.orgSlug,
    warehouseId: input.warehouseId,
    productId: variant.product_id,
    productVariantId: input.variantId,
    lotId: lots[0]?.id,
    lotNumber: lots[0]?.lot_number ?? "DEFAULT",
    expirationDate: lots[0]?.expiration_date ?? null,
    quantity: input.quantity,
    reason: "Ajuste manual de stock por variante",
    source: "MANUAL",
  });
  return variant.product_id;
}

type StockMovementInput = {
  orgSlug: string;
  warehouseId?: string;
  productId: string;
  lotId: string;
  type: "INBOUND" | "OUTBOUND" | "ADJUSTMENT";
  quantity: number;
  unitQuantity?: number | null;
  reason?: string | null;
  source?: "MANUAL" | "IMPORT";
  manualCost?: ManualAdjustmentCostInput;
};

export async function applyWarehouseStockMovement(input: StockMovementInput) {
  const org = await getOrganizationBySlug(input.orgSlug);
  if (!org) {
    throw new Error("Organización no encontrada");
  }
  const supabase = await createClient();
  const { data: lot, error: lotError } = await supabase
    .from("product_lots")
    .select("warehouse_id")
    .eq("organization_id", org.id)
    .eq("product_id", input.productId)
    .eq("id", input.lotId)
    .single();
  if (lotError || !lot) {
    throw new Error("Lote no encontrado para el producto y organización");
  }
  if (input.warehouseId && input.warehouseId !== lot.warehouse_id) {
    throw new Error("El lote no pertenece al depósito seleccionado");
  }
  const { data: product, error: productError } = await supabase
    .from("products")
    .select("unit_of_measure,units_per_box")
    .eq("organization_id", org.id)
    .eq("id", input.productId)
    .maybeSingle();
  if (productError || !product) {
    throw new Error("Producto no encontrado para esta organización");
  }
  if (
    product.unit_of_measure === "CAJA" &&
    !Number.isSafeInteger(input.quantity)
  ) {
    throw new Error("El stock por caja debe expresarse en unidades enteras");
  }
  const common = {
    p_org_id: org.id,
    p_warehouse_id: lot.warehouse_id,
    p_product_id: input.productId,
    p_lot_id: input.lotId,
    p_quantity: input.quantity,
    p_unit_quantity: input.unitQuantity ?? undefined,
    p_reason: input.reason ?? undefined,
  };
  const { data, error } = await registerWarehouseMovement(
    supabase,
    input,
    common,
    product
  );
  if (error || !data) {
    throw new Error(error?.message ?? "No se pudo registrar el movimiento");
  }
  return { id: data };
}

function registerWarehouseMovement(
  supabase: Awaited<ReturnType<typeof createClient>>,
  input: StockMovementInput,
  args: Omit<
    Database["public"]["Functions"]["apply_warehouse_stock_movement"]["Args"],
    "p_type" | "p_source"
  >,
  product: Pick<
    Database["public"]["Tables"]["products"]["Row"],
    "unit_of_measure" | "units_per_box"
  >
) {
  const cost = validateManualCost(input);
  if (cost) {
    return manualAdjustmentDb(supabase).rpc("apply_kardex_costed_adjustment", {
      ...args,
      p_unit_cost_ars: manualCostPerStockUnit(cost, product),
      p_cost_reason: cost.reason,
    });
  }
  return supabase.rpc("apply_warehouse_stock_movement", {
    ...args,
    p_type: input.type,
    p_source: input.source ?? "MANUAL",
  });
}

function validateManualCost(input: StockMovementInput) {
  if (input.manualCost === undefined) {
    return null;
  }
  if (
    input.type !== "ADJUSTMENT" ||
    input.source === "IMPORT" ||
    !(input.quantity > 0)
  ) {
    throw new Error(
      "El costo manual solo se puede informar en un ajuste de entrada"
    );
  }
  return manualAdjustmentCostSchema.parse(input.manualCost);
}
