"use server";

import type { ReceivedCheck } from "@/lib/accounting-client";
import { truncateMoney } from "@/lib/decimal";
import { createClient } from "@/lib/supabase/server";
import {
  COLLECTION_RECEIVABLE_ACCESS_SELECT,
  resolveCollectionsAccessContext,
} from "@/modules/collections/service/collections.service";
import { getEndorsedChecksByPayment } from "@/modules/collections/service/endorsed-payments.service";
import { canAccessCollectionReceivable } from "@/modules/collections/utils/customer-access";
import { ensureCollectionsRead } from "@/modules/collections/utils/permissions";
import {
  readWithholdings,
  type Withholding,
} from "@/modules/collections/utils/withholdings";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import type { Database } from "@/types/supabase";

export type PaymentHistoryEntry = {
  id: string;
  amount: number;
  currency?: string | null;
  exchange_rate?: number | null;
  amount_ars?: number | null;
  payment_method: Database["public"]["Enums"]["payment_method_type"];
  payment_date: string;
  reference_number: string | null;
  notes: string | null;
  created_at: string | null;
  receipt_number: string | null;
  receipt_pdf_url: string | null;
  invoice_pdf_url: string | null;
  invoice_filename: string | null;
  endorsedChecks?: ReceivedCheck[];
  withholdings?: Withholding[];
  accountingPending?: boolean;
  cancelled?: boolean;
};

type PaymentHistoryInput = {
  orgSlug: string;
  accountId: string;
  type: "receivable" | "payable";
  orgId?: string;
};

const paymentMethodMap: Record<
  string,
  Database["public"]["Enums"]["payment_method_type"] | string
> = {
  efectivo: "efectivo",
  transferencia: "transferencia",
  cheque: "cheque",
  "tarjeta de credito": "tarjeta de credito",
  "tarjeta de debito": "tarjeta de debito",
  deposito: "deposito",
  "e-cheq": "e-cheq",
};

function normalizePaymentMethod(
  method: string | null
): Database["public"]["Enums"]["payment_method_type"] {
  if (!method) {
    return "efectivo";
  }

  const normalized = paymentMethodMap[method.toLowerCase()];

  return (normalized ??
    "efectivo") as Database["public"]["Enums"]["payment_method_type"];
}

const readNullableString = (
  row: Record<string, unknown>,
  key: string
): string | null => (typeof row[key] === "string" ? row[key] : null);

const readNullableNumber = (
  row: Record<string, unknown>,
  key: string
): number | null =>
  typeof row[key] === "number" && Number.isFinite(row[key])
    ? Number(row[key])
    : null;

function normalizePaymentRows(
  rows: Record<string, unknown>[] | null
): PaymentHistoryEntry[] {
  if (!rows?.length) {
    return [];
  }

  return rows.map((row) => ({
    id: String(row.id),
    amount: truncateMoney(Number(row.amount) || 0),
    withholdings: readWithholdings(row.withholdings),
    cancelled: Boolean(row.cancelled_at),
    accountingPending:
      row.accounting_pending === true &&
      !row.accounting_journal_entry_id &&
      !row.cancelled_at,
    currency: readNullableString(row, "currency"),
    exchange_rate: readNullableNumber(row, "exchange_rate"),
    amount_ars: readNullableNumber(row, "amount_ars"),
    payment_method: normalizePaymentMethod(
      typeof row.payment_method === "string" ? row.payment_method : null
    ),
    payment_date: typeof row.payment_date === "string" ? row.payment_date : "",
    reference_number: readNullableString(row, "reference_number"),
    notes: readNullableString(row, "notes"),
    created_at: readNullableString(row, "created_at"),
    receipt_number: readNullableString(row, "receipt_number"),
    receipt_pdf_url: readNullableString(row, "receipt_pdf_url"),
    invoice_pdf_url: readNullableString(row, "invoice_pdf_url"),
    invoice_filename: readNullableString(row, "invoice_filename"),
  }));
}

async function canReadReceivableHistory(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orgId: string,
  input: PaymentHistoryInput
) {
  const access = await resolveCollectionsAccessContext(supabase, input.orgSlug);
  if (access.scope === "all") {
    return true;
  }
  const { data: account, error } = await supabase
    .from("accounts_receivable")
    .select(COLLECTION_RECEIVABLE_ACCESS_SELECT)
    .eq("organization_id", orgId)
    .eq("id", input.accountId)
    .maybeSingle();
  if (error) {
    throw new Error("No se pudo verificar el acceso al comprobante");
  }
  return Boolean(account && canAccessCollectionReceivable(account, access));
}

export async function getPaymentHistoryAction(
  input: PaymentHistoryInput
): Promise<{
  success: boolean;
  data?: PaymentHistoryEntry[];
  error?: string;
}> {
  await ensureCollectionsRead(input.orgSlug);
  try {
    const org = await getOrganizationBySlug(input.orgSlug);
    if (!org?.id) {
      return { success: false, error: "Organización no encontrada" };
    }
    const orgId = org.id;

    const supabase = await createClient();

    if (input.type === "receivable") {
      if (!(await canReadReceivableHistory(supabase, orgId, input))) {
        return { success: true, data: [] };
      }
      const { data: receivablePayments, error: receivableError } =
        await supabase
          .from("receivable_payments")
          .select(
            "id, amount, currency, exchange_rate, amount_ars, payment_method, payment_date, reference_number, notes, created_at, receipt_number, receipt_pdf_url, withholdings, accounting_pending, accounting_journal_entry_id, cancelled_at"
          )
          .eq("organization_id", orgId)
          .eq("account_receivable_id", input.accountId)
          .order("payment_date", { ascending: false });

      if (receivableError) {
        return {
          success: false,
          error: `No se pudo obtener el historial: ${receivableError.message}`,
        };
      }

      return {
        success: true,
        data: normalizePaymentRows(receivablePayments),
      };
    }

    const { data: payablePayments, error: payableError } = await supabase
      .from("payable_payments" as never)
      .select(
        "id, amount, currency, exchange_rate, amount_ars, payment_method, payment_date, reference_number, notes, created_at, invoice_pdf_url, invoice_filename, cancelled_at, accounting_pending, accounting_journal_entry_id"
      )
      .eq("organization_id", orgId)
      .eq("account_payable_id", input.accountId)
      .order("payment_date", { ascending: false });

    if (payableError) {
      return {
        success: false,
        error: `No se pudo obtener el historial: ${payableError.message}`,
      };
    }

    const payments = normalizePaymentRows(payablePayments);
    const checks = await getEndorsedChecksByPayment(
      orgId,
      payments
        .filter((payment) => payment.payment_method === "cheque")
        .map((payment) => payment.id)
    );
    return {
      success: true,
      data: payments.map((payment) => ({
        ...payment,
        endorsedChecks: checks.get(payment.id),
      })),
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Error inesperado obteniendo historial",
    };
  }
}
