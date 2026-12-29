"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  getOrgSettings,
  updateOrgSettings,
} from "@/modules/organizations/service/org-settings.service";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";
import { getKardexReport } from "./kardex.service";
import {
  batches,
  findVisibleProduct,
  pages,
  requireEnabled,
  requireKardexAccess,
  searchVisibleProducts,
} from "./kardex-data.service";
import {
  canReconcileKardex,
  canRecordManualAdjustmentCost,
} from "./kardex-permissions";
import {
  manualAdjustmentCostSchema,
  manualCostPerStockUnit,
} from "./manual-adjustment-cost";
import { manualAdjustmentDb } from "./manual-adjustment-db";

const uuid = z.uuid();
const method = z.enum(["LOTE", "PPP", "PEPS"]);
const day = z.iso.date();
const amount = z
  .number()
  .finite()
  .nonnegative()
  .refine(
    (value) => Math.abs(value - Math.round(value * 100) / 100) < 1e-8,
    "Los importes no pueden tener más de dos decimales"
  );

function failure(error: unknown) {
  return {
    success: false as const,
    error: error instanceof Error ? error.message : "Error de Kardex",
  };
}

export async function searchKardexProductsAction(
  orgSlug: string,
  search: string
) {
  try {
    const context = await requireKardexAccess(orgSlug);
    requireEnabled(context);
    return {
      success: true as const,
      products: await searchVisibleProducts(context, search),
    };
  } catch (error) {
    return failure(error);
  }
}

export async function getKardexAction(orgSlug: string, input: unknown) {
  try {
    const values = z
      .object({
        productId: uuid,
        from: day,
        to: day,
        warehouseId: uuid.nullable().default(null),
        page: z.number().int().min(1).max(10_000).default(1),
      })
      .parse(input);
    if (values.from > values.to) {
      throw new Error("La fecha inicial supera la fecha final");
    }
    return {
      success: true as const,
      report: await getKardexReport({ orgSlug, ...values }),
    };
  } catch (error) {
    return failure(error);
  }
}

export async function recordKardexManualAdjustmentCostAction(
  orgSlug: string,
  input: unknown
) {
  try {
    const values = manualAdjustmentCostSchema
      .extend({
        movementId: uuid,
        expectedRevision: uuid.nullable(),
      })
      .parse(input);
    const context = await requireKardexAccess(orgSlug);
    requireEnabled(context);
    if (!canRecordManualAdjustmentCost(context.permissions)) {
      throw new Error("Sin permiso para informar costos de ajustes");
    }
    const db = await createClient();
    const unitCost =
      values.basis === "box"
        ? await resolveBoxAdjustmentCost(db, context, values)
        : values.unitCost;
    const { error } = await manualAdjustmentDb(db).rpc(
      "record_kardex_manual_adjustment_cost",
      {
        p_org_id: context.orgId,
        p_movement_id: values.movementId,
        p_unit_cost_ars: unitCost,
        p_reason: values.reason,
        p_expected_revision: values.expectedRevision ?? undefined,
      }
    );
    if (error) {
      throw new Error(error.message);
    }
    revalidatePath(`/org/${orgSlug}/stock/kardex`);
    return { success: true as const };
  } catch (error) {
    return failure(error);
  }
}

async function resolveBoxAdjustmentCost(
  db: Awaited<ReturnType<typeof createClient>>,
  context: Awaited<ReturnType<typeof requireKardexAccess>>,
  values: z.infer<typeof manualAdjustmentCostSchema> & { movementId: string }
) {
  const { data, error } = await db
    .from("stock_movements")
    .select("lot:product_lots!stock_movements_lot_id_fkey!inner(product_id)")
    .eq("id", values.movementId)
    .eq("organization_id", context.orgId)
    .eq("lot.organization_id", context.orgId)
    .maybeSingle();
  if (error || !data?.lot) {
    throw new Error("No se encontró el ajuste para este producto y depósito.");
  }
  const product = await findVisibleProduct(context, data.lot.product_id);
  return manualCostPerStockUnit(values, product);
}

export async function activateKardexAction(orgSlug: string, selected: unknown) {
  await ensure("organization.admin", orgSlug);
  try {
    const value = method.parse(selected);
    const org = await getOrganizationBySlug(orgSlug);
    if (!org) {
      throw new Error("Organización no encontrada");
    }
    const db = await createClient();
    const { error } = await db.rpc("activate_kardex", {
      p_org_id: org.id,
      p_method: value,
    });
    if (error) {
      throw new Error(error.message);
    }
    revalidatePath(`/org/${orgSlug}`);
    revalidatePath(`/org/${orgSlug}/configuracion/kardex`);
    return { success: true as const };
  } catch (error) {
    return failure(error);
  }
}

export async function setKardexMethodAction(
  orgSlug: string,
  selected: unknown
) {
  await ensure("organization.admin", orgSlug);
  try {
    const value = method.parse(selected);
    const settings = await getOrgSettings(orgSlug);
    if (!settings.kardex_enabled) {
      throw new Error("Activá Kardex antes de cambiar el método");
    }
    await updateOrgSettings(orgSlug, { kardex_method: value });
    revalidatePath(`/org/${orgSlug}/stock/kardex`);
    return { success: true as const };
  } catch (error) {
    return failure(error);
  }
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: branches between opening and receipt sources before loading their linked invoices.
export async function getKardexInvoiceOptionsAction(
  orgSlug: string,
  rawLotId: unknown,
  rawSource: unknown
) {
  try {
    const lotId = uuid.parse(rawLotId);
    const sourceInput = z
      .discriminatedUnion("type", [
        z.object({ type: z.literal("OPENING") }),
        z.object({ type: z.literal("RECEIPT"), receiptItemId: uuid }),
      ])
      .parse(rawSource);
    const context = await requireKardexAccess(orgSlug);
    requireEnabled(context);
    if (!canReconcileKardex(context.permissions)) {
      throw new Error("Sin permiso para conciliar compras");
    }
    const { data: lot, error } = await context.db
      .from("product_lots")
      .select("id,product_id,warehouse_id,lot_number,quantity_available")
      .eq("organization_id", context.orgId)
      .eq("id", lotId)
      .maybeSingle();
    if (
      error ||
      !lot ||
      !context.warehouses.some((w) => w.id === lot.warehouse_id)
    ) {
      throw new Error("Lote no encontrado o depósito no autorizado");
    }
    await findVisibleProduct(context, lot.product_id);
    let purchaseOrderIds: string[] = [];
    let receiptItemId: string | null = null;
    let snapshotId: string | null = null;
    let quantity = lot.quantity_available;
    let confirmedAt: string | null = null;
    let allocations: Array<{
      invoiceId: string;
      invoiceLine: string;
      confirmedAt: string;
    }> = [];
    if (sourceInput.type === "RECEIPT") {
      const captures = await pages("movimientos del lote", (from, to) =>
        context.db
          .from("kardex_movement_costs")
          .select("*")
          .eq("organization_id", context.orgId)
          .eq("lot_id", lotId)
          .order("movement_id")
          .range(from, to)
      );
      if (
        !captures.some(
          (capture) =>
            capture.purchase_receipt_item_id === sourceInput.receiptItemId
        )
      ) {
        throw new Error("La recepción no pertenece al lote autorizado");
      }
      receiptItemId = sourceInput.receiptItemId;
      const { data: receiptItem, error: receiptError } = await context.db
        .from("purchase_receipt_items")
        .select("id,purchase_order_id,quantity,unit_quantity")
        .eq("organization_id", context.orgId)
        .eq("id", receiptItemId)
        .maybeSingle();
      if (receiptError || !receiptItem) {
        throw new Error("Renglón de recepción no encontrado");
      }
      purchaseOrderIds = [receiptItem.purchase_order_id];
      quantity =
        receiptItem.unit_quantity > 0
          ? receiptItem.unit_quantity
          : receiptItem.quantity;
      const { data: snapshot } = await context.db
        .from("lot_purchase_cost_snapshots")
        .select("id")
        .eq("organization_id", context.orgId)
        .eq("purchase_receipt_item_id", receiptItemId)
        .maybeSingle();
      snapshotId = snapshot?.id ?? null;
      if (snapshotId) {
        const { data } = await context.db
          .from("lot_purchase_invoice_costs")
          .select("supplier_invoice_id,invoice_line_reference,confirmed_at")
          .eq("snapshot_id", snapshotId)
          .maybeSingle();
        if (data?.supplier_invoice_id) {
          allocations = [
            {
              invoiceId: data.supplier_invoice_id,
              invoiceLine: data.invoice_line_reference,
              confirmedAt: data.confirmed_at,
            },
          ];
        }
      } else {
        const { data } = await context.db
          .from("kardex_receipt_invoice_costs" as never)
          .select("supplier_invoice_id,invoice_line_reference,confirmed_at")
          .eq("organization_id", context.orgId)
          .eq("purchase_receipt_item_id", receiptItemId);
        allocations = (
          (data ?? []) as unknown as Array<{
            supplier_invoice_id: string;
            invoice_line_reference: string;
            confirmed_at: string;
          }>
        ).map((row) => ({
          invoiceId: row.supplier_invoice_id,
          invoiceLine: row.invoice_line_reference,
          confirmedAt: row.confirmed_at,
        }));
      }
    } else {
      const { data: opening, error: openingError } = await context.db
        .from("kardex_openings")
        .select("quantity")
        .eq("organization_id", context.orgId)
        .eq("lot_id", lotId)
        .maybeSingle();
      if (openingError || !opening) {
        throw new Error("El lote no tiene saldo de apertura conciliable");
      }
      quantity = opening.quantity;
      const { data: cost, error: costError } = await context.db
        .from("kardex_invoice_costs")
        .select("purchase_order_id,supplier_invoice_id,confirmed_at")
        .eq("organization_id", context.orgId)
        .eq("lot_id", lotId)
        .maybeSingle();
      if (costError) {
        throw new Error(costError.message);
      }
      if (cost) {
        purchaseOrderIds = [cost.purchase_order_id];
        confirmedAt = cost.confirmed_at;
        if (cost.supplier_invoice_id) {
          allocations = [
            {
              invoiceId: cost.supplier_invoice_id,
              invoiceLine: "",
              confirmedAt: cost.confirmed_at,
            },
          ];
        }
      } else {
        const items = await pages(
          "compras del producto para apertura",
          (from, to) =>
            context.db
              .from("purchase_order_items")
              .select("purchase_order_id")
              .eq("organization_id", context.orgId)
              .eq("product_id", lot.product_id)
              .order("id")
              .range(from, to)
        );
        purchaseOrderIds = [
          ...new Set(items.map((item) => item.purchase_order_id)),
        ];
      }
      const { data: balance } = await context.db
        .from("lot_purchase_cost_balances")
        .select("snapshot_id")
        .eq("lot_id", lotId)
        .maybeSingle();
      if (balance) {
        const { data: snapshot } = await context.db
          .from("lot_purchase_cost_snapshots")
          .select("id,purchase_receipt_item_id")
          .eq("organization_id", context.orgId)
          .eq("id", balance.snapshot_id)
          .maybeSingle();
        snapshotId = snapshot?.id ?? null;
        receiptItemId = snapshot?.purchase_receipt_item_id ?? null;
        if (snapshotId) {
          const { data: allocation } = await context.db
            .from("lot_purchase_invoice_costs")
            .select("supplier_invoice_id,invoice_line_reference,confirmed_at")
            .eq("snapshot_id", snapshotId)
            .maybeSingle();
          if (allocation?.supplier_invoice_id) {
            allocations = [
              {
                invoiceId: allocation.supplier_invoice_id,
                invoiceLine: allocation.invoice_line_reference,
                confirmedAt: allocation.confirmed_at,
              },
            ];
          }
        }
        if (receiptItemId) {
          const { data: item } = await context.db
            .from("purchase_receipt_items")
            .select("purchase_order_id")
            .eq("organization_id", context.orgId)
            .eq("id", receiptItemId)
            .maybeSingle();
          purchaseOrderIds = item ? [item.purchase_order_id] : purchaseOrderIds;
        }
      }
    }
    const orders = await batches(purchaseOrderIds, "compras", (batch) =>
      context.db
        .from("purchase_orders")
        .select("id,supplier_id,purchase_number,purchase_date")
        .eq("organization_id", context.orgId)
        .in("id", batch)
    );
    const recent = orders
      .sort((a, b) => b.purchase_date.localeCompare(a.purchase_date))
      .slice(0, 100);
    const orderIds = recent.map((order) => order.id);
    const direct = await batches(orderIds, "facturas", (batch) =>
      context.db
        .from("supplier_invoices")
        .select(
          "id,purchase_order_id,invoice_type,invoice_number,invoice_date,currency"
        )
        .eq("organization_id", context.orgId)
        .eq("status", "REGISTERED")
        .in("purchase_order_id", batch)
    );
    const links = await batches(orderIds, "facturas vinculadas", (batch) =>
      context.db
        .from("supplier_invoice_purchase_orders")
        .select("purchase_order_id,supplier_invoice_id")
        .eq("organization_id", context.orgId)
        .in("purchase_order_id", batch)
    );
    const linkedInvoices = await batches(
      [...new Set(links.map((link) => link.supplier_invoice_id))],
      "facturas vinculadas",
      (batch) =>
        context.db
          .from("supplier_invoices")
          .select(
            "id,purchase_order_id,invoice_type,invoice_number,invoice_date,currency"
          )
          .eq("organization_id", context.orgId)
          .eq("status", "REGISTERED")
          .in("id", batch)
    );
    const invoiceById = new Map(
      [...direct, ...linkedInvoices].map((invoice) => [invoice.id, invoice])
    );
    return {
      success: true as const,
      lot: {
        id: lot.id,
        name: lot.lot_number,
        quantity,
      },
      source: {
        type: sourceInput.type,
        receiptItemId,
        snapshotId,
        confirmedAt,
        allocations,
      },
      orders: recent.map((order) => ({
        id: order.id,
        label: `${order.purchase_number ?? "Compra"} · ${order.purchase_date}`,
        invoices: [
          ...new Map(
            [
              ...direct.filter(
                (invoice) => invoice.purchase_order_id === order.id
              ),
              ...links
                .filter((link) => link.purchase_order_id === order.id)
                .map((link) => invoiceById.get(link.supplier_invoice_id))
                .filter((invoice) => invoice !== undefined),
            ].map((invoice) => [invoice.id, invoice])
          ).values(),
        ].map((invoice) => ({
          id: invoice.id,
          label: `${invoice.invoice_type} ${invoice.invoice_number} · ${invoice.invoice_date} (${invoice.currency})`,
        })),
      })),
    };
  } catch (error) {
    return failure(error);
  }
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: dispatches to source-specific RPCs after source and permission validation.
export async function confirmKardexLotCostAction(
  orgSlug: string,
  input: unknown
) {
  try {
    const values = z
      .object({
        lotId: uuid,
        sourceType: z.enum(["OPENING", "RECEIPT"]),
        receiptItemId: uuid.nullable().default(null),
        purchaseOrderId: uuid.nullable().default(null),
        invoiceId: uuid,
        net: amount,
        vat: amount,
        internalTax: amount,
        invoiceLine: z.string().trim().max(100).default(""),
        correctionReason: z.string().trim().max(500).default(""),
        expectedConfirmedAt: z.iso
          .datetime({ offset: true })
          .nullable()
          .default(null),
      })
      .parse(input);
    const context = await requireKardexAccess(orgSlug);
    requireEnabled(context);
    if (!canReconcileKardex(context.permissions)) {
      throw new Error("Sin permiso para conciliar compras");
    }
    const { data: lot, error: lotError } = await context.db
      .from("product_lots")
      .select("id,product_id,warehouse_id,quantity_available")
      .eq("organization_id", context.orgId)
      .eq("id", values.lotId)
      .maybeSingle();
    if (
      lotError ||
      !lot ||
      !context.warehouses.some((w) => w.id === lot.warehouse_id)
    ) {
      throw new Error("Sin acceso al lote seleccionado");
    }
    await findVisibleProduct(context, lot.product_id);
    const userDb = await createClient();
    let snapshotId: string | null = null;
    let purchaseOrderId: string | null = values.purchaseOrderId;
    let openingQuantity: number | null = null;
    if (values.sourceType === "RECEIPT") {
      if (!values.receiptItemId) {
        throw new Error("Seleccioná el renglón de recepción");
      }
      const captures = await pages("movimientos del lote", (from, to) =>
        context.db
          .from("kardex_movement_costs")
          .select("*")
          .eq("organization_id", context.orgId)
          .eq("lot_id", values.lotId)
          .order("movement_id")
          .range(from, to)
      );
      if (
        !captures.some(
          (capture) => capture.purchase_receipt_item_id === values.receiptItemId
        )
      ) {
        throw new Error("La recepción no pertenece al lote autorizado");
      }
      const { data: item, error: itemError } = await context.db
        .from("purchase_receipt_items")
        .select("purchase_order_id")
        .eq("organization_id", context.orgId)
        .eq("id", values.receiptItemId)
        .maybeSingle();
      if (itemError || !item) {
        throw new Error("Renglón de recepción no encontrado");
      }
      purchaseOrderId = item.purchase_order_id;
      const { data: snapshot } = await context.db
        .from("lot_purchase_cost_snapshots")
        .select("id")
        .eq("organization_id", context.orgId)
        .eq("purchase_receipt_item_id", values.receiptItemId)
        .maybeSingle();
      snapshotId = snapshot?.id ?? null;
    } else {
      if (values.receiptItemId || !purchaseOrderId) {
        throw new Error("La apertura requiere una compra vinculada");
      }
      const { data: opening } = await context.db
        .from("kardex_openings")
        .select("lot_id,quantity")
        .eq("organization_id", context.orgId)
        .eq("lot_id", values.lotId)
        .maybeSingle();
      if (!opening) {
        throw new Error("El lote no tiene saldo de apertura");
      }
      openingQuantity = opening.quantity;
      const { data: balance } = await context.db
        .from("lot_purchase_cost_balances")
        .select("snapshot_id")
        .eq("lot_id", values.lotId)
        .maybeSingle();
      snapshotId = balance?.snapshot_id ?? null;
    }
    if (snapshotId && !values.invoiceLine) {
      throw new Error("Indicá el renglón de la factura de Consolidado");
    }
    const rpc = userDb.rpc as unknown as (
      name: string,
      args: Record<string, unknown>
    ) => PromiseLike<{ error: { message: string } | null }>;
    let error: { message: string } | null;
    if (snapshotId) {
      ({ error } = await rpc("confirm_lot_purchase_invoice_cost", {
        p_snapshot_id: snapshotId,
        p_supplier_invoice_id: values.invoiceId,
        p_invoice_line_reference: values.invoiceLine,
        p_net_amount: values.net,
        p_vat_amount: values.vat,
        p_internal_tax_amount: values.internalTax,
        p_expected_confirmed_at: values.expectedConfirmedAt ?? undefined,
        p_reason: values.correctionReason || undefined,
      }));
    } else if (values.sourceType === "RECEIPT") {
      ({ error } = await rpc("confirm_kardex_receipt_invoice_cost", {
        p_org_id: context.orgId,
        p_receipt_item_id: values.receiptItemId,
        p_invoice_id: values.invoiceId,
        p_invoice_line_reference: values.invoiceLine,
        p_net: values.net,
        p_vat: values.vat,
        p_internal_tax: values.internalTax,
        p_expected_at: values.expectedConfirmedAt ?? undefined,
        p_reason: values.correctionReason || undefined,
      }));
    } else {
      ({ error } = await rpc("confirm_kardex_opening_invoice_cost", {
        p_org_id: context.orgId,
        p_lot_id: values.lotId,
        p_purchase_order_id: purchaseOrderId,
        p_invoice_id: values.invoiceId,
        p_quantity: openingQuantity,
        p_net: values.net,
        p_vat: values.vat,
        p_internal_tax: values.internalTax,
        p_expected_at: values.expectedConfirmedAt ?? undefined,
        p_reason: values.correctionReason || undefined,
      }));
    }
    if (error) {
      throw new Error(error.message);
    }
    revalidatePath(`/org/${orgSlug}/stock/kardex`);
    return { success: true as const };
  } catch (error) {
    return failure(error);
  }
}
