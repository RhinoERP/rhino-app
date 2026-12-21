import {
  type AccountingPaymentMethodInput,
  buildCobro,
} from "@/lib/accounting-client";
import { truncateMoney } from "@/lib/decimal";
import { createClient } from "@/lib/supabase/server";
import type { AnyEvento } from "@/modules/accounting/types";
import { isCheckPaymentMethod } from "@/modules/collections/utils/check-payment-method";
import { generateCommissions } from "@/modules/commissions/service/commissions-generation.service";
import type { GroupAccount } from "@/modules/customers/utils/customer-group-finances";
import { getOrganizationMembersWithUsersAdmin } from "@/modules/organizations/service/members.service";
import { getOrgSettings } from "@/modules/organizations/service/org-settings.service";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { isPosCashPaymentMethod } from "@/modules/pos/utils/payment-method";
import type { Database } from "@/types/supabase";
import type {
  BulkPaymentDistribution,
  BulkPaymentInput,
  BulkPaymentPreviewResponse,
  BulkPaymentResult,
  CollectionAccountStatus,
  CollectionExportItem,
  CreditBreakdownEntry,
  CustomerCredit,
  DirectSalesCollectionsMetrics,
  PaginatedResult,
  PayableAccount,
  PayablesMetrics,
  PayablesPaginatedParams,
  ReceivableAccount,
  ReceivablesMetrics,
  ReceivablesPaginatedParams,
} from "../types";
import { parsePayableInvoiceOrders } from "../utils/payable-reference";
import { suppliersFromSaleItems } from "../utils/receivable-suppliers";
import {
  allocateBulkWithholdings,
  readWithholdings,
  withholdingsSchema,
  withholdingTotal,
} from "../utils/withholdings";
import { getPayableInvoiceDocuments } from "./payable-documents.service";

type ReceivableRow = Database["public"]["Tables"]["accounts_receivable"]["Row"];

type ReceivableWithRelations = ReceivableRow & {
  manual_fiscal_invoice_id?: string | null;
  is_collection_deferred?: boolean | null;
  customer:
    | {
        id?: string | null;
        business_name?: string | null;
        fantasy_name?: string | null;
        city?: string | null;
      }
    | Array<{
        id?: string | null;
        business_name?: string | null;
        fantasy_name?: string | null;
        city?: string | null;
      }>
    | null;
  sale:
    | {
        status?: Database["public"]["Enums"]["order_status"] | null;
        user_id?: string | null;
        supplier_id?: string | null;
        invoice_number?: string | null;
        sale_date?: string | null;
        dispatched_at?: string | null;
        sale_number?: number | null;
        sub_total?: number | null;
        global_discount_amount?: number | null;
        remittance_number?: string | null;
        document_type?: string | null;
        items?: SaleItemRaw[] | null;
      }
    | Array<{
        status?: Database["public"]["Enums"]["order_status"] | null;
        user_id?: string | null;
        supplier_id?: string | null;
        invoice_number?: string | null;
        sale_date?: string | null;
        dispatched_at?: string | null;
        sale_number?: number | null;
        sub_total?: number | null;
        global_discount_amount?: number | null;
        remittance_number?: string | null;
        document_type?: string | null;
        items?: SaleItemRaw[] | null;
      }>
    | null;
  manual_invoice:
    | {
        invoice_number?: string | null;
        issue_date?: string | null;
        sub_total?: number | null;
        created_by?: string | null;
      }
    | Array<{
        invoice_number?: string | null;
        issue_date?: string | null;
        sub_total?: number | null;
        created_by?: string | null;
      }>
    | null;
};

type CollectionsScope = "all" | "own";

type CollectionsAccessContext = {
  scope: CollectionsScope;
  userId: string | null;
};

type CollectionsQueryOptions = {
  accessContext?: CollectionsAccessContext;
};

type ProductWithSupplierRaw = {
  id?: string | null;
  name?: string | null;
  unit_of_measure?: Database["public"]["Enums"]["unit_of_measure_type"] | null;
  supplier_id?: string | null;
  supplier?:
    | {
        id?: string | null;
        name?: string | null;
      }
    | {
        id?: string | null;
        name?: string | null;
      }[]
    | null;
};

type SaleItemRaw = {
  product_name_snapshot?: string | null;
  product_unit_snapshot?: string | null;
  product_supplier_id_snapshot?: string | null;
  quantity?: number | null;
  unit_quantity?: number | null;
  subtotal?: number | null;
  discount_amount?: number | null;
  discount_percentage?: number | null;
  product_id?: string | null;
  product?: ProductWithSupplierRaw | ProductWithSupplierRaw[] | null;
};

type PayableRow = {
  id: string;
  organization_id: string;
  supplier_id: string;
  purchase_order_id: string | null;
  supplier_invoice_id?: string | null;
  invoice?: PayableAccount["invoice"];
  purchaseOrders?: PayableAccount["purchaseOrders"];
  total_amount: number;
  pending_balance: number;
  currency?: string | null;
  due_date: string;
  status?: string | null;
  created_at?: string | null;
};

type PayableWithRelations = PayableRow & {
  supplier:
    | {
        id?: string | null;
        name?: string | null;
      }
    | Array<{
        id?: string | null;
        name?: string | null;
      }>
    | null;
  purchase:
    | {
        purchase_number?: number | null;
        purchase_date?: string | null;
        total_amount?: number | null;
        payable_origin?: "PURCHASE_NOTE" | "SUPPLIER_INVOICE" | null;
        items?: PurchaseItemRaw[] | null;
      }
    | Array<{
        purchase_number?: number | null;
        purchase_date?: string | null;
        total_amount?: number | null;
        payable_origin?: "PURCHASE_NOTE" | "SUPPLIER_INVOICE" | null;
        items?: PurchaseItemRaw[] | null;
      }>
    | null;
};

type PurchaseItemRaw = {
  product_name_snapshot?: string | null;
  product_unit_snapshot?: string | null;
  product_supplier_id_snapshot?: string | null;
  quantity?: number | null;
  unit_quantity?: number | null;
  subtotal?: number | null;
  discount_amount?: number | null;
  discount_precentage?: number | null;
  product_id?: string | null;
  product?: ProductWithSupplierRaw | ProductWithSupplierRaw[] | null;
};
type PayablePaymentRow = {
  account_payable_id: string;
  payment_date: string;
};

const deriveStatus = (
  totalAmount: number,
  pendingBalance: number
): CollectionAccountStatus => {
  if (pendingBalance <= 0) {
    return "PAID";
  }

  if (pendingBalance < totalAmount) {
    return "PARTIAL";
  }

  return "PENDING";
};

const BUENOS_AIRES_TIMEZONE = "America/Argentina/Buenos_Aires";

function getCurrentMonthRangeBuenosAires(): {
  startDate: string;
  endDate: string;
} | null {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUENOS_AIRES_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const parts = formatter.formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);

  if (!(Number.isFinite(year) && Number.isFinite(month))) {
    return null;
  }

  const monthStr = String(month).padStart(2, "0");
  const startDate = `${year}-${monthStr}-01`;
  const endDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const endDate = `${year}-${monthStr}-${String(endDay).padStart(2, "0")}`;

  return { startDate, endDate };
}

function canReadCollectionsMetrics(permissions: string[]): boolean {
  return (
    permissions.includes("organization.admin") ||
    permissions.includes("collections.manage") ||
    permissions.includes("collections.read.all") ||
    permissions.includes("collections.read")
  );
}

function canViewAllCollections(permissions: string[]): boolean {
  return (
    permissions.includes("organization.admin") ||
    permissions.includes("collections.manage") ||
    permissions.includes("collections.read.all")
  );
}

async function resolveCollectionsAccessContext(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orgSlug: string
): Promise<CollectionsAccessContext> {
  const [{ data: authData }, permissionsResult] = await Promise.all([
    supabase.auth.getUser(),
    supabase.rpc("get_user_org_permissions_by_slug", {
      target_org_slug: orgSlug,
    }),
  ]);

  if (permissionsResult.error) {
    console.warn(
      `No se pudieron obtener permisos para cobranzas (fallback a scope propio): ${permissionsResult.error.message}`
    );
  }

  const permissions = permissionsResult.error
    ? []
    : ((permissionsResult.data ?? []) as string[]);

  return {
    scope: canViewAllCollections(permissions) ? "all" : "own",
    userId: authData.user?.id ?? null,
  };
}

function getSaleUserId(sale: ReceivableWithRelations["sale"]): string | null {
  const rawSale = Array.isArray(sale) ? sale[0] : sale;
  if (!rawSale) {
    return null;
  }

  return typeof rawSale.user_id === "string" ? rawSale.user_id : null;
}

function getManualInvoiceUserId(
  invoice: ReceivableWithRelations["manual_invoice"]
): string | null {
  const raw = Array.isArray(invoice) ? invoice[0] : invoice;
  return typeof raw?.created_by === "string" ? raw.created_by : null;
}

function canAccessReceivable(
  receivable: ReceivableWithRelations,
  accessContext: CollectionsAccessContext
): boolean {
  if (accessContext.scope === "all") {
    return true;
  }

  if (!accessContext.userId) {
    return false;
  }

  return (
    getSaleUserId(receivable.sale) === accessContext.userId ||
    getManualInvoiceUserId(receivable.manual_invoice) === accessContext.userId
  );
}

async function fetchLastPayablePaymentDates(
  supabase: Awaited<ReturnType<typeof createClient>>,
  payableIds: string[]
): Promise<Map<string, string | null>> {
  const lastPaymentDatesMap = new Map<string, string | null>();

  if (payableIds.length === 0) {
    return lastPaymentDatesMap;
  }

  const { data: paymentsData } = await supabase
    .from("payable_payments" as never)
    .select("account_payable_id, payment_date")
    .in("account_payable_id", payableIds)
    .order("payment_date", { ascending: false });

  const payments = paymentsData as PayablePaymentRow[] | null;

  for (const payment of payments ?? []) {
    const payableId = payment.account_payable_id;
    if (!lastPaymentDatesMap.has(payableId)) {
      lastPaymentDatesMap.set(payableId, payment.payment_date);
    }
  }

  return lastPaymentDatesMap;
}

function getPayableDiscrepancy(params: {
  total: number;
  purchaseTotal: number | null;
}): { hasDiscrepancy: boolean; discrepancyAmount?: number } {
  const { total, purchaseTotal } = params;

  if (purchaseTotal === null || purchaseTotal <= 0) {
    return { hasDiscrepancy: false };
  }

  const discrepancyAmount = truncateMoney(Math.abs(total - purchaseTotal));
  const discrepancyPercent = (discrepancyAmount / purchaseTotal) * 100;

  if (discrepancyPercent <= 1) {
    return { hasDiscrepancy: false };
  }

  return {
    hasDiscrepancy: true,
    discrepancyAmount,
  };
}

function mapPayableAccount(
  row: PayableWithRelations,
  lastPaymentDatesMap: Map<string, string | null>
): PayableAccount {
  const total = truncateMoney(Number(row.total_amount ?? 0));
  const pending = truncateMoney(Math.max(0, Number(row.pending_balance ?? 0)));
  const status = deriveStatus(total, pending);
  const lastPaymentDate = row.id
    ? (lastPaymentDatesMap.get(row.id) ?? null)
    : null;

  const purchase = normalizePurchase(row);
  const purchaseTotal = purchase?.total_amount
    ? truncateMoney(Number(purchase.total_amount))
    : null;
  const discrepancy = getPayableDiscrepancy({
    total,
    purchaseTotal,
  });

  return {
    id: row.id,
    organization_id: row.organization_id,
    supplier_id: row.supplier_id,
    purchase_order_id: row.purchase_order_id,
    supplier_invoice_id: row.supplier_invoice_id,
    invoice: row.invoice,
    purchaseOrders: row.purchaseOrders,
    total_amount: total,
    pending_balance: pending,
    currency: row.currency ?? "ARS",
    due_date: row.due_date,
    status,
    created_at: row.created_at,
    last_payment_date: lastPaymentDate,
    supplier: normalizeSupplier(row),
    purchase,
    payableOrigin: row.supplier_invoice_id
      ? "SUPPLIER_INVOICE"
      : (purchase?.payable_origin ?? "PURCHASE_NOTE"),
    items: normalizePurchaseItems(row),
    type: "payable",
    hasDiscrepancy: discrepancy.hasDiscrepancy,
    discrepancyAmount: discrepancy.discrepancyAmount,
  };
}

function normalizeCustomer(
  receivable: ReceivableWithRelations
): ReceivableAccount["customer"] {
  const rawCustomer = Array.isArray(receivable.customer)
    ? receivable.customer[0]
    : receivable.customer;

  if (rawCustomer && typeof rawCustomer === "object" && "id" in rawCustomer) {
    return {
      id: (rawCustomer.id as string) ?? receivable.customer_id,
      business_name:
        (rawCustomer.business_name as string | null) ?? "Cliente desconocido",
      fantasy_name: (rawCustomer.fantasy_name as string | null) ?? null,
      city: (rawCustomer.city as string | null) ?? null,
    };
  }

  return {
    id: receivable.customer_id,
    business_name: "Cliente desconocido",
    fantasy_name: null,
  };
}

function hasSaleData(raw: unknown): raw is Record<string, unknown> {
  if (!raw || typeof raw !== "object") {
    return false;
  }
  return (
    "invoice_number" in raw ||
    "sale_date" in raw ||
    "dispatched_at" in raw ||
    "sale_number" in raw
  );
}

function normalizeSaleInfo(
  receivable: ReceivableWithRelations
): ReceivableAccount["sale"] {
  const rawSale = Array.isArray(receivable.sale)
    ? receivable.sale[0]
    : receivable.sale;

  if (!hasSaleData(rawSale)) {
    const rawManual = Array.isArray(receivable.manual_invoice)
      ? receivable.manual_invoice[0]
      : receivable.manual_invoice;
    if (!rawManual) {
      return null;
    }
    return {
      invoice_number: rawManual.invoice_number ?? null,
      sale_date: rawManual.issue_date ?? null,
      dispatched_at: null,
      sale_number: null,
      sub_total: normalizeOptionalMoney(rawManual.sub_total),
      global_discount_amount: null,
      remittance_number: "Factura manual",
    };
  }

  return {
    invoice_number: (rawSale.invoice_number as string | null) ?? null,
    sale_date: (rawSale.sale_date as string | null) ?? null,
    dispatched_at: (rawSale.dispatched_at as string | null) ?? null,
    sale_number: normalizeOptionalNumber(
      rawSale.sale_number as number | null | undefined
    ),
    sub_total: normalizeOptionalMoney(
      rawSale.sub_total as number | null | undefined
    ),
    global_discount_amount: normalizeOptionalMoney(
      rawSale.global_discount_amount as number | null | undefined
    ),
    remittance_number: (rawSale.remittance_number as string | null) ?? null,
    document_type: (rawSale.document_type as string | null) ?? null,
  };
}

function isCancelledSale(sale: ReceivableWithRelations["sale"]): boolean {
  const rawSale = Array.isArray(sale) ? sale[0] : sale;
  return rawSale?.status === "CANCELLED";
}

function normalizeSupplierNameFromProduct(
  product: ProductWithSupplierRaw | ProductWithSupplierRaw[] | null | undefined
): string | null {
  const normalizedProduct = Array.isArray(product) ? product[0] : product;

  if (!normalizedProduct) {
    return null;
  }

  const rawSupplier = Array.isArray(normalizedProduct.supplier)
    ? normalizedProduct.supplier[0]
    : normalizedProduct.supplier;

  if (rawSupplier && typeof rawSupplier === "object" && "name" in rawSupplier) {
    return (rawSupplier.name as string | null) ?? null;
  }

  return null;
}

function normalizeOptionalNumber(
  value: number | null | undefined
): number | null {
  if (value === undefined || value === null) {
    return null;
  }

  return Number(value);
}

function normalizeOptionalMoney(
  value: number | null | undefined
): number | null {
  const normalizedValue = normalizeOptionalNumber(value);

  if (normalizedValue === null) {
    return null;
  }

  return truncateMoney(normalizedValue);
}

function normalizeOptionalNonNegativeMoney(
  value: number | null | undefined
): number | null {
  const normalizedValue = normalizeOptionalNumber(value);

  if (normalizedValue === null) {
    return null;
  }

  return truncateMoney(Math.max(0, normalizedValue));
}

function deriveDiscountPercentage(
  item: SaleItemRaw | PurchaseItemRaw
): number | null {
  let rawDiscountPercentage: number | null | undefined = null;

  if ("discount_percentage" in item) {
    rawDiscountPercentage = item.discount_percentage;
  } else if ("discount_precentage" in item) {
    rawDiscountPercentage = item.discount_precentage;
  }

  return normalizeOptionalNumber(rawDiscountPercentage);
}

function deriveSubtotalCrudo(
  subtotal: number | null,
  discountAmount: number | null,
  discountPercentage: number | null
): number | null {
  if (subtotal === null) {
    return null;
  }

  if (discountAmount !== null && Number.isFinite(discountAmount)) {
    return truncateMoney(subtotal + discountAmount);
  }

  const hasValidDiscountPercentage =
    discountPercentage !== null &&
    Number.isFinite(discountPercentage) &&
    discountPercentage > 0 &&
    discountPercentage < 100;

  if (hasValidDiscountPercentage) {
    return truncateMoney(subtotal / (1 - discountPercentage / 100));
  }

  return subtotal;
}

function deriveItemQuantities(item: SaleItemRaw | PurchaseItemRaw): {
  units: number | null;
  kilograms: number | null;
  subtotal: number | null;
  subtotalCrudo: number | null;
} {
  const product = Array.isArray(item.product) ? item.product[0] : item.product;
  const unitOfMeasure =
    product?.unit_of_measure ?? item.product_unit_snapshot ?? "UN";
  const units = normalizeOptionalNumber(item.quantity);
  const kilograms = normalizeOptionalNumber(item.unit_quantity);
  const subtotal = normalizeOptionalMoney(item.subtotal);
  const discountAmount = normalizeOptionalNonNegativeMoney(
    item.discount_amount
  );
  const discountPercentage = deriveDiscountPercentage(item);
  const subtotalCrudo = deriveSubtotalCrudo(
    subtotal,
    discountAmount,
    discountPercentage
  );

  if (unitOfMeasure === "UN" || unitOfMeasure === "CAJA") {
    return {
      units,
      kilograms: null,
      subtotal,
      subtotalCrudo,
    };
  }

  return {
    units,
    kilograms,
    subtotal,
    subtotalCrudo,
  };
}

function mapItemToCollectionItem(
  item: SaleItemRaw | PurchaseItemRaw,
  supplierMap?: Map<string, { id: string; name: string }>
): CollectionExportItem {
  const product = Array.isArray(item.product) ? item.product[0] : item.product;
  const quantities = deriveItemQuantities(item);
  const supplierId =
    product?.supplier_id ?? item.product_supplier_id_snapshot ?? null;
  return {
    productId:
      (item.product_id as string | null) ??
      (product?.id as string | null) ??
      null,
    productName: product?.name ?? item.product_name_snapshot ?? null,
    supplierName:
      normalizeSupplierNameFromProduct(product ?? null) ??
      supplierMap?.get(supplierId ?? "")?.name ??
      null,
    supplierId,
    units: quantities.units,
    kilograms: quantities.kilograms,
    subtotal: quantities.subtotal,
    subtotalCrudo: quantities.subtotalCrudo,
  };
}

function normalizeSaleItems(
  receivable: ReceivableWithRelations
): ReceivableAccount["items"] {
  const rawSale = Array.isArray(receivable.sale)
    ? receivable.sale[0]
    : receivable.sale;
  const rawItems =
    rawSale && typeof rawSale === "object" && "items" in rawSale
      ? (rawSale.items as SaleItemRaw[] | null)
      : null;

  if (!rawItems?.length) {
    return [];
  }

  return rawItems.map((item) => mapItemToCollectionItem(item));
}

function normalizeSupplier(
  payable: PayableWithRelations
): PayableAccount["supplier"] {
  const rawSupplier = Array.isArray(payable.supplier)
    ? payable.supplier[0]
    : payable.supplier;

  const supplierId =
    (rawSupplier?.id as string | undefined) ?? payable.supplier_id ?? "";

  if (
    rawSupplier &&
    typeof rawSupplier === "object" &&
    "name" in rawSupplier &&
    rawSupplier.name
  ) {
    return {
      id: supplierId,
      name: rawSupplier.name as string,
    };
  }

  return {
    id: supplierId,
    name: "Sin asignar",
  };
}

function normalizePurchaseItems(
  payable: PayableWithRelations
): PayableAccount["items"] {
  const rawPurchase = Array.isArray(payable.purchase)
    ? payable.purchase[0]
    : payable.purchase;
  const rawItems =
    rawPurchase && typeof rawPurchase === "object" && "items" in rawPurchase
      ? (rawPurchase.items as PurchaseItemRaw[] | null)
      : null;

  if (!rawItems?.length) {
    return [];
  }

  return rawItems.map((item) => mapItemToCollectionItem(item));
}

function normalizePurchase(
  payable: PayableWithRelations
): PayableAccount["purchase"] {
  const rawPurchase = Array.isArray(payable.purchase)
    ? payable.purchase[0]
    : payable.purchase;

  if (
    rawPurchase &&
    typeof rawPurchase === "object" &&
    ("purchase_number" in rawPurchase || "purchase_date" in rawPurchase)
  ) {
    return {
      purchase_number: (rawPurchase.purchase_number as number | null) ?? null,
      purchase_date: (rawPurchase.purchase_date as string | null) ?? null,
      total_amount:
        rawPurchase.total_amount !== undefined &&
        rawPurchase.total_amount !== null
          ? truncateMoney(Number(rawPurchase.total_amount))
          : null,
    };
  }

  return null;
}

type SellerInfo = { id: string; name?: string | null; email?: string | null };

async function buildSellersByUserId(
  orgSlug: string,
  _accessContext: CollectionsAccessContext
): Promise<Map<string, SellerInfo>> {
  const map = new Map<string, SellerInfo>();
  try {
    const members = await getOrganizationMembersWithUsersAdmin(orgSlug);
    for (const member of members) {
      if (!member.user_id) {
        continue;
      }
      map.set(member.user_id, {
        id: member.user_id,
        name: member.user?.name,
        email: member.user?.email,
      });
    }
  } catch {
    // Non-critical: seller names won't be available
  }
  return map;
}

async function fetchHistoricalSupplierMap(
  supabase: Awaited<ReturnType<typeof createClient>>,
  receivables: ReceivableWithRelations[]
): Promise<Map<string, { id: string; name: string }>> {
  const ids = new Set<string>();

  for (const row of receivables) {
    const rawSale = Array.isArray(row.sale) ? row.sale[0] : row.sale;
    if (rawSale?.supplier_id) {
      ids.add(rawSale.supplier_id);
    }
    const rawItems = rawSale?.items as SaleItemRaw[] | null | undefined;
    if (rawItems?.length) {
      for (const sid of uniqueSupplierIdsFromItems(rawItems)) {
        ids.add(sid);
      }
    }
  }

  const supplierIds = [...ids];
  const supplierMap = new Map<string, { id: string; name: string }>();
  if (supplierIds.length > 0) {
    const { data: supplierData } = await supabase
      .from("suppliers")
      .select("id, name")
      .in("id", supplierIds);
    for (const s of supplierData ?? []) {
      supplierMap.set(s.id, s);
    }
  }
  return supplierMap;
}

type SaleItemWithSaleId = SaleItemRaw & { sales_order_id: string };

type ItemsEnrichmentData = {
  itemsBySaleId: Map<string, SaleItemWithSaleId[]>;
  supplierMap: Map<string, { id: string; name: string }>;
};

function buildItemsEnrichmentData(itemsData: unknown[]): ItemsEnrichmentData {
  const supplierMap = new Map<string, { id: string; name: string }>();
  const itemsBySaleId = new Map<string, SaleItemWithSaleId[]>();

  for (const raw of itemsData as SaleItemWithSaleId[]) {
    const sid = raw.sales_order_id;
    const group = itemsBySaleId.get(sid);
    if (group) {
      group.push(raw);
    } else {
      itemsBySaleId.set(sid, [raw]);
    }

    const product = Array.isArray(raw.product) ? raw.product[0] : raw.product;
    if (product?.supplier_id) {
      const rawSupplier = Array.isArray(product.supplier)
        ? product.supplier[0]
        : product.supplier;
      if (rawSupplier?.id && !supplierMap.has(rawSupplier.id)) {
        supplierMap.set(rawSupplier.id, {
          id: rawSupplier.id,
          name: (rawSupplier.name as string) || "Proveedor",
        });
      }
    }
  }

  return { itemsBySaleId, supplierMap };
}

function uniqueSupplierIdsFromItems(items: SaleItemRaw[]): string[] {
  const ids = new Set<string>();
  for (const item of items) {
    const product = Array.isArray(item.product)
      ? item.product[0]
      : item.product;
    const supplierId =
      product?.supplier_id ?? item.product_supplier_id_snapshot;
    if (supplierId) {
      ids.add(supplierId);
    }
  }
  return [...ids];
}

function deriveSingleSupplierFromItems(
  items: SaleItemRaw[],
  supplierMap: Map<string, { id: string; name: string }>
): { id: string; name: string } | null {
  const supplierIds = uniqueSupplierIdsFromItems(items);
  if (supplierIds.length !== 1) {
    return null;
  }
  const derivedId = supplierIds[0];
  return supplierMap.get(derivedId) ?? { id: derivedId, name: "Proveedor" };
}

function applyItemEnrichment(
  receivable: ReceivableAccount,
  rawItems: SaleItemRaw[],
  supplierMap: Map<string, { id: string; name: string }>
): void {
  if (rawItems.length > 0) {
    receivable.items = rawItems.map((item) =>
      mapItemToCollectionItem(item, supplierMap)
    );
    receivable.suppliers = suppliersFromSaleItems(receivable.items);
  }

  if (!receivable.supplier) {
    receivable.supplier =
      deriveSingleSupplierFromItems(rawItems, supplierMap) ?? undefined;
  }
}

async function enrichReceivablesWithItems(
  supabase: Awaited<ReturnType<typeof createClient>>,
  receivables: ReceivableAccount[]
): Promise<void> {
  const salesOrderIds = [
    ...new Set(receivables.map((r) => r.sales_order_id).filter(Boolean)),
  ];

  if (salesOrderIds.length === 0) {
    return;
  }

  const CHUNK_SIZE = 100;
  const chunks: string[][] = [];
  for (let i = 0; i < salesOrderIds.length; i += CHUNK_SIZE) {
    chunks.push(salesOrderIds.slice(i, i + CHUNK_SIZE));
  }

  const results = await Promise.all(
    chunks.map((chunk) =>
      supabase
        .from("sales_order_items")
        .select(
          `
      sales_order_id,
      quantity,
      unit_quantity,
      subtotal,
      discount_amount,
      discount_percentage,
      product_id,
      product_name_snapshot,
      product_unit_snapshot,
      product_supplier_id_snapshot,
      product:products(
        id,
        name,
        unit_of_measure,
        supplier_id,
        supplier:suppliers(id, name)
      )
    `
        )
        .in("sales_order_id", chunk)
    )
  );

  const itemsData = results.flatMap((r) => r.data ?? []);
  const firstError = results.find((r) => r.error);
  if (firstError?.error) {
    throw new Error(
      `Error obteniendo items de ventas: ${firstError.error.message}`
    );
  }

  if (!itemsData?.length) {
    return;
  }

  const { itemsBySaleId, supplierMap } = buildItemsEnrichmentData(itemsData);
  const missingSupplierIds = [
    ...new Set(
      (itemsData as SaleItemRaw[])
        .map((item) => item.product_supplier_id_snapshot)
        .filter(
          (id): id is string => typeof id === "string" && !supplierMap.has(id)
        )
    ),
  ];
  if (missingSupplierIds.length) {
    const { data: suppliers, error: suppliersError } = await supabase
      .from("suppliers")
      .select("id, name")
      .in("id", missingSupplierIds);
    if (suppliersError) {
      throw new Error(
        `Error obteniendo proveedores: ${suppliersError.message}`
      );
    }
    for (const supplier of suppliers ?? []) {
      supplierMap.set(supplier.id, supplier);
    }
  }

  for (const receivable of receivables) {
    const rawItems = itemsBySaleId.get(receivable.sales_order_id) ?? [];
    applyItemEnrichment(receivable, rawItems, supplierMap);
  }
}

async function enrichSalesAdvanceLabels(
  supabase: Awaited<ReturnType<typeof createClient>>,
  receivables: ReceivableAccount[]
): Promise<void> {
  const ids = receivables.map((receivable) => receivable.id);
  if (!ids.length) {
    return;
  }
  // The migration that creates sales_advances is newer than generated types.
  // biome-ignore lint/suspicious/noExplicitAny: temporary until database types are regenerated.
  const { data } = await (supabase.from("sales_advances" as never) as any)
    .select("advance_receivable_id, percentage_snapshot, final_sales_order_id")
    .in("advance_receivable_id", ids);
  if (!data?.length) {
    return;
  }
  const finalSaleIds = data.map(
    (row: { final_sales_order_id: string }) => row.final_sales_order_id
  );
  const { data: finalSales } = await supabase
    .from("sales_orders")
    .select("id, sale_number")
    .in("id", finalSaleIds);
  const saleNumbers = new Map(
    (finalSales ?? []).map((sale) => [sale.id, sale.sale_number])
  );
  type AdvanceReceivableLabel = {
    advance_receivable_id: string;
    percentage_snapshot: number | null;
    final_sales_order_id: string;
  };
  const advances = new Map<string, AdvanceReceivableLabel>(
    (data as AdvanceReceivableLabel[]).map(
      (row: {
        advance_receivable_id: string;
        percentage_snapshot: number | null;
        final_sales_order_id: string;
      }) => [row.advance_receivable_id, row]
    )
  );
  for (const receivable of receivables) {
    const advance = advances.get(receivable.id);
    if (!advance) {
      continue;
    }
    const saleNumber = saleNumbers.get(advance.final_sales_order_id) ?? "—";
    const percentage = Number(advance.percentage_snapshot ?? 0);
    receivable.collection_label = `Anticipo de venta #${saleNumber} · ${Number(percentage.toFixed(2))}%`;
  }
}

async function fetchLastReceivablePaymentDates(
  supabase: Awaited<ReturnType<typeof createClient>>,
  receivableIds: string[]
): Promise<Map<string, string | null>> {
  const lastPaymentDatesMap = new Map<string, string | null>();
  if (receivableIds.length > 0) {
    const { data: paymentsData } = await supabase
      .from("receivable_payments")
      .select("account_receivable_id, payment_date")
      .in("account_receivable_id", receivableIds)
      .order("payment_date", { ascending: false });
    if (paymentsData) {
      for (const payment of paymentsData) {
        const receivableId = payment.account_receivable_id;
        if (!lastPaymentDatesMap.has(receivableId)) {
          lastPaymentDatesMap.set(receivableId, payment.payment_date);
        }
      }
    }
  }
  return lastPaymentDatesMap;
}

function deriveSupplierFromRawSale(
  rawSale: unknown,
  supplierMap: Map<string, { id: string; name: string }>
): { id: string; name: string } | null {
  const rawItems = (rawSale as Record<string, unknown> | null)?.items as
    | SaleItemRaw[]
    | null
    | undefined;

  if (!rawItems?.length) {
    return null;
  }

  return deriveSingleSupplierFromItems(rawItems, supplierMap);
}

function mapReceivableAccount(
  row: ReceivableWithRelations,
  lastPaymentDatesMap: Map<string, string | null>,
  supplierMap: Map<string, { id: string; name: string }>,
  sellersByUserId: Map<string, SellerInfo>
): ReceivableAccount {
  const total = truncateMoney(Number(row.total_amount ?? 0));
  const pending = truncateMoney(Math.max(0, Number(row.pending_balance ?? 0)));
  const status = deriveStatus(total, pending);
  const lastPaymentDate = row.id
    ? (lastPaymentDatesMap.get(row.id) ?? null)
    : null;
  const saleUserId = getSaleUserId(row.sale);
  const seller = saleUserId
    ? (sellersByUserId.get(saleUserId) ?? { id: saleUserId })
    : null;
  const rawSale = Array.isArray(row.sale) ? row.sale[0] : row.sale;
  let supplier = rawSale?.supplier_id
    ? (supplierMap.get(rawSale.supplier_id) ?? null)
    : null;

  if (!supplier) {
    supplier = deriveSupplierFromRawSale(rawSale, supplierMap);
  }

  const items = normalizeSaleItems(row);

  return {
    id: row.id,
    organization_id: row.organization_id,
    customer_id: row.customer_id,
    // Consumers still use this legacy display identifier. Manual documents use
    // their own id here and expose their invoice metadata through `sale`.
    sales_order_id:
      row.sales_order_id ?? row.manual_fiscal_invoice_id ?? row.id,
    manual_fiscal_invoice_id: row.manual_fiscal_invoice_id ?? null,
    total_amount: total,
    pending_balance: pending,
    currency: row.currency ?? "ARS",
    due_date: row.due_date,
    status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    last_payment_date: lastPaymentDate,
    customer: normalizeCustomer(row),
    sale: normalizeSaleInfo(row),
    seller,
    supplier,
    suppliers: suppliersFromSaleItems(items),
    items,
    type: "receivable",
  };
}

const RECEIVABLES_SELECT = `
  *,
  customer:customers(id, business_name, fantasy_name, city),
  sale:sales_orders(
    status,
    user_id,
    supplier_id,
    invoice_number,
    sale_date,
    dispatched_at,
    sale_number,
    sub_total,
    global_discount_amount,
    remittance_number,
    document_type
  ),
  manual_invoice:manual_fiscal_invoices(invoice_number, issue_date, sub_total, created_by)
`;

type GroupReceivableRow = Pick<
  ReceivableRow,
  | "id"
  | "customer_id"
  | "total_amount"
  | "pending_balance"
  | "currency"
  | "due_date"
> &
  Pick<ReceivableWithRelations, "sale" | "manual_invoice">;

async function fetchGroupReceivableRows(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string,
  customerIds: string[],
  openOnly: boolean
): Promise<GroupReceivableRow[]> {
  const rows: GroupReceivableRow[] = [];
  // PostgREST limita las respuestas; recorrer cada lote evita
  // perder comprobantes cuando una organización tiene muchos clientes.
  const pageSize = 500;
  for (let i = 0; i < customerIds.length; i += 100) {
    const ids = customerIds.slice(i, i + 100);
    for (let offset = 0; ; offset += pageSize) {
      let query = supabase
        .from("accounts_receivable")
        .select(
          `id, customer_id, total_amount, pending_balance, currency, due_date,
           sale:sales_orders(status, user_id, invoice_number, sale_number),
           manual_invoice:manual_fiscal_invoices(created_by)`
        )
        .eq("organization_id", organizationId)
        .eq("is_collection_deferred" as never, false)
        .in("customer_id", ids)
        .order("due_date", { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (openOnly) {
        query = query.gt("pending_balance", 0);
      }
      const { data, error } = await query;
      if (error) {
        throw new Error(`Error obteniendo cuentas del grupo: ${error.message}`);
      }
      const batch = (data ?? []) as unknown as GroupReceivableRow[];
      rows.push(...batch);
      if (batch.length < pageSize) {
        break;
      }
    }
  }
  return rows;
}

/**
 * Consulta liviana para grupos: preserva el alcance de cobranzas, pero no
 * carga productos, proveedores ni vendedores para toda la organización.
 */
export async function getGroupReceivablesByOrgSlug(
  orgSlug: string,
  customerIds: string[],
  options: { openOnly?: boolean; includeLastPayment?: boolean } = {}
): Promise<GroupAccount[]> {
  if (!customerIds.length) {
    return [];
  }
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }
  const supabase = await createClient();
  const access = await resolveCollectionsAccessContext(supabase, orgSlug);
  if (access.scope === "own" && !access.userId) {
    return [];
  }

  const rows = await fetchGroupReceivableRows(
    supabase,
    org.id,
    customerIds,
    options.openOnly ?? false
  );

  const visible = rows.filter(
    (row) =>
      !isCancelledSale(row.sale) &&
      canAccessReceivable(row as ReceivableWithRelations, access)
  );
  const paymentDates = options.includeLastPayment
    ? await fetchLastReceivablePaymentDates(
        supabase,
        visible.map((row) => row.id)
      )
    : new Map<string, string | null>();
  return visible.map((row) => {
    const sale = Array.isArray(row.sale) ? row.sale[0] : row.sale;
    return {
      id: row.id,
      customerId: row.customer_id,
      currency: row.currency ?? "ARS",
      pendingBalance: truncateMoney(
        Math.max(0, Number(row.pending_balance ?? 0))
      ),
      totalAmount: truncateMoney(Number(row.total_amount ?? 0)),
      invoiceNumber: sale?.invoice_number ?? null,
      saleNumber: sale?.sale_number ?? null,
      dueDate: row.due_date,
      lastPaymentDate: paymentDates.get(row.id) ?? null,
    };
  });
}

export async function getReceivablesByOrgSlug(
  orgSlug: string,
  options: CollectionsQueryOptions = {}
): Promise<ReceivableAccount[]> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();
  const accessContext =
    options.accessContext ??
    (await resolveCollectionsAccessContext(supabase, orgSlug));

  const { data, error } = await supabase
    .from("accounts_receivable")
    .select(RECEIVABLES_SELECT)
    .eq("organization_id", org.id)
    .eq("is_collection_deferred" as never, false)
    .order("due_date", { ascending: true });

  if (error) {
    throw new Error(
      `Error obteniendo cuentas por cobrar: ${error.message ?? "desconocido"}`
    );
  }

  if (!data) {
    return [];
  }

  const validReceivables = (
    data as unknown as ReceivableWithRelations[]
  ).filter(
    (row) =>
      !isCancelledSale(row.sale) && canAccessReceivable(row, accessContext)
  );

  const [supplierMap, sellersByUserId] = await Promise.all([
    fetchHistoricalSupplierMap(supabase, validReceivables),
    buildSellersByUserId(orgSlug, accessContext),
  ]);

  const receivableIds = validReceivables
    .map((row) => row.id)
    .filter((id): id is string => id !== null && id !== undefined);

  const lastPaymentDatesMap = await fetchLastReceivablePaymentDates(
    supabase,
    receivableIds
  );

  const mapped = validReceivables.map((row) =>
    mapReceivableAccount(row, lastPaymentDatesMap, supplierMap, sellersByUserId)
  );

  await enrichReceivablesWithItems(supabase, mapped);
  await enrichSalesAdvanceLabels(supabase, mapped);

  return mapped;
}

type ReceivableExportRow = {
  receivable_id: string;
  sales_order_id: string;
  invoice_number: string | null;
  sale_number: number | null;
  sale_date: string | null;
  dispatched_at: string | null;
  customer_name: string;
  status: CollectionAccountStatus;
  total_amount: number;
  pending_balance: number;
  subtotal: number;
};

function calculateReceivableSubtotal(sale: ReceivableAccount["sale"]): number {
  const base = Number(sale?.sub_total ?? 0);
  const discount = Number(sale?.global_discount_amount ?? 0);
  const safeBase = Number.isFinite(base) ? base : 0;
  const safeDiscount = Number.isFinite(discount) ? discount : 0;

  return truncateMoney(safeBase - safeDiscount);
}

export async function exportReceivablesService(
  orgSlug: string
): Promise<ReceivableExportRow[]> {
  const receivables = await getReceivablesByOrgSlug(orgSlug);

  return receivables.map((receivable) => ({
    receivable_id: receivable.id,
    sales_order_id: receivable.sales_order_id,
    invoice_number: receivable.sale?.invoice_number ?? null,
    sale_number: receivable.sale?.sale_number ?? null,
    sale_date: receivable.sale?.sale_date ?? null,
    dispatched_at: receivable.sale?.dispatched_at ?? null,
    customer_name:
      receivable.customer.fantasy_name ||
      receivable.customer.business_name ||
      "Cliente desconocido",
    status: receivable.status,
    total_amount: truncateMoney(Number(receivable.total_amount ?? 0)),
    pending_balance: truncateMoney(Number(receivable.pending_balance ?? 0)),
    subtotal: calculateReceivableSubtotal(receivable.sale),
  }));
}

const PAYABLES_SELECT = `
  id,
  organization_id,
  supplier_id,
  purchase_order_id,
  supplier_invoice_id,
  total_amount,
  pending_balance,
  currency,
  due_date,
  status,
  created_at,
  supplier:suppliers(id, name),
  purchase:purchase_orders(
    purchase_number,
    purchase_date,
    total_amount,
    payable_origin
  )
`;

export async function getPayablesByOrgSlug(
  orgSlug: string,
  options: CollectionsQueryOptions = {}
): Promise<PayableAccount[]> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();
  const accessContext =
    options.accessContext ??
    (await resolveCollectionsAccessContext(supabase, orgSlug));

  // A scope "own" does not have a meaningful notion for payables, so we hide
  // this dataset unless the role can view all collections.
  if (accessContext.scope !== "all") {
    return [];
  }

  const { data, error } = await supabase
    .from("accounts_payable" as never)
    .select(PAYABLES_SELECT)
    .eq("organization_id", org.id)
    .order("due_date", { ascending: true });

  if (error) {
    throw new Error(
      `Error obteniendo cuentas por pagar: ${error.message ?? "desconocido"}`
    );
  }

  if (!data) {
    return [];
  }

  const payablesData = data as unknown as PayableWithRelations[];
  const documents = await getPayableInvoiceDocuments(
    supabase,
    org.id,
    payablesData.filter((row) => row.supplier_invoice_id).map((row) => row.id)
  );
  const documentsByAP = new Map(
    documents.map((document) => [document.account_payable_id, document])
  );
  for (const row of payablesData) {
    const document = documentsByAP.get(row.id);
    if (document) {
      row.invoice = {
        id: document.supplier_invoice_id,
        invoice_type: document.invoice_type,
        point_of_sale: document.point_of_sale,
        invoice_number: document.invoice_number,
        invoice_date: document.invoice_date,
      };
      row.purchaseOrders = parsePayableInvoiceOrders(document.purchase_orders);
    }
  }
  const payableIds = payablesData
    .map((row) => row.id)
    .filter((id): id is string => id !== null && id !== undefined);

  const lastPaymentDatesMap = await fetchLastPayablePaymentDates(
    supabase,
    payableIds
  );

  return payablesData.map((row) => mapPayableAccount(row, lastPaymentDatesMap));
}

export async function getCollectionsData(orgSlug: string) {
  const supabase = await createClient();
  const accessContext = await resolveCollectionsAccessContext(
    supabase,
    orgSlug
  );

  const [receivables, payables] = await Promise.all([
    getReceivablesByOrgSlug(orgSlug, { accessContext }),
    getPayablesByOrgSlug(orgSlug, { accessContext }),
  ]);

  return { receivables, payables };
}

type DirectSaleMetricsRow = {
  sale_date: string | null;
  total_amount: number | null;
  payments?: Array<{
    amount?: number | null;
    payment_method?: string | null;
  }> | null;
};

export async function getDirectSalesCollectionsMetrics(
  orgSlug: string
): Promise<DirectSalesCollectionsMetrics | null> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();
  const { data: permissionsData, error: permissionsError } = await supabase.rpc(
    "get_user_org_permissions_by_slug",
    {
      target_org_slug: orgSlug,
    }
  );

  if (permissionsError) {
    console.warn(
      `No se pudieron obtener permisos para métricas de venta directa: ${permissionsError.message}`
    );
    return null;
  }

  const permissions = (permissionsData ?? []) as string[];

  if (!canReadCollectionsMetrics(permissions)) {
    return null;
  }

  const range = getCurrentMonthRangeBuenosAires();

  if (!range) {
    return {
      currentMonthSalesCount: 0,
      currentMonthTotalAmount: 0,
      currentMonthAverageTicket: 0,
      currentMonthCashAmount: 0,
    };
  }

  const { data, error } = await supabase
    .from("pos_sales")
    .select(
      `
        sale_date,
        total_amount,
        payments:pos_payments(amount, payment_method)
      `
    )
    .eq("organization_id", org.id)
    .order("sale_date", { ascending: false });

  if (error) {
    throw new Error(
      `No se pudieron obtener métricas de venta directa: ${error.message}`
    );
  }

  const monthlySales = ((data ?? []) as DirectSaleMetricsRow[]).filter(
    (sale) => {
      if (!sale.sale_date) {
        return false;
      }

      const saleDate = sale.sale_date.split("T")[0];
      return saleDate >= range.startDate && saleDate <= range.endDate;
    }
  );

  const currentMonthSalesCount = monthlySales.length;
  const currentMonthTotalAmount = truncateMoney(
    monthlySales.reduce((sum, sale) => sum + Number(sale.total_amount ?? 0), 0)
  );

  const currentMonthAverageTicket =
    currentMonthSalesCount > 0
      ? truncateMoney(currentMonthTotalAmount / currentMonthSalesCount)
      : 0;

  const currentMonthCashAmount = truncateMoney(
    monthlySales.reduce((sum, sale) => {
      const cashForSale = (sale.payments ?? [])
        .filter((payment) =>
          isPosCashPaymentMethod(String(payment.payment_method))
        )
        .reduce((saleSum, payment) => saleSum + Number(payment.amount ?? 0), 0);

      return sum + cashForSale;
    }, 0)
  );

  return {
    currentMonthSalesCount,
    currentMonthTotalAmount,
    currentMonthAverageTicket,
    currentMonthCashAmount,
  };
}

// Helper functions for processBulkPayment
function calculateDistributions(
  pendingAccounts: Array<{
    id: string;
    total_amount: number;
    pending_balance: number;
    due_date: string;
    sale?: {
      invoice_number?: string | null;
      remittance_number?: string | null;
      sale_number?: number | null;
    } | null;
  }>,
  totalAmount: number
) {
  let remainingAmount = truncateMoney(totalAmount);
  const distributions: BulkPaymentDistribution[] = [];
  const accountsToUpdate: Array<{
    id: string;
    newBalance: number;
    newStatus: CollectionAccountStatus;
  }> = [];
  const paymentsToInsert: Array<{
    account_receivable_id: string;
    amount: number;
  }> = [];

  for (const account of pendingAccounts) {
    if (remainingAmount <= 0) {
      break;
    }

    const pendingBalance = truncateMoney(Number(account.pending_balance ?? 0));
    const totalAccountAmount = truncateMoney(Number(account.total_amount ?? 0));
    const appliedAmount = truncateMoney(
      Math.min(remainingAmount, pendingBalance)
    );
    const newBalance = truncateMoney(
      Math.max(0, pendingBalance - appliedAmount)
    );
    const newStatus = deriveStatus(totalAccountAmount, newBalance);

    const sale = Array.isArray(account.sale) ? account.sale[0] : account.sale;

    distributions.push({
      accountId: account.id,
      invoiceNumber: sale?.invoice_number ?? null,
      remittanceNumber: sale?.remittance_number ?? null,
      saleNumber: sale?.sale_number ?? null,
      dueDate: account.due_date,
      totalAmount: totalAccountAmount,
      pendingBalance,
      appliedAmount,
      newBalance,
      newStatus,
    });

    accountsToUpdate.push({
      id: account.id,
      newBalance,
      newStatus,
    });

    paymentsToInsert.push({
      account_receivable_id: account.id,
      amount: appliedAmount,
    });

    remainingAmount = truncateMoney(remainingAmount - appliedAmount);
  }

  return {
    distributions,
    accountsToUpdate,
    paymentsToInsert,
    appliedAmount: truncateMoney(totalAmount - remainingAmount),
    creditBalance: truncateMoney(remainingAmount),
  };
}

function insertBulkPayments(
  supabase: Awaited<ReturnType<typeof createClient>>,
  params: {
    orgId: string;
    paymentsToInsert: Array<{ account_receivable_id: string; amount: number }>;
    paymentMethodValue: Database["public"]["Enums"]["payment_method_type"];
    paymentDateValue: string;
    sanitizedReference: string | null;
    sanitizedNotes: string | null;
  }
) {
  const {
    orgId,
    paymentsToInsert,
    paymentMethodValue,
    paymentDateValue,
    sanitizedReference,
    sanitizedNotes,
  } = params;

  return supabase
    .from("receivable_payments")
    .insert(
      paymentsToInsert.map((p) => ({
        organization_id: orgId,
        account_receivable_id: p.account_receivable_id,
        amount: truncateMoney(p.amount),
        currency: "ARS",
        exchange_rate: null,
        amount_ars: truncateMoney(p.amount),
        payment_method: paymentMethodValue,
        payment_date: paymentDateValue,
        reference_number: sanitizedReference,
        notes: sanitizedNotes,
      }))
    )
    .select("id, account_receivable_id, amount");
}

async function updateReceivablesStatus(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orgId: string,
  accountsToUpdate: Array<{
    id: string;
    newBalance: number;
    newStatus: CollectionAccountStatus;
  }>
) {
  const statusMap: Record<
    CollectionAccountStatus,
    Database["public"]["Enums"]["receivable_status"]
  > = {
    PAID: "PAID",
    PARTIAL: "PARTIALLY_PAID",
    PENDING: "PENDING",
  };

  for (const update of accountsToUpdate) {
    const { error } = await supabase
      .from("accounts_receivable")
      .update({
        pending_balance: truncateMoney(update.newBalance),
        status: statusMap[update.newStatus],
        updated_at: new Date().toISOString(),
      })
      .eq("id", update.id)
      .eq("organization_id", orgId);

    if (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Error al actualizar saldos: ${message}`);
    }
  }
}

async function rollbackBulkPayments(options: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  orgId: string;
  paymentsToInsert: Array<{ account_receivable_id: string; amount: number }>;
  paymentDateValue: string;
  paymentMethodValue: Database["public"]["Enums"]["payment_method_type"];
}) {
  const {
    supabase,
    orgId,
    paymentsToInsert,
    paymentDateValue,
    paymentMethodValue,
  } = options;

  await supabase
    .from("receivable_payments")
    .delete()
    .eq("organization_id", orgId)
    .in(
      "account_receivable_id",
      paymentsToInsert.map((p) => p.account_receivable_id)
    )
    .eq("payment_date", paymentDateValue)
    .eq("payment_method", paymentMethodValue);
}

async function saveCreditBalance(options: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  orgId: string;
  customerId: string;
  creditBalance: number;
  notes: string | null;
  supplierId?: string | null;
}) {
  const { supabase, orgId, customerId, creditBalance, notes, supplierId } =
    options;

  const creditNotes = notes
    ? `Crédito generado por pago masivo. ${notes}`
    : "Crédito generado por pago masivo";

  const { error } = await supabase.from("customer_credits").insert({
    organization_id: orgId,
    customer_id: customerId,
    amount: truncateMoney(creditBalance),
    remaining_amount: truncateMoney(creditBalance),
    currency: "ARS",
    source_payment_id: null,
    notes: creditNotes,
    supplier_id: supplierId ?? null,
  });

  if (error) {
    console.error("Error al guardar crédito:", error);
  }
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: borderline, refactor in follow-up
export async function processBulkPayment(
  input: BulkPaymentInput
): Promise<BulkPaymentResult> {
  const {
    orgSlug,
    customerId,
    totalAmount,
    paymentMethod,
    paymentDate,
    referenceNumber,
    notes,
  } = input;

  const parsed = withholdingsSchema.safeParse(input.withholdings ?? []);
  if (!(parsed.success && Number.isFinite(totalAmount)) || totalAmount < 0) {
    return {
      success: false,
      error: "Retenciones o monto inválidos",
      code: "invalid_amount",
    };
  }
  const withheld = withholdingTotal(parsed.data);
  const normalizedTotalAmount = truncateMoney(totalAmount + withheld);

  if (normalizedTotalAmount <= 0) {
    return {
      success: false,
      error: "El monto debe ser mayor a cero",
      code: "invalid_amount",
    };
  }

  if (isCheckPaymentMethod(paymentMethod)) {
    return {
      success: false,
      error:
        "Las cobranzas masivas no admiten cheques ni e-cheqs. Registrá el cobro individualmente.",
      code: "invalid_payment_method",
    };
  }

  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    return {
      success: false,
      error: "Organización no encontrada",
      code: "organization_not_found",
    };
  }

  const supabase = await createClient();

  // Get pending receivables for customer, ordered by due date (FIFO)
  const { data: pendingAccounts, error: fetchError } = await supabase
    .from("accounts_receivable")
    .select(`
      id,
      sales_order_id,
      total_amount,
      pending_balance,
      due_date,
      currency,
      sale:sales_orders(status, invoice_number, remittance_number, sale_number)
    `)
    .eq("organization_id", org.id)
    .eq("customer_id", customerId)
    .eq("is_collection_deferred" as never, false)
    .in("status", ["PENDING", "PARTIALLY_PAID"])
    .gt("pending_balance", 0)
    .order("due_date", { ascending: true });

  if (fetchError) {
    return {
      success: false,
      error: `Error al obtener cuentas pendientes: ${fetchError.message}`,
    };
  }

  const validPendingAccounts = (pendingAccounts ?? []).filter(
    (account) =>
      !isCancelledSale(account.sale as ReceivableWithRelations["sale"])
  );

  if (validPendingAccounts.length === 0) {
    return {
      success: false,
      error: "No hay cuentas pendientes para este cliente",
      code: "no_pending_accounts",
    };
  }

  const arsAccounts = validPendingAccounts.filter(
    (account) => (account.currency ?? "ARS") === "ARS"
  );
  const excludedUsdCount = validPendingAccounts.length - arsAccounts.length;

  if (arsAccounts.length === 0) {
    return {
      success: false,
      error:
        "Este cliente tiene deudas solo en USD. Usá el pago individual para esas facturas.",
      code: "usd_only",
    };
  }

  // Calculate distribution (FIFO) solo sobre cuentas ARS
  const {
    distributions,
    accountsToUpdate,
    paymentsToInsert,
    appliedAmount,
    creditBalance,
  } = calculateDistributions(arsAccounts, normalizedTotalAmount);

  // Payment method mapping
  const paymentMethodMap: Record<
    string,
    Database["public"]["Enums"]["payment_method_type"] | string
  > = {
    efectivo: "efectivo",
    transferencia: "transferencia",
    cheque: "cheque",
    tarjeta_de_credito: "tarjeta de credito",
    tarjeta_de_debito: "tarjeta de debito",
    deposito: "deposito",
    "e-cheq": "e-cheq",
  };

  const paymentMethodValue = (paymentMethodMap[paymentMethod] ??
    "efectivo") as Database["public"]["Enums"]["payment_method_type"];
  const paymentDateValue =
    paymentDate ?? new Date().toISOString().split("T")[0];
  const sanitizedReference = referenceNumber?.trim() || null;
  const sanitizedNotes = notes?.trim() || null;

  if (withheld > 0) {
    if (creditBalance > 0) {
      return {
        success: false,
        error:
          "El importe recibido y las retenciones superan las deudas pendientes",
        code: "invalid_amount",
      };
    }
    const allocations = allocateBulkWithholdings(
      distributions,
      totalAmount,
      parsed.data
    );
    const settings = await getOrgSettings(orgSlug);
    const { data, error: registrationError } = await supabase.rpc(
      "register_bulk_withholding_payments",
      {
        p_org_id: org.id,
        p_customer_id: customerId,
        p_group_id: input.operationId ?? crypto.randomUUID(),
        p_payments: allocations.map((allocation) => ({
          accountId: allocation.accountId,
          paymentId: crypto.randomUUID(),
          expectedPending: allocation.pendingBalance,
          payment: {
            amount: allocation.cash,
            amount_ars: allocation.cash,
            currency: "ARS",
            exchange_rate: null,
            payment_method: paymentMethodValue,
            payment_date: paymentDateValue,
            reference_number: sanitizedReference,
            notes: sanitizedNotes,
            withholdings: allocation.withholdings,
          },
        })),
      }
    );
    if (registrationError || !Array.isArray(data)) {
      return {
        success: false,
        error:
          registrationError?.message ?? "No se pudo guardar la cobranza masiva",
      };
    }
    const registeredPayments = data as unknown as Array<{
      id: string;
      organization_id: string;
      account_receivable_id: string;
      amount: number;
      payment_method: string;
      payment_date: string;
      reference_number: string | null;
      withholdings: unknown;
    }>;
    if (org.commissions_enabled) {
      try {
        await generateCommissions(
          supabase,
          org.id,
          registeredPayments.map((payment) => ({
            ...payment,
            amount:
              payment.amount +
              withholdingTotal(readWithholdings(payment.withholdings)),
          }))
        );
      } catch (accountingError) {
        console.error(
          "No se pudieron calcular las comisiones de la cobranza masiva",
          accountingError
        );
      }
    }
    const accountingEvents: AnyEvento[] = [];
    if (settings.accounting_integration_enabled) {
      const { confirmAccountingEvent, previewAccountingEvent } = await import(
        "@/lib/accounting-server"
      );
      for (const payment of registeredPayments) {
        const account = arsAccounts.find(
          (candidate) => candidate.id === payment.account_receivable_id
        );
        const event = buildCobro(
          {
            ...payment,
            payment_method: paymentMethodValue.replaceAll(
              " ",
              "_"
            ) as AccountingPaymentMethodInput,
          },
          {
            customer_id: customerId,
            sales_order_id: account?.sales_order_id ?? null,
          },
          { withholdings: readWithholdings(payment.withholdings) }
        );
        try {
          if (
            settings.automatic_accounting_enabled &&
            (await previewAccountingEvent(event)).estadoImputacion ===
              "COMPLETO"
          ) {
            const journalId = await confirmAccountingEvent(event);
            await supabase
              .from("receivable_payments")
              .update({ accounting_journal_entry_id: journalId })
              .eq("id", payment.id)
              .eq("organization_id", org.id);
            continue;
          }
        } catch (accountingError) {
          console.error(
            "No se pudo contabilizar automáticamente la cobranza",
            accountingError
          );
        }
        accountingEvents.push(event);
      }
    }
    return {
      success: true,
      appliedAmount,
      creditBalance: 0,
      affectedAccounts: distributions.length,
      distributions,
      excludedUsdCount,
      accountingEvents,
    };
  }

  // Insert payments
  const { data: insertedPayments, error: paymentsError } =
    await insertBulkPayments(supabase, {
      orgId: org.id,
      paymentsToInsert,
      paymentMethodValue,
      paymentDateValue,
      sanitizedReference,
      sanitizedNotes,
    });

  if (paymentsError) {
    return {
      success: false,
      error: `Error al registrar pagos: ${paymentsError.message}`,
    };
  }

  // Update receivables status and generate commissions
  try {
    await updateReceivablesStatus(supabase, org.id, accountsToUpdate);

    if (
      insertedPayments &&
      insertedPayments.length > 0 &&
      org.commissions_enabled
    ) {
      await generateCommissions(supabase, org.id, insertedPayments);
    }
  } catch (error) {
    // Rollback: delete all inserted payments
    await rollbackBulkPayments({
      supabase,
      orgId: org.id,
      paymentsToInsert,
      paymentDateValue,
      paymentMethodValue,
    });

    const errorMessage =
      error instanceof Error ? error.message : "Error desconocido";
    return {
      success: false,
      error: `Error al actualizar saldos: ${errorMessage}`,
    };
  }

  // If there's a credit balance, store it in customer_credits table
  if (creditBalance > 0) {
    await saveCreditBalance({
      supabase,
      orgId: org.id,
      customerId,
      creditBalance,
      notes: sanitizedNotes,
    });
  }

  return {
    success: true,
    appliedAmount,
    creditBalance,
    affectedAccounts: distributions.length,
    distributions,
    excludedUsdCount: excludedUsdCount > 0 ? excludedUsdCount : undefined,
  };
}

export async function calculateBulkPaymentDistribution(
  orgSlug: string,
  customerId: string,
  totalAmount: number
): Promise<BulkPaymentPreviewResponse> {
  const normalizedTotalAmount = truncateMoney(totalAmount);

  if (normalizedTotalAmount <= 0) {
    return { distributions: [], excludedUsdCount: 0, usdOnly: false };
  }

  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();

  const { data: pendingAccounts, error } = await supabase
    .from("accounts_receivable")
    .select(`
      id,
      sales_order_id,
      total_amount,
      pending_balance,
      due_date,
      currency,
      sale:sales_orders(status, invoice_number, remittance_number, sale_number)
    `)
    .eq("organization_id", org.id)
    .eq("customer_id", customerId)
    .eq("is_collection_deferred" as never, false)
    .in("status", ["PENDING", "PARTIALLY_PAID"])
    .gt("pending_balance", 0)
    .order("due_date", { ascending: true });

  if (error) {
    throw new Error(`Error al obtener cuentas: ${error.message}`);
  }

  const validPendingAccounts = (pendingAccounts ?? []).filter(
    (account) =>
      !isCancelledSale(account.sale as ReceivableWithRelations["sale"])
  );

  if (validPendingAccounts.length === 0) {
    return { distributions: [], excludedUsdCount: 0, usdOnly: false };
  }

  const arsAccounts = validPendingAccounts.filter(
    (account) => (account.currency ?? "ARS") === "ARS"
  );
  const excludedUsdCount = validPendingAccounts.length - arsAccounts.length;
  const usdOnly = arsAccounts.length === 0;

  let remainingAmount = normalizedTotalAmount;
  const distributions: BulkPaymentDistribution[] = [];

  for (const account of arsAccounts) {
    if (remainingAmount <= 0) {
      break;
    }

    const pendingBalance = truncateMoney(Number(account.pending_balance ?? 0));
    const totalAccountAmount = truncateMoney(Number(account.total_amount ?? 0));
    const appliedAmount = truncateMoney(
      Math.min(remainingAmount, pendingBalance)
    );
    const newBalance = truncateMoney(
      Math.max(0, pendingBalance - appliedAmount)
    );
    const newStatus = deriveStatus(totalAccountAmount, newBalance);

    const sale = Array.isArray(account.sale) ? account.sale[0] : account.sale;

    distributions.push({
      accountId: account.id,
      invoiceNumber: sale?.invoice_number ?? null,
      saleNumber: sale?.sale_number ?? null,
      remittanceNumber: sale?.remittance_number ?? null,
      dueDate: account.due_date,
      totalAmount: totalAccountAmount,
      pendingBalance,
      appliedAmount,
      newBalance,
      newStatus,
    });

    remainingAmount = truncateMoney(remainingAmount - appliedAmount);
  }

  return { distributions, excludedUsdCount, usdOnly };
}

/**
 * Get customer credit balance
 */
export async function getCustomerCreditBalance(
  orgSlug: string,
  customerId: string,
  supplierId?: string
): Promise<number> {
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    return 0;
  }

  const supabase = await createClient();

  let query = supabase
    .from("customer_credits")
    .select("remaining_amount")
    .eq("organization_id", org.id)
    .eq("customer_id", customerId)
    .gt("remaining_amount", 0);

  if (supplierId) {
    query = query.eq("supplier_id", supplierId);
  }

  const { data, error } = await query;

  if (error || !data) {
    return 0;
  }

  return data.reduce(
    (sum, credit) =>
      truncateMoney(sum + truncateMoney(Number(credit.remaining_amount))),
    0
  );
}

export type CustomerCreditBreakdown = {
  total: number;
  bySupplier: CreditBreakdownEntry[];
};

export async function getCustomerCreditBreakdown(
  orgSlug: string,
  customerId: string
): Promise<CustomerCreditBreakdown> {
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    return { total: 0, bySupplier: [] };
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("customer_credits")
    .select("remaining_amount, supplier_id, suppliers(name)")
    .eq("organization_id", org.id)
    .eq("customer_id", customerId)
    .gt("remaining_amount", 0);

  if (error || !data) {
    return { total: 0, bySupplier: [] };
  }

  const bySupplierMap = new Map<string, CreditBreakdownEntry>();

  for (const row of data) {
    const supplierId = row.supplier_id as string | null;
    const key = supplierId ?? "__null__";
    const existing = bySupplierMap.get(key);

    const amount = truncateMoney(Number(row.remaining_amount ?? 0));

    if (existing) {
      existing.amount = truncateMoney(existing.amount + amount);
    } else {
      const supplierName =
        (row.suppliers as { name: string } | null)?.name ?? "Sin clasificar";

      bySupplierMap.set(key, {
        supplierId,
        supplierName,
        amount,
      });
    }
  }

  const bySupplier = Array.from(bySupplierMap.values());
  const total = bySupplier.reduce(
    (sum, entry) => truncateMoney(sum + entry.amount),
    0
  );

  return { total, bySupplier };
}

export type CustomerCreditEntry = {
  customerId: string;
  name: string;
  fantasyName: string | null;
  creditBalance: number;
};

/**
 * Derives the supplier associated with a receivable's sale for credit attribution.
 * Returns the supplier ID if all sale items belong to the same supplier, null otherwise.
 */
export async function deriveReceivableCreditSupplier(
  orgSlug: string,
  receivableId: string
): Promise<string | null> {
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    return null;
  }

  const supabase = await createClient();

  const { data: detail } = await supabase
    .from("accounts_receivable")
    .select("sales_order_id")
    .eq("id", receivableId)
    .eq("organization_id", org.id)
    .single();

  if (!detail?.sales_order_id) {
    return null;
  }

  const { data: orderItems } = await supabase
    .from("sales_order_items")
    .select("product_id, product_supplier_id_snapshot")
    .eq("sales_order_id", detail.sales_order_id)
    .not("product_id", "is", null);

  if (!orderItems?.length) {
    return null;
  }

  const supplierIds = new Set<string>();
  for (const item of orderItems as unknown as Array<{
    product_supplier_id_snapshot: string | null;
  }>) {
    if (item.product_supplier_id_snapshot) {
      supplierIds.add(item.product_supplier_id_snapshot);
    }
  }

  return supplierIds.size === 1 ? [...supplierIds][0] : null;
}

type LightReceivableRow = {
  id: string;
  sales_order_id: string | null;
  pending_balance: number;
  total_amount: number;
  currency?: string | null;
  due_date: string;
  created_at: string | null;
  customer: {
    id?: string | null;
    business_name: string | null;
    fantasy_name: string | null;
    city?: string | null;
  } | null;
  sale: {
    status: string | null;
    user_id: string | null;
    invoice_number: string | null;
    remittance_number: string | null;
    dispatched_at: string | null;
  } | null;
  manual_invoice: {
    created_by: string | null;
  } | null;
};

type LightPayableRow = {
  id: string;
  pending_balance: number;
  total_amount: number;
  due_date: string;
  created_at: string | null;
  supplier: { id?: string | null; name: string | null } | null;
};

function sortReceivables(
  rows: LightReceivableRow[],
  sort: { id: string; desc: boolean }[],
  sellersByUserId?: Map<string, SellerInfo>,
  lastPaymentDatesMap?: Map<string, string | null>
): void {
  for (const s of sort) {
    if (!sortWithFn(rows, s)) {
      sortReceivableCustom(rows, s, sellersByUserId, lastPaymentDatesMap);
    }
  }
}

function sortWithFn(
  rows: LightReceivableRow[],
  s: { id: string; desc: boolean }
): boolean {
  const fn = RECEIVABLE_SORT_FNS[s.id];
  if (!fn) {
    return false;
  }
  fn(rows, s.desc);
  return true;
}

function sortReceivableCustom(
  rows: LightReceivableRow[],
  s: { id: string; desc: boolean },
  sellersByUserId?: Map<string, SellerInfo>,
  lastPaymentDatesMap?: Map<string, string | null>
): void {
  if (s.id === "seller" && sellersByUserId) {
    sortBySeller(rows, sellersByUserId, s.desc);
  } else if (s.id === "invoice") {
    sortByDocument(rows, s.desc);
  } else if (s.id === "dispatched_at") {
    sortBySaleField(rows, s.desc, "dispatched_at");
  } else if (s.id === "payment_date" && lastPaymentDatesMap) {
    sortByLastPayment(rows, lastPaymentDatesMap, s.desc);
  } else if (s.id === "city") {
    sortByCity(rows, s.desc);
  }
}

function getSaleObj(r: LightReceivableRow) {
  if (!r.sale) {
    return null;
  }
  const sale = Array.isArray(r.sale) ? r.sale[0] : r.sale;
  return sale as Record<string, string | null | undefined> | null;
}

function sortBySeller(
  rows: LightReceivableRow[],
  sellersByUserId: Map<string, SellerInfo>,
  desc: boolean
) {
  rows.sort((a, b) => {
    const na = sellersByUserId.get(getSaleObj(a)?.user_id ?? "")?.name ?? "";
    const nb = sellersByUserId.get(getSaleObj(b)?.user_id ?? "")?.name ?? "";
    return desc ? nb.localeCompare(na) : na.localeCompare(nb);
  });
}

function sortByDocument(rows: LightReceivableRow[], desc: boolean) {
  const getDocKey = (
    sale: Record<string, string | null | undefined> | null
  ): string => {
    if (!sale) {
      return "";
    }
    if (sale.invoice_number) {
      return `F-${sale.invoice_number}`;
    }
    if (sale.remittance_number) {
      return `R-${sale.remittance_number}`;
    }
    return "";
  };

  rows.sort((a, b) => {
    const va = getDocKey(getSaleObj(a));
    const vb = getDocKey(getSaleObj(b));
    return desc ? vb.localeCompare(va) : va.localeCompare(vb);
  });
}

function sortBySaleField(
  rows: LightReceivableRow[],
  desc: boolean,
  field: string
) {
  rows.sort((a, b) => {
    const va = (getSaleObj(a)?.[field] ?? "") as string;
    const vb = (getSaleObj(b)?.[field] ?? "") as string;
    return desc ? vb.localeCompare(va) : va.localeCompare(vb);
  });
}

function sortByLastPayment(
  rows: LightReceivableRow[],
  lastPaymentDatesMap: Map<string, string | null>,
  desc: boolean
) {
  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: sort callback, refactor in follow-up
  rows.sort((a, b) => {
    const da = lastPaymentDatesMap.get(a.id) ?? null;
    const db = lastPaymentDatesMap.get(b.id) ?? null;
    if (!(da || db)) {
      return 0;
    }
    if (!db) {
      return desc ? -1 : 1;
    }
    if (!da) {
      return desc ? 1 : -1;
    }
    return desc ? db.localeCompare(da) : da.localeCompare(db);
  });
}

function sortByCity(rows: LightReceivableRow[], desc: boolean) {
  rows.sort((a, b) => {
    const ca = (a.customer?.city ?? "").toLowerCase();
    const cb = (b.customer?.city ?? "").toLowerCase();
    return desc ? cb.localeCompare(ca) : ca.localeCompare(cb);
  });
}

const RECEIVABLE_SORT_FNS: Record<
  string,
  (rows: LightReceivableRow[], desc: boolean) => void
> = {
  due_date(rows, desc) {
    rows.sort((a, b) =>
      desc
        ? (b.due_date ?? "").localeCompare(a.due_date ?? "")
        : (a.due_date ?? "").localeCompare(b.due_date ?? "")
    );
  },
  customer(rows, desc) {
    rows.sort((a, b) => {
      const na = (
        a.customer?.fantasy_name ||
        a.customer?.business_name ||
        ""
      ).toLowerCase();
      const nb = (
        b.customer?.fantasy_name ||
        b.customer?.business_name ||
        ""
      ).toLowerCase();
      return desc ? nb.localeCompare(na) : na.localeCompare(nb);
    });
  },
  created_at(rows, desc) {
    rows.sort((a, b) =>
      desc
        ? (b.created_at ?? "").localeCompare(a.created_at ?? "")
        : (a.created_at ?? "").localeCompare(b.created_at ?? "")
    );
  },
  pending_balance(rows, desc) {
    rows.sort((a, b) =>
      desc
        ? b.pending_balance - a.pending_balance
        : a.pending_balance - b.pending_balance
    );
  },
  total_amount(rows, desc) {
    rows.sort((a, b) =>
      desc ? b.total_amount - a.total_amount : a.total_amount - b.total_amount
    );
  },
};

function sortPayables(
  rows: LightPayableRow[],
  sort: { id: string; desc: boolean }[],
  lastPaymentDatesMap?: Map<string, string | null>
): void {
  for (const s of sort) {
    if (s.id === "due_date") {
      rows.sort((a, b) =>
        s.desc
          ? (b.due_date ?? "").localeCompare(a.due_date ?? "")
          : (a.due_date ?? "").localeCompare(b.due_date ?? "")
      );
    } else if (s.id === "supplier") {
      rows.sort((a, b) => {
        const nameA = (a.supplier?.name ?? "").toLowerCase();
        const nameB = (b.supplier?.name ?? "").toLowerCase();
        return s.desc ? nameB.localeCompare(nameA) : nameA.localeCompare(nameB);
      });
    } else if (s.id === "payment_date" && lastPaymentDatesMap) {
      // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: sort callback, refactor in follow-up
      rows.sort((a, b) => {
        const dateA = lastPaymentDatesMap.get(a.id) ?? null;
        const dateB = lastPaymentDatesMap.get(b.id) ?? null;
        if (dateA && dateB) {
          return s.desc
            ? dateB.localeCompare(dateA)
            : dateA.localeCompare(dateB);
        }
        if (!(dateA || dateB)) {
          return 0;
        }
        if (dateA) {
          return s.desc ? 1 : -1;
        }
        return s.desc ? -1 : 1;
      });
    } else if (s.id === "pending_balance" || s.id === "total_amount") {
      rows.sort((a, b) => {
        const valA = a[s.id as keyof LightPayableRow] as number;
        const valB = b[s.id as keyof LightPayableRow] as number;
        return s.desc ? valB - valA : valA - valB;
      });
    } else if (s.id === "created_at") {
      rows.sort((a, b) => {
        const aDate = a.created_at ?? "";
        const bDate = b.created_at ?? "";
        return s.desc ? bDate.localeCompare(aDate) : aDate.localeCompare(bDate);
      });
    }
  }
}

async function enrichReceivablesByIds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ids: string[],
  accessContext: CollectionsAccessContext,
  orgSlug: string
): Promise<ReceivableAccount[]> {
  if (ids.length === 0) {
    return [];
  }

  const { data } = await supabase
    .from("accounts_receivable")
    .select(RECEIVABLES_SELECT)
    .in("id", ids)
    .eq("is_collection_deferred" as never, false);

  if (!data) {
    return [];
  }

  const rows = data as unknown as ReceivableWithRelations[];
  const [supplierMap, sellersByUserId] = await Promise.all([
    fetchHistoricalSupplierMap(supabase, rows),
    buildSellersByUserId(orgSlug, accessContext),
  ]);

  const lastPaymentDatesMap = await fetchLastReceivablePaymentDates(
    supabase,
    ids
  );

  const mapped = rows.map((row) =>
    mapReceivableAccount(row, lastPaymentDatesMap, supplierMap, sellersByUserId)
  );

  await enrichReceivablesWithItems(supabase, mapped);
  await enrichSalesAdvanceLabels(supabase, mapped);

  const idIndex = new Map(ids.map((id, i) => [id, i]));
  mapped.sort((a, b) => (idIndex.get(a.id) ?? 0) - (idIndex.get(b.id) ?? 0));

  return mapped;
}

async function enrichPayablesByIds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ids: string[]
): Promise<PayableAccount[]> {
  if (ids.length === 0) {
    return [];
  }

  const { data } = await supabase
    .from("accounts_payable" as never)
    .select(PAYABLES_SELECT)
    .in("id", ids);

  if (!data) {
    return [];
  }

  const rows = data as unknown as PayableWithRelations[];
  const payableIds = ids;

  const lastPaymentDatesMap = await fetchLastPayablePaymentDates(
    supabase,
    payableIds
  );

  return rows.map((row) => mapPayableAccount(row, lastPaymentDatesMap));
}

function filterByDateField<T extends Record<string, unknown>>(
  visible: T[],
  field: keyof T,
  range?: { from?: string; to?: string }
): T[] {
  if (!(range?.from || range?.to)) {
    return visible;
  }
  return visible.filter((r) => {
    const value = r[field] as string | null | undefined;
    if (!value) {
      return false;
    }
    if (range.from && value < range.from) {
      return false;
    }
    if (range.to && value > range.to) {
      return false;
    }
    return true;
  });
}

function filterByStatus<
  T extends { total_amount: number | null; pending_balance: number | null },
>(visible: T[], statusFilter: string[]): T[] {
  return visible.filter((r) => {
    const total = Number(r.total_amount ?? 0);
    const pending = Number(r.pending_balance ?? 0);
    if (pending <= 0) {
      return statusFilter.includes("PAID");
    }
    if (pending < total) {
      return statusFilter.includes("PARTIAL");
    }
    return statusFilter.includes("PENDING");
  });
}

type ReceivableSearchResult = {
  customerIds: string[];
  sellerUserIds: string[];
};

async function applyReceivableSearch(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orgId: string,
  orgSlug: string,
  search: string
): Promise<ReceivableSearchResult> {
  const term = search.trim();

  const [{ data: matchingCustomers }, { data: members }] = await Promise.all([
    supabase
      .from("customers")
      .select("id")
      .eq("organization_id", orgId)
      .or(`business_name.ilike.%${term}%,fantasy_name.ilike.%${term}%`)
      .limit(200),
    supabase.rpc("get_organization_members_with_users", {
      org_slug_param: orgSlug,
    }),
  ]);

  const termLower = term.toLowerCase();
  const sellerUserIds = (members ?? [])
    .filter((m) => m.full_name?.toLowerCase().includes(termLower))
    .map((m) => m.user_id);

  return {
    customerIds: (matchingCustomers ?? []).map((c) => c.id),
    sellerUserIds,
  };
}

// biome-ignore lint/nursery/useMaxParams: options object approach is planned for follow-up
function filterAndSortLightRows(
  rows: LightReceivableRow[],
  accessContext: CollectionsAccessContext,
  params: ReceivablesPaginatedParams,
  sellersByUserId?: Map<string, SellerInfo>,
  lastPaymentDatesMap?: Map<string, string | null>
): LightReceivableRow[] {
  let visible = rows.filter(
    (r) =>
      !isCancelledSale(r.sale as ReceivableWithRelations["sale"]) &&
      canAccessReceivable(
        r as unknown as ReceivableWithRelations,
        accessContext
      )
  );

  visible = filterByDateField(
    visible,
    "created_at",
    params.createdAt
  ) as typeof visible;
  visible = filterByDateField(
    visible,
    "due_date",
    params.dueDate
  ) as typeof visible;

  if (params.statusFilter && params.statusFilter.length > 0) {
    visible = filterByStatus(visible, params.statusFilter);
  }

  if (params.sort && params.sort.length > 0) {
    sortReceivables(visible, params.sort, sellersByUserId, lastPaymentDatesMap);
  } else {
    const statusRank = (row: LightReceivableRow) =>
      Number(row.pending_balance ?? 0) <= 0 ? 1 : 0;
    visible.sort(
      (a, b) =>
        statusRank(a) - statusRank(b) ||
        (a.due_date ?? "").localeCompare(b.due_date ?? "") ||
        a.id.localeCompare(b.id)
    );
  }

  return visible;
}

async function fetchSaleIdsBySeller(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orgId: string,
  userIds: string[]
): Promise<string[]> {
  const { data: matchingSales } = await supabase
    .from("sales_orders")
    .select("id")
    .in("user_id", userIds)
    .eq("organization_id", orgId);

  return (matchingSales ?? []).map((s) => s.id);
}

/** Match any product supplier on a sale, including sales with mixed suppliers. */
async function fetchSaleIdsByProductSuppliers(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orgId: string,
  saleIds: string[],
  supplierIds: string[]
): Promise<Set<string>> {
  const matched = new Set<string>();
  const chunkSize = 100;
  const batchSize = 500;

  for (let i = 0; i < saleIds.length; i += chunkSize) {
    const chunk = saleIds.slice(i, i + chunkSize);
    const query = supabase
      .from("sales_order_items")
      .select("id, sales_order_id")
      .eq("organization_id", orgId)
      .in("product_supplier_id_snapshot", supplierIds)
      .in("sales_order_id", chunk)
      .order("id");

    for (let from = 0; ; from += batchSize) {
      const { data, error } = await query.range(from, from + batchSize - 1);
      if (error) {
        throw new Error(`No se pudieron filtrar proveedores: ${error.message}`);
      }
      for (const item of data ?? []) {
        matched.add(item.sales_order_id);
      }
      if ((data?.length ?? 0) < batchSize) {
        break;
      }
    }
  }

  return matched;
}

async function fetchDocumentSaleIds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orgId: string,
  search: string
): Promise<string[]> {
  const term = search.trim();
  const filters: string[] = [];

  const searchNum = Number(term);
  if (!Number.isNaN(searchNum) && Number.isFinite(searchNum)) {
    filters.push(`sale_number.eq.${searchNum}`);
  }
  filters.push(`invoice_number.ilike.%${term}%`);
  filters.push(`remittance_number.ilike.%${term}%`);

  const { data: matchingSales } = await supabase
    .from("sales_orders")
    .select("id")
    .eq("organization_id", orgId)
    .or(filters.join(","))
    .limit(200);

  return (matchingSales ?? []).map((s) => s.id);
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: paginated query with search, refactor planned
export async function getReceivablesPaginated(
  orgSlug: string,
  params: ReceivablesPaginatedParams
): Promise<PaginatedResult<ReceivableAccount>> {
  const page = Math.max(1, params.page);
  const pageSize = Math.min(100, Math.max(1, params.pageSize));

  const supabase = await createClient();
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    return {
      data: [],
      totalCount: 0,
      page,
      pageSize,
    };
  }

  const accessContext = await resolveCollectionsAccessContext(
    supabase,
    orgSlug
  );

  let query = supabase.from("accounts_receivable").select(
    `
      id,
      sales_order_id,
      pending_balance,
      total_amount,
      due_date,
      created_at,
      customer:customers(id, business_name, fantasy_name, city),
      sale:sales_orders(status, user_id, invoice_number, remittance_number, dispatched_at, document_type),
      manual_invoice:manual_fiscal_invoices(created_by)
    `
  );

  if (params.search) {
    const { customerIds, sellerUserIds } = await applyReceivableSearch(
      supabase,
      org.id,
      orgSlug,
      params.search
    );

    const orParts: string[] = [];

    if (customerIds.length > 0) {
      orParts.push(`customer_id.in.(${customerIds.join(",")})`);
    }

    if (sellerUserIds.length > 0) {
      const sellerSaleIds = await fetchSaleIdsBySeller(
        supabase,
        org.id,
        sellerUserIds
      );

      if (sellerSaleIds.length > 0) {
        orParts.push(`sales_order_id.in.(${sellerSaleIds.join(",")})`);
      }
    }

    const documentSaleIds = await fetchDocumentSaleIds(
      supabase,
      org.id,
      params.search
    );

    if (documentSaleIds.length > 0) {
      orParts.push(`sales_order_id.in.(${documentSaleIds.join(",")})`);
    }

    if (orParts.length === 0) {
      return { data: [], totalCount: 0, page, pageSize };
    }

    query = query.or(orParts.join(","));
  }

  if (params.customerIds?.length) {
    query = query.in("customer_id", params.customerIds);
  }
  if (params.sellerIds?.length) {
    const sellerSaleIds = await fetchSaleIdsBySeller(
      supabase,
      org.id,
      params.sellerIds
    );

    if (sellerSaleIds.length > 0) {
      query = query.in("sales_order_id", sellerSaleIds);
    } else {
      return { data: [], totalCount: 0, page, pageSize };
    }
  }
  if (params.customerId) {
    query = query.eq("customer_id", params.customerId);
  }
  if (params.accountId) {
    query = query.eq("id", params.accountId);
  }

  query = query
    .eq("organization_id", org.id)
    .eq("is_collection_deferred" as never, false)
    .order("id");

  const lightRows: LightReceivableRow[] = [];
  const batchSize = 500;
  for (let from = 0; ; from += batchSize) {
    const { data: batch, error } = await query.range(
      from,
      from + batchSize - 1
    );
    if (error) {
      throw error;
    }
    lightRows.push(...((batch ?? []) as unknown as LightReceivableRow[]));
    if ((batch?.length ?? 0) < batchSize) {
      break;
    }
  }

  const sellersByUserId = params.sort?.some((s) => s.id === "seller")
    ? await buildSellersByUserId(orgSlug, accessContext)
    : undefined;
  const lastPaymentDatesMap = params.sort?.some((s) => s.id === "payment_date")
    ? await fetchLastReceivablePaymentDates(
        supabase,
        lightRows.map((r) => r.id)
      )
    : undefined;

  const visible = filterAndSortLightRows(
    lightRows,
    accessContext,
    params,
    sellersByUserId,
    lastPaymentDatesMap
  );

  const matchedSaleIds = params.supplierIds?.length
    ? await fetchSaleIdsByProductSuppliers(
        supabase,
        org.id,
        [
          ...new Set(
            visible
              .map((row) => row.sales_order_id)
              .filter((id): id is string => Boolean(id))
          ),
        ],
        params.supplierIds
      )
    : null;
  const filtered = matchedSaleIds
    ? visible.filter(
        (row) => row.sales_order_id && matchedSaleIds.has(row.sales_order_id)
      )
    : visible;

  const totalCount = filtered.length;
  const from = (page - 1) * pageSize;
  const pageIds = filtered.slice(from, from + pageSize).map((r) => r.id);

  const data = await enrichReceivablesByIds(
    supabase,
    pageIds,
    accessContext,
    orgSlug
  );

  return { data, totalCount, page, pageSize };
}

export async function getReceivableSupplierOptions(
  orgId: string
): Promise<Array<{ value: string; label: string }>> {
  const supabase = await createClient();
  const options: Array<{ value: string; label: string }> = [];
  const batchSize = 500;
  for (let from = 0; ; from += batchSize) {
    const { data, error } = await supabase
      .from("suppliers")
      .select("id, name")
      .eq("organization_id", orgId)
      .order("name")
      .order("id")
      .range(from, from + batchSize - 1);
    if (error) {
      throw new Error(`No se pudieron obtener proveedores: ${error.message}`);
    }
    options.push(
      ...(data ?? []).map((supplier) => ({
        value: supplier.id,
        label: supplier.name,
      }))
    );
    if ((data?.length ?? 0) < batchSize) {
      break;
    }
  }
  return options;
}

async function applyPayableSearch(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orgId: string,
  search: string
): Promise<string[]> {
  const term = search.trim();
  const { data: matching } = await supabase
    .from("suppliers")
    .select("id")
    .eq("organization_id", orgId)
    .ilike("name", `%${term}%`)
    .limit(200);

  if (!matching || matching.length === 0) {
    return [];
  }

  return matching.map((s) => s.id);
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: borderline, refactor in follow-up
export async function getPayablesPaginated(
  orgSlug: string,
  params: PayablesPaginatedParams
): Promise<PaginatedResult<PayableAccount>> {
  const page = Math.max(1, params.page);
  const pageSize = Math.min(100, Math.max(1, params.pageSize));

  const supabase = await createClient();
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    return {
      data: [],
      totalCount: 0,
      page,
      pageSize,
    };
  }

  const accessContext = await resolveCollectionsAccessContext(
    supabase,
    orgSlug
  );

  if (accessContext.scope !== "all") {
    return {
      data: [],
      totalCount: 0,
      page,
      pageSize,
    };
  }

  let query = supabase.from("accounts_payable" as never).select(
    `
      id,
      pending_balance,
      total_amount,
      due_date,
      created_at,
      supplier:suppliers(id, name)
    `
  );

  if (params.search) {
    const supplierIds = await applyPayableSearch(
      supabase,
      org.id,
      params.search
    );
    if (supplierIds.length > 0) {
      query = query.in("supplier_id", supplierIds);
    } else {
      return { data: [], totalCount: 0, page, pageSize };
    }
  }
  if (params.supplierIds?.length) {
    query = query.in("supplier_id", params.supplierIds);
  }
  if (params.supplierId) {
    query = query.eq("supplier_id", params.supplierId);
  }

  query = query.eq("organization_id", org.id);

  const { data: lightRows, error } = await query;

  if (error) {
    throw error;
  }

  let visible = (lightRows ?? []) as LightPayableRow[];

  visible = filterByDateField(
    visible,
    "created_at",
    params.createdAt
  ) as typeof visible;
  visible = filterByDateField(
    visible,
    "due_date",
    params.dueDate
  ) as typeof visible;

  if (params.statusFilter && params.statusFilter.length > 0) {
    visible = filterByStatus(visible, params.statusFilter);
  }

  if (params.sort && params.sort.length > 0) {
    const lastPaymentDatesMap = params.sort.some((s) => s.id === "payment_date")
      ? await fetchLastPayablePaymentDates(
          supabase,
          visible.map((r) => r.id)
        )
      : undefined;
    sortPayables(visible, params.sort, lastPaymentDatesMap);
  } else {
    visible.sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""));
  }

  const totalCount = visible.length;
  const from = (page - 1) * pageSize;
  const pageIds = visible.slice(from, from + pageSize).map((r) => r.id);

  const data = await enrichPayablesByIds(supabase, pageIds);

  return { data, totalCount, page, pageSize };
}

export async function getReceivablesMetrics(
  orgSlug: string
): Promise<ReceivablesMetrics> {
  const supabase = await createClient();
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    return { byCurrency: [] };
  }

  const accessContext = await resolveCollectionsAccessContext(
    supabase,
    orgSlug
  );

  const { data: lightRows, error } = await supabase
    .from("accounts_receivable")
    .select(
      `
      id,
      pending_balance,
      total_amount,
      currency,
      due_date,
      sale:sales_orders(status, user_id),
      manual_invoice:manual_fiscal_invoices(created_by)
    `
    )
    .eq("organization_id", org.id)
    .eq("is_collection_deferred" as never, false);

  if (error) {
    console.error("Error fetching receivables metrics:", error.message);
    return { byCurrency: [] };
  }

  const visible = ((lightRows ?? []) as unknown as LightReceivableRow[]).filter(
    (r) =>
      !isCancelledSale(r.sale as ReceivableWithRelations["sale"]) &&
      canAccessReceivable(
        r as unknown as ReceivableWithRelations,
        accessContext
      )
  );

  const today = new Date();
  const byCurrency = new Map<
    string,
    {
      pendingReceivables: number;
      collected: number;
      overdueReceivables: number;
    }
  >();

  for (const r of visible) {
    const currency = r.currency ?? "ARS";
    const bucket = byCurrency.get(currency) ?? {
      pendingReceivables: 0,
      collected: 0,
      overdueReceivables: 0,
    };
    const total = truncateMoney(Number(r.total_amount ?? 0));
    const pending = truncateMoney(Math.max(0, Number(r.pending_balance ?? 0)));
    bucket.pendingReceivables += pending;
    bucket.collected += total - pending;

    if (pending > 0 && r.due_date) {
      const due = new Date(r.due_date.split("T")[0]);
      if (due.getTime() < today.getTime()) {
        bucket.overdueReceivables += pending;
      }
    }
    byCurrency.set(currency, bucket);
  }

  return {
    byCurrency: Array.from(byCurrency.entries()).map(([currency, b]) => ({
      currency,
      pendingReceivables: truncateMoney(b.pendingReceivables),
      collected: b.collected,
      overdueReceivables: truncateMoney(b.overdueReceivables),
    })),
  };
}

export async function getPayablesMetrics(
  orgSlug: string
): Promise<PayablesMetrics> {
  const supabase = await createClient();
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    return { byCurrency: [] };
  }

  const accessContext = await resolveCollectionsAccessContext(
    supabase,
    orgSlug
  );

  if (accessContext.scope !== "all") {
    return { byCurrency: [] };
  }

  const { data: lightRows, error } = await supabase
    .from("accounts_payable" as never)
    .select("id, pending_balance, currency, due_date")
    .eq("organization_id", org.id);

  if (error) {
    console.error("Error fetching payables metrics:", error.message);
    return { byCurrency: [] };
  }

  const today = new Date();
  const byCurrency = new Map<
    string,
    { pendingPayables: number; overduePayables: number }
  >();

  for (const r of (lightRows ?? []) as Array<{
    pending_balance: number;
    currency?: string | null;
    due_date: string;
  }>) {
    const currency = r.currency ?? "ARS";
    const bucket = byCurrency.get(currency) ?? {
      pendingPayables: 0,
      overduePayables: 0,
    };
    const pending = truncateMoney(Math.max(0, Number(r.pending_balance ?? 0)));
    bucket.pendingPayables += pending;

    if (pending > 0 && r.due_date) {
      const due = new Date(r.due_date.split("T")[0]);
      if (due.getTime() < today.getTime()) {
        bucket.overduePayables += pending;
      }
    }
    byCurrency.set(currency, bucket);
  }

  return {
    byCurrency: Array.from(byCurrency.entries()).map(([currency, b]) => ({
      currency,
      pendingPayables: truncateMoney(b.pendingPayables),
      overduePayables: truncateMoney(b.overduePayables),
    })),
  };
}

/**
 * Returns customers that have remaining credit but no pending AR (credit-only customers).
 */
export async function getCreditOnlyCustomers(
  orgSlug: string,
  receivableCustomerIds: Set<string>
): Promise<CustomerCreditEntry[]> {
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    return [];
  }

  const supabase = await createClient();

  const { data: credits, error } = await supabase
    .from("customer_credits")
    .select("customer_id, remaining_amount")
    .eq("organization_id", org.id)
    .gt("remaining_amount", 0);

  if (error || !credits?.length) {
    return [];
  }

  const customerIds = [
    ...new Set(credits.map((c) => c.customer_id).filter(Boolean)),
  ];

  const { data: customers } = await supabase
    .from("customers")
    .select("id, fantasy_name, business_name")
    .in("id", customerIds);

  const customerMap = new Map((customers ?? []).map((c) => [c.id, c]));

  const creditByCustomer = new Map<string, CustomerCreditEntry>();
  for (const row of credits) {
    if (!row.customer_id || receivableCustomerIds.has(row.customer_id)) {
      continue;
    }
    const customer = customerMap.get(row.customer_id);
    const amount = truncateMoney(Number(row.remaining_amount ?? 0));
    const existing = creditByCustomer.get(row.customer_id);
    if (existing) {
      existing.creditBalance = truncateMoney(existing.creditBalance + amount);
    } else {
      creditByCustomer.set(row.customer_id, {
        customerId: row.customer_id,
        name: customer?.fantasy_name ?? customer?.business_name ?? "Cliente",
        fantasyName: customer?.fantasy_name ?? null,
        creditBalance: amount,
      });
    }
  }

  return Array.from(creditByCustomer.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
}

/**
 * Get customer credits with details
 */
export async function getCustomerCredits(
  orgSlug: string,
  customerId: string,
  supplierId?: string
): Promise<CustomerCredit[]> {
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    return [];
  }

  const supabase = await createClient();

  let query = supabase
    .from("customer_credits")
    .select("*")
    .eq("organization_id", org.id)
    .eq("customer_id", customerId)
    .gt("remaining_amount", 0)
    .order("created_at", { ascending: true });

  if (supplierId) {
    query = query.eq("supplier_id", supplierId);
  }

  const { data, error } = await query;

  if (error || !data) {
    return [];
  }

  return data.map((credit) => ({
    ...credit,
    amount: truncateMoney(Number(credit.amount ?? 0)),
    remaining_amount: truncateMoney(Number(credit.remaining_amount ?? 0)),
  }));
}

export async function getAllReceivablesForExport(
  orgSlug: string
): Promise<ReceivableAccount[]> {
  let all: ReceivableAccount[] = [];
  let page = 1;
  const pageSize = 100;
  let totalCount = 0;

  do {
    const result = await getReceivablesPaginated(orgSlug, { page, pageSize });
    all = all.concat(result.data);
    totalCount = result.totalCount;
    page += 1;
  } while (all.length < totalCount);

  return all;
}

export async function getAllPayablesForExport(
  orgSlug: string
): Promise<PayableAccount[]> {
  let all: PayableAccount[] = [];
  let page = 1;
  const pageSize = 100;
  let totalCount = 0;

  do {
    const result = await getPayablesPaginated(orgSlug, { page, pageSize });
    all = all.concat(result.data);
    totalCount = result.totalCount;
    page += 1;
  } while (all.length < totalCount);

  return all;
}

export type CustomerCreditDisplay = {
  id: string;
  amount: number;
  remainingAmount: number;
  createdAt: string;
  salesOrderId: string | null;
  supplierName: string | null;
  source: "return" | "generic";
  notes: string | null;
};

export async function getCustomerCreditsForDisplay(
  orgSlug: string,
  customerId: string
): Promise<CustomerCreditDisplay[]> {
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    return [];
  }

  const supabase = await createClient();

  const { data: credits, error } = await supabase
    .from("customer_credits")
    .select(
      `
      id,
      amount,
      remaining_amount,
      created_at,
      sales_return_id,
      credit_note_id,
      supplier_id,
      notes,
      suppliers(name),
      sales_returns(sales_order_id)
      `
    )
    .eq("organization_id", org.id)
    .eq("customer_id", customerId)
    .gt("remaining_amount", 0)
    .order("created_at", { ascending: false });

  if (error || !credits?.length) {
    return [];
  }

  return (credits as Record<string, unknown>[])
    .filter((c) => !(c as Record<string, unknown>).credit_note_id)
    .map((c) => ({
      id: (c as Record<string, string>).id,
      amount: truncateMoney(Number(c.amount ?? 0)),
      remainingAmount: truncateMoney(Number(c.remaining_amount ?? 0)),
      createdAt: (c as Record<string, string>).created_at,
      salesOrderId:
        (
          (c as Record<string, unknown>).sales_returns as Record<
            string,
            string
          > | null
        )?.sales_order_id ?? null,
      supplierName:
        (
          (c as Record<string, unknown>).suppliers as Record<
            string,
            string | null
          > | null
        )?.name ?? null,
      source: (c as Record<string, unknown>).sales_return_id
        ? "return"
        : "generic",
      notes: (c as Record<string, string | null>).notes ?? null,
    }));
}
