"use server";

import { truncateMoney } from "@/lib/decimal";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";
import {
  readFiscalInvoiceRate,
  readSaleDocumentRate,
  type SaleExchangeRateSource,
} from "@/modules/sales/document-exchange-rate";
import type {
  ExpenseByCategoryResult,
  FinancialPeriod,
  FinancialResults,
} from "../types";

export async function getFinancialResultsAction(
  orgSlug: string,
  period: FinancialPeriod
): Promise<FinancialResults> {
  await ensure("finances.manage", orgSlug);
  const org = await getOrganizationBySlug(orgSlug);
  if (!org) {
    return buildEmpty(period);
  }

  const supabase = await createClient();
  const orgId = org.id;
  const { from, to } = period;

  const [
    cobrosResult,
    creditosResult,
    pagosResult,
    expensesResult,
    arResult,
    apResult,
    advancesResult,
  ] = await Promise.all([
    // Cobros — pagos recibidos de clientes
    supabase
      .from("receivable_payments")
      .select("amount, amount_ars")
      .eq("organization_id", orgId)
      .gte("payment_date", from)
      .lte("payment_date", to),

    // Créditos aplicados como pago
    supabase
      .from("customer_credit_applications")
      .select("amount")
      .eq("organization_id", orgId)
      .gte("payment_date", from)
      .lte("payment_date", to),

    // Pagos a proveedores
    supabase
      .from("payable_payments")
      .select("amount, amount_ars")
      .eq("organization_id", orgId)
      .is("cancelled_at", null)
      .gte("payment_date", from)
      .lte("payment_date", to),

    // Gastos operativos con categoría
    supabase
      .from("organization_expenses")
      .select("amount, category:expense_categories(id, name, is_fixed, color)")
      .eq("organization_id", orgId)
      .gte("expense_date", from)
      .lte("expense_date", to),

    // Cuentas por cobrar pendientes
    supabase
      .from("accounts_receivable")
      .select(
        "pending_balance, currency, sales_orders(exchange_rate, commercial_exchange_rate, commercial_snapshot, arca_status, invoice_type, invoice_number, arca_request_json), manual_fiscal_invoices(exchange_rate, arca_request_json)"
      )
      .eq("organization_id", orgId)
      .eq("is_collection_deferred" as never, false)
      .in("status", ["PENDING", "PARTIALLY_PAID"]),

    // Cuentas por pagar pendientes
    supabase
      .from("accounts_payable")
      .select("pending_balance, currency, total_amount, amount_ars")
      .eq("organization_id", orgId)
      .in("status", ["PENDING", "PARTIALLY_PAID"]),

    // This is intentionally informational: a sale with an active advance is
    // not collectible yet, but its future net balance must remain visible.
    supabase
      .from("sales_advances")
      .select(
        "amount, status, final_sale:sales_orders!sales_advances_final_sales_order_id_fkey(total_amount, currency, exchange_rate, commercial_exchange_rate, commercial_snapshot, arca_status, invoice_type, invoice_number, arca_request_json)"
      )
      .eq("organization_id", orgId),
  ]);

  const cashCollections = (cobrosResult.data ?? []).reduce(
    (sum, r) =>
      sum + ((r as { amount_ars?: number | null }).amount_ars ?? r.amount ?? 0),
    0
  );

  const nonCashCreditApplications = (creditosResult.data ?? []).reduce(
    (sum, r) => sum + (r.amount ?? 0),
    0
  );

  const purchasesAmount = (pagosResult.data ?? []).reduce(
    (sum, r) =>
      sum + ((r as { amount_ars?: number | null }).amount_ars ?? r.amount ?? 0),
    0
  );

  const { expensesByCategory, fixedExpenses, variableExpenses } = groupExpenses(
    expensesResult.data ?? []
  );

  const totalExpenses = purchasesAmount + fixedExpenses + variableExpenses;
  const cashInflows = cashCollections;
  const netCashFlow = cashInflows - totalExpenses;

  let unvaluedUsdBalanceCount = 0;
  const pendingReceivables = (arResult.data ?? []).reduce((sum, r) => {
    const row = r as {
      pending_balance: number;
      currency?: string | null;
      sales_orders?: SaleExchangeRateSource | SaleExchangeRateSource[] | null;
      manual_fiscal_invoices?: {
        exchange_rate: number | null;
        arca_request_json: unknown;
      } | null;
    };
    const balance = Number(row.pending_balance ?? 0);
    if ((row.currency ?? "ARS").toUpperCase() !== "USD") {
      return sum + balance;
    }
    const sale = Array.isArray(row.sales_orders)
      ? row.sales_orders[0]
      : row.sales_orders;
    const manual = row.manual_fiscal_invoices;
    const rate = manual
      ? readFiscalInvoiceRate(manual.arca_request_json, manual.exchange_rate)
      : readSaleDocumentRate(sale);
    if (rate === null) {
      unvaluedUsdBalanceCount += 1;
      return sum;
    }
    return sum + truncateMoney(balance * rate);
  }, 0);
  const pendingPayables = (apResult.data ?? []).reduce((sum, r) => {
    const row = r as unknown as {
      pending_balance: number;
      currency?: string | null;
      total_amount: number;
      amount_ars?: number | null;
    };
    const balance = Number(row.pending_balance ?? 0);
    if ((row.currency ?? "ARS").toUpperCase() !== "USD") {
      return sum + balance;
    }
    const total = Number(row.total_amount ?? 0);
    const amountArs = Number(row.amount_ars ?? 0);
    if (!(total > 0 && amountArs > 0)) {
      unvaluedUsdBalanceCount += 1;
      return sum;
    }
    return sum + truncateMoney(balance * (amountArs / total));
  }, 0);
  const activeAdvances = (
    (advancesResult.data ?? []) as ActiveAdvanceRow[]
  ).filter(
    (advance: ActiveAdvanceRow) =>
      !["CREDIT_APPLIED", "SETTLED", "RECONCILIATION_REQUIRED"].includes(
        advance.status
      )
  );
  const deferredAdvanceBalance = activeAdvances.reduce((sum, advance) => {
    const finalSale = Array.isArray(advance.final_sale)
      ? advance.final_sale[0]
      : advance.final_sale;
    const net = Math.max(
      0,
      Number(finalSale?.total_amount ?? 0) - Number(advance.amount ?? 0)
    );
    if ((finalSale?.currency ?? "ARS").toUpperCase() !== "USD") {
      return sum + net;
    }
    const rate = readSaleDocumentRate(finalSale);
    if (rate === null) {
      unvaluedUsdBalanceCount += 1;
      return sum;
    }
    return sum + truncateMoney(net * rate);
  }, 0);

  return {
    period,
    cashCollections,
    nonCashCreditApplications,
    cashInflows,
    purchasesAmount,
    fixedExpenses,
    variableExpenses,
    totalExpenses,
    netCashFlow,
    expensesByCategory,
    pendingReceivables,
    pendingPayables,
    deferredAdvanceBalance,
    deferredAdvanceCount: activeAdvances.length,
    unvaluedUsdBalanceCount,
  };
}

type ActiveAdvanceRow = {
  amount: number | null;
  status: string;
  final_sale:
    | (SaleExchangeRateSource & {
        total_amount: number | null;
        currency?: string | null;
        exchange_rate?: number | null;
      })
    | Array<
        SaleExchangeRateSource & {
          total_amount: number | null;
          currency?: string | null;
          exchange_rate?: number | null;
        }
      >
    | null;
};

type ExpenseRow = {
  amount: number;
  category: {
    id: string;
    name: string;
    is_fixed: boolean;
    color: string;
  } | null;
};

function groupExpenses(rows: ExpenseRow[]): {
  expensesByCategory: ExpenseByCategoryResult[];
  fixedExpenses: number;
  variableExpenses: number;
} {
  const map = new Map<string, ExpenseByCategoryResult>();
  let fixedExpenses = 0;
  let variableExpenses = 0;

  for (const row of rows) {
    const key = row.category?.id ?? "sin-categoria";
    const existing = map.get(key);
    if (existing) {
      existing.amount += row.amount;
    } else {
      map.set(key, {
        categoryId: row.category?.id ?? null,
        categoryName: row.category?.name ?? "Sin categoría",
        isFixed: row.category?.is_fixed ?? false,
        color: row.category?.color ?? null,
        amount: row.amount,
      });
    }
    if (row.category?.is_fixed) {
      fixedExpenses += row.amount;
    } else {
      variableExpenses += row.amount;
    }
  }

  return {
    expensesByCategory: Array.from(map.values()).sort(
      (a, b) => b.amount - a.amount
    ),
    fixedExpenses,
    variableExpenses,
  };
}

function buildEmpty(period: FinancialPeriod): FinancialResults {
  return {
    period,
    cashCollections: 0,
    nonCashCreditApplications: 0,
    cashInflows: 0,
    purchasesAmount: 0,
    fixedExpenses: 0,
    variableExpenses: 0,
    totalExpenses: 0,
    netCashFlow: 0,
    expensesByCategory: [],
    pendingReceivables: 0,
    pendingPayables: 0,
    deferredAdvanceBalance: 0,
    deferredAdvanceCount: 0,
  };
}
