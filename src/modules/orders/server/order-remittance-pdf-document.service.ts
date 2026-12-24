import "server-only";

import { truncateMoney, truncateToDecimals } from "@/lib/decimal";
import { computeLineGross } from "@/lib/line-values";
import { createClient } from "@/lib/supabase/server";
import { renderHtmlToPdfBuffer } from "@/modules/arca/server/html-to-pdf.service";
import { getOrganizationSettings } from "@/modules/organizations/actions/get-organization-settings.action";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { getRemittanceFinalVisibility } from "@/modules/organizations/types/organization-settings";
import { isOrganizationModuleEnabled } from "@/modules/organizations/utils/module-flags";
import {
  generateRemittanceHTML,
  type RemittanceData,
} from "@/modules/sales/service/remittance-generator.service";
import {
  isSafeDcOrganization,
  type RemittanceOrganization,
} from "@/modules/sales/service/safe-dc-remittance";
import type { Database } from "@/types/supabase";
import {
  findSavedRemittance,
  savedRemittanceData,
} from "./order-remittance-documents.service";
import {
  resolveOrderAuthorizedInvoiceNumber,
  resolveOrderSaleReference,
} from "./order-remittance-invoice.service";

type OrderRemittancePdfDocument = {
  documentId?: string;
  filename: string;
  content: Buffer;
  html: string;
};

export type OrderRemittanceData = {
  organization: RemittanceOrganization;
  documentId?: string;
  remittance: RemittanceData;
  orderNumber: string | number;
  carrierName: string | null;
};

type SaleItemPrices = Pick<
  Database["public"]["Tables"]["sales_order_items"]["Row"],
  | "quote_item_id"
  | "description"
  | "quantity"
  | "unit_quantity"
  | "unit_price"
  | "discount_percentage"
>;

const remittanceItemsSelect = `
  id,
  quote_id,
  quote:quotes!inner(organization_id),
  assigned_order_id,
  description,
  quantity,
  unit_price,
  subtotal,
  discount_percentage,
  product_id,
  product_variant_id,
  product_variants!left(talle, color),
  products!left(name, sku, brand, unit_of_measure),
  quote_item_extras(description, price)
`;

export function groupOrderRemittanceItems(
  rows: Array<{
    source: {
      id: string;
      product_id: string | null;
      product_variant_id: string | null;
    };
    item: RemittanceData["items"][number];
  }>
): RemittanceData["items"] {
  const grouped = new Map<string, RemittanceData["items"][number]>();

  for (const { source, item } of rows) {
    // The sale's weight can represent the entire unsplit line. Without a
    // per-child weight allocation, merging weighted lines would be misleading.
    const key =
      source.product_id && item.weightQuantity == null
        ? JSON.stringify([
            source.product_id,
            source.product_variant_id,
            item.sku,
            item.name,
            item.brand ?? null,
            item.variantName ?? null,
            item.unitOfMeasure,
            item.unitPrice,
            item.discountPercentage ?? 0,
            [...(item.extras ?? [])]
              .map((extra) => [extra.description, extra.unitPrice])
              .sort(([descriptionA, priceA], [descriptionB, priceB]) =>
                JSON.stringify([descriptionA, priceA]).localeCompare(
                  JSON.stringify([descriptionB, priceB])
                )
              ),
          ])
        : JSON.stringify(["single", source.id]);
    const existing = grouped.get(key);
    if (existing) {
      existing.quantity += item.quantity;
      existing.subtotal = truncateToDecimals(
        existing.subtotal + item.subtotal,
        6
      );
    } else {
      grouped.set(key, { ...item });
    }
  }

  return [...grouped.values()];
}

function assertRemittanceQuery(error: { message: string } | null) {
  if (error) {
    throw new Error(
      `No se pudieron obtener los datos del remito: ${error.message}`
    );
  }
}

export async function fetchOrderRemittanceRows(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string,
  childOrderIds: string[],
  quoteId?: string
) {
  const query = supabase
    .from("quote_items")
    .select(remittanceItemsSelect)
    .in("assigned_order_id", childOrderIds)
    .eq("quote.organization_id", organizationId);

  const itemsResult = await query;
  assertRemittanceQuery(itemsResult.error);
  let quoteItems = itemsResult.data;

  // A standalone order owns both explicitly assigned and unassigned quote
  // items. Preparation validates that the order has no children before using it.
  if (quoteId) {
    const fallbackResult = await supabase
      .from("quote_items")
      .select(remittanceItemsSelect)
      .eq("quote_id", quoteId)
      .eq("quote.organization_id", organizationId)
      .is("assigned_order_id", null);
    assertRemittanceQuery(fallbackResult.error);
    quoteItems = [...(quoteItems ?? []), ...(fallbackResult.data ?? [])];
  }

  const quoteIds = (quoteItems ?? []).map((item) => item.id);

  const saleByQuoteId = new Map<string, SaleItemPrices>();
  if (quoteIds.length > 0) {
    const { data: saleItems, error: saleItemsError } = await supabase
      .from("sales_order_items")
      .select(
        "quote_item_id, description, quantity, unit_quantity, unit_price, discount_percentage"
      )
      .eq("organization_id", organizationId)
      .in("quote_item_id", quoteIds);

    assertRemittanceQuery(saleItemsError);

    for (const saleItem of saleItems ?? []) {
      if (
        saleItem.quote_item_id &&
        !saleByQuoteId.has(saleItem.quote_item_id)
      ) {
        saleByQuoteId.set(saleItem.quote_item_id, saleItem);
      }
    }
  }

  const rows = (quoteItems ?? []).map((item) => {
    const saleItem = saleByQuoteId.get(item.id);
    const unitPrice = saleItem?.unit_price ?? item.unit_price;
    // The sale keeps the original commercial quantity; a quote item may have
    // been split across child orders, so only its assigned quantity is shipped.
    const quantity = item.quantity;
    const description = saleItem?.description ?? item.description;
    const extras = (item.quote_item_extras ?? []).map((extra) => ({
      description: extra.description,
      unitPrice: Number(extra.price ?? 0),
    }));

    return {
      source: item,
      commercialQuantity: saleItem?.quantity ?? null,
      item: {
        sku: item.products?.sku ?? "",
        name: item.products?.name ?? description ?? "Producto",
        brand: item.products?.brand ?? undefined,
        variantName: item.product_variants
          ? [item.product_variants.talle, item.product_variants.color]
              .filter(Boolean)
              .join(" · ") || undefined
          : undefined,
        quantity,
        unitOfMeasure: item.products?.unit_of_measure ?? "UN",
        weightQuantity: saleItem?.unit_quantity ?? undefined,
        unitPrice,
        subtotal: computeLineGross(
          unitPrice,
          quantity,
          item.quote_item_extras ?? undefined
        ),
        discountPercentage:
          saleItem?.discount_percentage ??
          item.discount_percentage ??
          undefined,
        extras,
      },
    };
  });

  return rows;
}

async function fetchOrderItems(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string,
  childOrderIds: string[],
  quoteId?: string
): Promise<RemittanceData["items"]> {
  return groupOrderRemittanceItems(
    await fetchOrderRemittanceRows(
      supabase,
      organizationId,
      childOrderIds,
      quoteId
    )
  );
}

type CustomerRow = Pick<
  Database["public"]["Tables"]["customers"]["Row"],
  | "business_name"
  | "fantasy_name"
  | "cuit"
  | "phone"
  | "email"
  | "address"
  | "city"
  | "tax_condition"
>;

async function fetchCustomer(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string,
  customerId: string
): Promise<CustomerRow> {
  const { data: customer } = await supabase
    .from("customers")
    .select(
      "business_name, fantasy_name, cuit, phone, email, address, city, tax_condition"
    )
    .eq("organization_id", organizationId)
    .eq("id", customerId)
    .single();

  if (!customer) {
    throw new Error("Cliente no encontrado");
  }

  return customer;
}

function computeOrderTotals(items: RemittanceData["items"]) {
  const subtotal = truncateMoney(
    items.reduce((sum, item) => sum + item.subtotal, 0)
  );
  const discountTotal = truncateMoney(
    items.reduce(
      (sum, item) =>
        sum +
        (item.discountPercentage
          ? (item.subtotal * item.discountPercentage) / 100
          : 0),
      0
    )
  );
  return {
    subtotal,
    discountTotal,
    total: truncateMoney(Math.max(0, subtotal - discountTotal)),
  };
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: assembles remittance data from order, customer, invoice, carrier, and organization sources
export async function getOrderRemittanceData(params: {
  orgSlug: string;
  childOrderIds: string[];
  remitoNumber: string;
}): Promise<OrderRemittanceData> {
  const saved = await findSavedRemittance(
    params.orgSlug,
    params.childOrderIds,
    params.remitoNumber
  );
  const organization = await getOrganizationBySlug(params.orgSlug);
  if (!organization) {
    throw new Error("Organización no encontrada.");
  }
  if (saved) {
    return { ...savedRemittanceData(saved), organization };
  }
  const supabase = await createClient();
  const ids = [...new Set(params.childOrderIds)];

  const { data: ordersData, error: ordersError } = await supabase
    .from("orders")
    .select(
      "id, order_number, observations, quote_id, sales_order_id, parent_order_id, quotes!inner(customer_id, created_by, currency, organization_id)"
    )
    .eq("organization_id", organization.id)
    .eq("quotes.organization_id", organization.id)
    .in("id", ids);

  const orderData = (ordersData ?? [])[0];
  if (
    ordersError ||
    !orderData ||
    ordersData?.length !== ids.length ||
    ordersData.some((order) => order.quote_id !== orderData.quote_id)
  ) {
    throw new Error(
      "Los pedidos no pertenecen al mismo presupuesto de esta organización."
    );
  }

  const [orgSettingsResult, items] = await Promise.all([
    getOrganizationSettings(params.orgSlug),
    fetchOrderItems(
      supabase,
      organization.id,
      params.childOrderIds,
      ids.length === 1 && !orderData.parent_order_id
        ? orderData.quote_id
        : undefined
    ),
  ]);
  const saleId = await resolveOrderSaleReference(
    supabase,
    organization.id,
    orderData
  );

  const [customer, invoiceNumber, carrierResult] = await Promise.all([
    fetchCustomer(supabase, organization.id, orderData.quotes.customer_id),
    resolveOrderAuthorizedInvoiceNumber(supabase, organization.id, {
      ...orderData,
      sales_order_id: saleId,
    }),
    saleId
      ? supabase
          .from("sales_orders")
          .select("carrier:carriers(name, organization_id)")
          .eq("organization_id", organization.id)
          .eq("id", saleId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  assertRemittanceQuery(carrierResult.error);

  const singlePageDuplicate =
    orgSettingsResult.success && orgSettingsResult.data
      ? orgSettingsResult.data.remittance_single_page_duplicate
      : false;
  const finalRemittanceVisibility =
    orgSettingsResult.success && orgSettingsResult.data
      ? getRemittanceFinalVisibility(orgSettingsResult.data)
      : undefined;

  const { subtotal, discountTotal, total } = computeOrderTotals(items);

  const address =
    [customer.address, customer.city].filter(Boolean).join(", ") || undefined;

  const remittance: RemittanceData = {
    type: "REMITO_FINAL",
    documentNumber: params.remitoNumber,
    invoiceNumber,
    currency: orderData.quotes.currency ?? "ARS",
    date: new Date().toISOString().split("T")[0],
    issuer: {
      businessName: organization?.name ?? "Empresa",
      cuit: organization?.cuit ?? undefined,
      legalAddress: undefined,
      logoUrl: organization?.logo_url ?? undefined,
    },
    customer: {
      businessName: customer.business_name,
      fantasyName: customer.fantasy_name ?? undefined,
      cuit: customer.cuit ?? undefined,
      phone: customer.phone ?? undefined,
      address,
      taxCondition: customer.tax_condition ?? undefined,
    },
    seller: { name: "Sin asignar" },
    items,
    subtotal,
    taxesTotal: 0,
    discountTotal,
    total,
    observations: orderData.observations ?? null,
    singlePageDuplicate,
    showProductBrand:
      organization != null &&
      isOrganizationModuleEnabled(organization, "production"),
    finalRemittanceVisibility,
  };

  const carrier = carrierResult.data?.carrier;
  const carrierRow = Array.isArray(carrier) ? carrier[0] : carrier;
  const carrierName =
    carrierRow?.organization_id === organization.id ? carrierRow.name : null;

  if (isSafeDcOrganization(organization) && params.remitoNumber.trim()) {
    const { data: event, error } = await supabase
      .from("order_dispatch_events")
      .select("package_count, declared_value, dispatched_at")
      .eq("order_id", orderData.id)
      .eq("remito_number", params.remitoNumber)
      .maybeSingle();
    if (error) {
      throw new Error("No se pudieron consultar los datos del despacho.");
    }
    remittance.packageCount = event?.package_count;
    remittance.declaredValue = event?.declared_value;
    if (event?.dispatched_at) {
      remittance.date = new Intl.DateTimeFormat("sv-SE", {
        timeZone: "America/Argentina/Buenos_Aires",
      }).format(new Date(event.dispatched_at));
    }
  }

  return {
    organization,
    remittance: { ...remittance, carrierName },
    orderNumber: orderData.order_number ?? "sin-numero",
    carrierName,
  };
}

export async function generateOrderRemittancePdfDocument(params: {
  orgSlug: string;
  childOrderIds: string[];
  remitoNumber: string;
}): Promise<OrderRemittancePdfDocument> {
  const { remittance, orderNumber, documentId, organization } =
    await getOrderRemittanceData(params);
  const html = generateRemittanceHTML(remittance, organization);
  const content = await renderHtmlToPdfBuffer(html);
  const legacyFilename =
    params.childOrderIds.length === 1
      ? `Remito_${orderNumber}.pdf`
      : `Remito_${params.remitoNumber}.pdf`;
  const filename = documentId ? `Remito_${documentId}.pdf` : legacyFilename;

  return { filename, content, html, documentId };
}

export async function resolveRemittanceOrderIds(
  childOrderId: string,
  remitoNumber: string,
  orgSlug: string
): Promise<string[]> {
  const document = await findSavedRemittance(
    orgSlug,
    [childOrderId],
    remitoNumber
  );
  if (document) {
    return [
      ...new Set(
        document.lines.flatMap((line) =>
          line.sources.map((source) => source.order_id)
        )
      ),
    ];
  }
  const supabase = await createClient();
  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) {
    throw new Error("Organización no encontrada.");
  }
  const order = await supabase
    .from("orders")
    .select("id")
    .eq("organization_id", organization.id)
    .eq("id", childOrderId)
    .single();
  if (order.error || !order.data) {
    throw new Error("El pedido no pertenece a esta organización.");
  }

  const { data: event, error: eventError } = await supabase
    .from("order_dispatch_events")
    .select("dispatch_group_id, order:orders!inner(organization_id)")
    .eq("order.organization_id", organization.id)
    .eq("order_id", childOrderId)
    .eq("remito_number", remitoNumber)
    .maybeSingle();
  assertRemittanceQuery(eventError);

  if (!event?.dispatch_group_id) {
    return [childOrderId];
  }

  const { data: groupEvents, error: groupError } = await supabase
    .from("order_dispatch_events")
    .select("order_id, order:orders!inner(organization_id)")
    .eq("order.organization_id", organization.id)
    .eq("dispatch_group_id", event.dispatch_group_id);
  assertRemittanceQuery(groupError);

  const ids = [...new Set((groupEvents ?? []).map((e) => e.order_id))];
  return ids.length > 0 ? ids : [childOrderId];
}
