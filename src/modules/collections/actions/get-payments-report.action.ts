"use server";

import { truncateMoney } from "@/lib/decimal";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { createClient } from "@/lib/supabase/server";
import {
  COLLECTION_RECEIVABLE_ACCESS_SELECT,
  resolveCollectionsAccessContext,
} from "@/modules/collections/service/collections.service";
import { canAccessCollectionReceivable } from "@/modules/collections/utils/customer-access";
import { ensureCollectionsRead } from "@/modules/collections/utils/permissions";
import {
  readWithholdings,
  type Withholding,
  withholdingTotal,
} from "@/modules/collections/utils/withholdings";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";

export type PaymentReportEntry = {
  paymentDate: string;
  customerName: string;
  sellerName: string | null;
  supplierName: string | null;
  saleNumber: number | null;
  invoiceNumber: string | null;
  remittanceNumber: string | null;
  amount: number;
  currency: string;
  amountArs: number;
  withheldAmount: number;
  appliedAmount: number;
  withholdings: Withholding[];
};

type GetPaymentsReportInput = {
  orgSlug: string;
  customerId?: string;
  dateFrom?: string;
  dateTo?: string;
};

type RawPayment = {
  id: string;
  amount: number;
  currency: string;
  amount_ars: number | null;
  withholdings?: unknown;
  payment_method: string;
  payment_date: string;
  reference_number: string | null;
  notes: string | null;
  account_receivable: {
    sales_order_id: string;
    customer_id: string;
  };
};

type SaleInfo = {
  sale_number: number | null;
  invoice_number: string | null;
  remittance_number: string | null;
  invoice_type: string | null;
  user_id: string | null;
  customer: {
    id: string;
    fantasy_name: string | null;
    business_name: string;
  };
};

function buildCustomerName(customer?: SaleInfo["customer"]): string {
  if (!customer) {
    return "—";
  }
  const { fantasy_name, business_name } = customer;
  if (fantasy_name && business_name && fantasy_name !== business_name) {
    return `${fantasy_name} (${business_name})`;
  }
  return fantasy_name || business_name || "—";
}

async function fetchSupplierNamesBySale(
  supabase: Awaited<ReturnType<typeof createClient>>,
  saleIds: string[]
): Promise<Map<string, string>> {
  const supplierNamesBySale = new Map<string, string>();

  const { data: items } = await supabase
    .from("sales_order_items")
    .select("sales_order_id, product_supplier_id_snapshot")
    .in("sales_order_id", saleIds);

  const rows = items as unknown as Array<{
    sales_order_id: string;
    product_supplier_id_snapshot: string | null;
  }> | null;
  if (!rows?.length) {
    return supplierNamesBySale;
  }
  const supplierIds = [
    ...new Set(
      rows
        .map((item) => item.product_supplier_id_snapshot)
        .filter((id): id is string => Boolean(id))
    ),
  ];
  if (!supplierIds.length) {
    return supplierNamesBySale;
  }
  const { data: suppliers } = await supabase
    .from("suppliers")
    .select("id, name")
    .in("id", supplierIds);
  const namesById = new Map(
    (suppliers ?? []).map((supplier) => [supplier.id, supplier.name])
  );

  const namesBySale = new Map<string, Set<string>>();
  for (const item of rows) {
    const saleId = item.sales_order_id;
    const name = namesById.get(item.product_supplier_id_snapshot ?? "");
    if (!name) {
      continue;
    }
    if (!namesBySale.has(saleId)) {
      namesBySale.set(saleId, new Set());
    }
    const entry = namesBySale.get(saleId);
    if (entry) {
      entry.add(name);
    }
  }

  for (const [saleId, names] of namesBySale) {
    const unique = [...names];
    supplierNamesBySale.set(
      saleId,
      unique.length === 1 ? (unique[0] as string) : "Varios"
    );
  }

  return supplierNamesBySale;
}

async function fetchSellerMap(userIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (userIds.length === 0) {
    return map;
  }

  try {
    const adminClient = createAdminClient();

    await Promise.all(
      userIds.map(async (uid) => {
        const { data } = await adminClient.auth.admin.getUserById(uid);
        if (data?.user) {
          const name =
            (data.user.user_metadata?.full_name as string | undefined) ??
            data.user.email ??
            uid;
          map.set(uid, name);
        }
      })
    );
  } catch {
    // Non-critical: seller names will use IDs
  }

  return map;
}

function buildEntries(
  payments: RawPayment[],
  salesMap: Map<string, SaleInfo>,
  supplierNamesBySale: Map<string, string>,
  sellerMap: Map<string, string>
): PaymentReportEntry[] {
  return payments.map((p) => {
    const sale = salesMap.get(p.account_receivable.sales_order_id);
    const customerName = buildCustomerName(sale?.customer);

    const withholdings = readWithholdings(p.withholdings);
    const withheldAmount = withholdingTotal(withholdings);
    return {
      paymentDate: p.payment_date,
      customerName,
      sellerName: sale?.user_id ? (sellerMap.get(sale.user_id) ?? null) : null,
      supplierName:
        supplierNamesBySale.get(p.account_receivable.sales_order_id) ?? null,
      saleNumber: sale?.sale_number ?? null,
      invoiceNumber: sale?.invoice_number ?? null,
      remittanceNumber: sale?.remittance_number ?? null,
      amount: truncateMoney(Number(p.amount)),
      currency: p.currency ?? "ARS",
      amountArs: truncateMoney(Number(p.amount_ars ?? p.amount)),
      withheldAmount,
      appliedAmount: truncateMoney(Number(p.amount) + withheldAmount),
      withholdings,
    };
  });
}

export async function getPaymentsReportAction({
  orgSlug,
  customerId,
  dateFrom,
  dateTo,
}: GetPaymentsReportInput): Promise<{
  data: PaymentReportEntry[] | null;
  error: string | null;
}> {
  await ensureCollectionsRead(orgSlug);
  try {
    const org = await getOrganizationBySlug(orgSlug);
    if (!org) {
      return { data: null, error: "Organización no encontrada" };
    }

    const supabase = await createClient();
    const access = await resolveCollectionsAccessContext(supabase, orgSlug);

    let query = supabase
      .from("receivable_payments")
      .select(
        `id, amount, currency, amount_ars, withholdings, payment_method, payment_date, reference_number, notes, account_receivable:accounts_receivable!inner(sales_order_id, customer_id, ${COLLECTION_RECEIVABLE_ACCESS_SELECT})`
      )
      .eq("organization_id", org.id)
      .order("payment_date", { ascending: false });

    if (customerId) {
      query = query.eq("account_receivable.customer_id", customerId);
    }

    if (dateFrom) {
      query = query.gte("payment_date", dateFrom);
    }

    if (dateTo) {
      query = query.lte("payment_date", dateTo);
    }

    const { data: rawPayments, error: paymentsError } = await query;

    if (paymentsError) {
      return { data: null, error: paymentsError.message };
    }

    if (!rawPayments || rawPayments.length === 0) {
      return { data: [], error: null };
    }

    const payments = rawPayments.filter((payment) =>
      canAccessCollectionReceivable(payment.account_receivable, access)
    ) as unknown as RawPayment[];
    if (payments.length === 0) {
      return { data: [], error: null };
    }

    const saleIds = [
      ...new Set(payments.map((p) => p.account_receivable.sales_order_id)),
    ];

    const { data: sales } = await supabase
      .from("sales_orders")
      .select(
        `
        id, sale_number, invoice_number, remittance_number, invoice_type, user_id,
        customer:customers!inner(id, fantasy_name, business_name)
      `
      )
      .in("id", saleIds);

    const salesMap = new Map<string, SaleInfo>();
    for (const s of sales ?? []) {
      salesMap.set(s.id as string, {
        sale_number: s.sale_number as number | null,
        invoice_number: s.invoice_number as string | null,
        remittance_number: s.remittance_number as string | null,
        invoice_type: s.invoice_type as string | null,
        user_id: s.user_id as string | null,
        customer: s.customer as unknown as SaleInfo["customer"],
      });
    }

    const supplierNamesBySale = await fetchSupplierNamesBySale(
      supabase,
      saleIds
    );

    const userIds = [
      ...new Set(
        [...salesMap.values()].map((s) => s.user_id).filter(Boolean) as string[]
      ),
    ];
    const sellerMap = await fetchSellerMap(userIds);

    const entries = buildEntries(
      payments,
      salesMap,
      supplierNamesBySale,
      sellerMap
    );

    return { data: entries, error: null };
  } catch (error) {
    return {
      data: null,
      error: error instanceof Error ? error.message : "Error desconocido",
    };
  }
}
