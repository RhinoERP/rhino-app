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

export async function getKardexInvoiceOptionsAction(
  orgSlug: string,
  rawLotId: unknown
) {
  try {
    const lotId = uuid.parse(rawLotId);
    const context = await requireKardexAccess(orgSlug);
    requireEnabled(context);
    if (
      !context.permissions.some((key) =>
        [
          "organization.admin",
          "purchases.manage",
          "purchases.manage.all",
        ].includes(key)
      )
    ) {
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
    const items = await pages("compras del producto", (from, to) =>
      context.db
        .from("purchase_order_items")
        .select("purchase_order_id")
        .eq("organization_id", context.orgId)
        .eq("product_id", lot.product_id)
        .order("id")
        .range(from, to)
    );
    const purchaseIds = [
      ...new Set(items.map((item) => item.purchase_order_id)),
    ];
    const orders = await batches(purchaseIds, "compras", (batch) =>
      context.db
        .from("purchase_orders")
        .select("id,supplier_id,purchase_number,purchase_date")
        .eq("organization_id", context.orgId)
        .in("id", batch)
    );
    const recent = orders
      .sort((a, b) => b.purchase_date.localeCompare(a.purchase_date))
      .slice(0, 100);
    const { data: balance } = await context.db
      .from("lot_purchase_cost_balances")
      .select("snapshot_id")
      .eq("lot_id", lotId)
      .maybeSingle();
    if (balance) {
      const { data: snapshot } = await context.db
        .from("lot_purchase_cost_snapshots")
        .select("purchase_receipt_item_id")
        .eq("organization_id", context.orgId)
        .eq("id", balance.snapshot_id)
        .maybeSingle();
      if (snapshot) {
        const { data: receiptItem } = await context.db
          .from("purchase_receipt_items")
          .select("purchase_order_id")
          .eq("organization_id", context.orgId)
          .eq("id", snapshot.purchase_receipt_item_id)
          .maybeSingle();
        const original = orders.find(
          (order) => order.id === receiptItem?.purchase_order_id
        );
        if (original && !recent.some((order) => order.id === original.id)) {
          recent.unshift(original);
        }
      }
    }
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
        quantity: lot.quantity_available,
      },
      orders: recent.map((order) => ({
        id: order.id,
        label: `${order.purchase_number ?? "Compra"} · ${order.purchase_date}`,
        invoices: [
          ...direct.filter((invoice) => invoice.purchase_order_id === order.id),
          ...links
            .filter((link) => link.purchase_order_id === order.id)
            .map((link) => invoiceById.get(link.supplier_invoice_id))
            .filter((invoice) => invoice !== undefined),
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

export async function confirmKardexLotCostAction(
  orgSlug: string,
  input: unknown
) {
  try {
    const values = z
      .object({
        lotId: uuid,
        purchaseOrderId: uuid,
        invoiceId: uuid,
        receivedQuantity: z.number().finite().positive(),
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
    if (
      !context.permissions.some((key) =>
        [
          "organization.admin",
          "purchases.manage",
          "purchases.manage.all",
        ].includes(key)
      )
    ) {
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
    const { data: balance, error: balanceError } = await context.db
      .from("lot_purchase_cost_balances")
      .select("snapshot_id")
      .eq("lot_id", values.lotId)
      .maybeSingle();
    if (balanceError) {
      throw new Error(balanceError.message);
    }
    if (balance && !values.invoiceLine) {
      throw new Error(
        "Indicá el renglón de la factura para este lote del Consolidado"
      );
    }
    const userDb = await createClient();
    const { error } = balance
      ? await userDb.rpc("confirm_lot_purchase_invoice_cost", {
          p_snapshot_id: balance.snapshot_id,
          p_supplier_invoice_id: values.invoiceId,
          p_invoice_line_reference: values.invoiceLine,
          p_net_amount: values.net,
          p_vat_amount: values.vat,
          p_internal_tax_amount: values.internalTax,
          p_expected_confirmed_at: values.expectedConfirmedAt ?? undefined,
          p_reason: values.correctionReason || undefined,
        })
      : await userDb.rpc("confirm_kardex_invoice_cost", {
          p_org_id: context.orgId,
          p_lot_id: values.lotId,
          p_purchase_order_id: values.purchaseOrderId,
          p_invoice_id: values.invoiceId,
          p_quantity: values.receivedQuantity,
          p_net: values.net,
          p_vat: values.vat,
          p_internal_tax: values.internalTax,
          p_expected_at: values.expectedConfirmedAt ?? undefined,
          p_reason: values.correctionReason || undefined,
        });
    if (error) {
      throw new Error(error.message);
    }
    revalidatePath(`/org/${orgSlug}/stock/kardex`);
    return { success: true as const };
  } catch (error) {
    return failure(error);
  }
}
