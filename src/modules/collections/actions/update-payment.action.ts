"use server";

import { revalidatePath } from "next/cache";
import { truncateMoney } from "@/lib/decimal";
import { createClient } from "@/lib/supabase/server";
import { deriveReceivableCreditSupplier } from "@/modules/collections/service/collections.service";
import {
  mutatePayableSettlement,
  mutateReceivableSettlement,
} from "@/modules/collections/service/payment-settlement.service";
import { isCheckPaymentMethod } from "@/modules/collections/utils/check-payment-method";
import {
  assertPaymentExchangeRate,
  resolvePaymentCurrencyFields,
} from "@/modules/collections/utils/payment-currency";
import {
  resolvePayableExchangeRate,
  resolveReceivableExchangeRate,
} from "@/modules/collections/utils/payment-rate";
import {
  readWithholdings,
  type Withholding,
  withholdingsSchema,
  withholdingTotal,
} from "@/modules/collections/utils/withholdings";
import { recalculateCommissionsForPayment } from "@/modules/commissions/service/commissions-generation.service";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";
import type { Database } from "@/types/supabase";
import type { CollectionAccountStatus, PaymentMethod } from "../types";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;
type PayablePaymentRow = {
  id: string;
  amount: number | null;
  currency?: string | null;
  exchange_rate?: number | null;
  account_payable_id: string;
  organization_id: string;
  payment_method: string;
};
type PayableAccountRow = {
  id: string;
  total_amount: number | null;
  pending_balance: number | null;
  currency?: string | null;
};

export type UpdatePaymentInput = {
  orgSlug: string;
  paymentId: string;
  accountId: string;
  type: "receivable" | "payable";
  amount: number;
  /** @deprecated Ignored: the server inherits the quote from the source document. */
  exchangeRate?: number;
  paymentMethod: PaymentMethod;
  paymentDate?: string;
  referenceNumber?: string;
  notes?: string;
  withholdings?: Withholding[];
};

export type UpdatePaymentResult =
  | {
      success: true;
      newPendingBalance: number;
      newStatus: CollectionAccountStatus;
      creditGenerated?: number;
    }
  | {
      success: false;
      error: string;
      code?:
        | "organization_not_found"
        | "payment_not_found"
        | "invalid_amount"
        | "amount_exceeds_pending"
        | "exchange_rate_required";
    };

const paymentMethodMap: Record<
  PaymentMethod,
  Database["public"]["Enums"]["payment_method_type"] | string
> = {
  efectivo: "efectivo",
  transferencia: "transferencia",
  cheque: "cheque",
  cheque_endosado: "cheque",
  tarjeta_de_credito: "tarjeta de credito",
  tarjeta_de_debito: "tarjeta de debito",
  deposito: "deposito",
  "e-cheq": "e-cheq",
};

const resolvePaymentMethod = (
  method: PaymentMethod
): Database["public"]["Enums"]["payment_method_type"] =>
  (paymentMethodMap[method] ??
    "efectivo") as Database["public"]["Enums"]["payment_method_type"];

const toDateOnly = (value?: string | null) => {
  if (!value) {
    return new Date().toISOString().split("T")[0];
  }
  return value;
};

const sanitize = (value?: string | null) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

async function fetchReceivablePayment(
  supabase: SupabaseServerClient,
  orgId: string,
  paymentId: string
) {
  return await supabase
    .from("receivable_payments")
    .select(
      "id, amount, currency, exchange_rate, created_at, account_receivable_id, organization_id, payment_method, withholdings, withholding_total, accounting_journal_entry_id"
    )
    .eq("id", paymentId)
    .eq("organization_id", orgId)
    .maybeSingle();
}

async function fetchPayablePayment(
  supabase: SupabaseServerClient,
  orgId: string,
  paymentId: string
) {
  const result = await supabase
    .from("payable_payments" as never)
    .select(
      "id, amount, currency, exchange_rate, account_payable_id, organization_id, payment_method"
    )
    .eq("id", paymentId)
    .eq("organization_id", orgId)
    .maybeSingle();

  const payment = result.data as PayablePaymentRow | null;
  if (
    payment &&
    (payment.payment_method === "cheque" || payment.payment_method === "e-cheq")
  ) {
    throw new Error(
      "Los pagos con cheque propio no se pueden editar. Gestiona el cheque desde Tesorería."
    );
  }

  return result;
}

type UpdatePaymentContext = {
  supabase: SupabaseServerClient;
  orgId: string;
  orgSlug: string;
  amount: number;
  paymentDate: string;
  referenceNumber: string | null;
  notes: string | null;
  paymentMethodValue: Database["public"]["Enums"]["payment_method_type"];
  paymentMethod: PaymentMethod;
  withholdings?: Withholding[];
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: payment update reconciles balance, currency fields and method normalization.
async function handleReceivablePayment(
  ctx: UpdatePaymentContext,
  paymentId: string
): Promise<UpdatePaymentResult> {
  const {
    supabase,
    orgId,
    orgSlug,
    amount,
    paymentDate,
    referenceNumber,
    notes,
    paymentMethodValue,
  } = ctx;

  const { data: payment, error: paymentError } = await fetchReceivablePayment(
    supabase,
    orgId,
    paymentId
  );

  if (paymentError) {
    return {
      success: false,
      error: `No se pudo obtener el pago: ${paymentError.message}`,
    };
  }

  if (!payment) {
    return {
      success: false,
      error: "Pago no encontrado",
      code: "payment_not_found",
    };
  }

  if (isCheckPaymentMethod(payment.payment_method)) {
    return {
      success: false,
      error:
        "Los cobros con cheque o e-cheq no se pueden editar. Gestioná el cheque desde Tesorería.",
    };
  }

  const { data: account, error: accountError } = await supabase
    .from("accounts_receivable")
    .select(
      "id, total_amount, pending_balance, customer_id, currency, sales_order_id, manual_fiscal_invoice_id"
    )
    .eq("id", payment.account_receivable_id)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (accountError || !account) {
    return {
      success: false,
      error:
        accountError?.message ??
        "Cuenta por cobrar no encontrada para este pago",
    };
  }

  const effectiveExchangeRate = await resolveReceivableExchangeRate({
    supabase,
    orgId,
    receivable: account,
    existingPayment: payment,
  });
  const exchangeRateError = assertPaymentExchangeRate(
    account.currency,
    amount,
    effectiveExchangeRate
  );
  if (exchangeRateError) {
    return {
      success: false,
      error: exchangeRateError,
      code: "exchange_rate_required",
    };
  }

  const currencyFields = resolvePaymentCurrencyFields(
    account.currency,
    amount,
    effectiveExchangeRate
  );

  const withholdings =
    ctx.withholdings ?? readWithholdings(payment.withholdings);
  const retained = withholdingTotal(withholdings);
  const oldApplied =
    Number(payment.amount ?? 0) + Number(payment.withholding_total ?? 0);
  const supplierId =
    amount + retained > Number(account.pending_balance ?? 0) + oldApplied
      ? await deriveReceivableCreditSupplier(orgSlug, account.id)
      : null;
  let result: Awaited<ReturnType<typeof mutateReceivableSettlement>>;
  try {
    result = await mutateReceivableSettlement(supabase, {
      orgId,
      accountId: payment.account_receivable_id,
      paymentId,
      action: "update",
      expectedPending: Number(account.pending_balance),
      payment: {
        amount,
        currency: currencyFields.currency,
        amount_ars: currencyFields.amountArs,
        exchange_rate: currencyFields.exchangeRate,
        payment_method: paymentMethodValue,
        payment_date: paymentDate,
        reference_number: referenceNumber,
        notes,
        withholdings,
        credit_supplier_id: supplierId,
      },
    });
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  try {
    await recalculateCommissionsForPayment(
      supabase,
      orgId,
      payment.id,
      resolvePaymentCurrencyFields(
        account.currency,
        amount + retained,
        effectiveExchangeRate
      ).amountArs
    );
  } catch (error) {
    revalidatePath(`/org/${orgSlug}/cobranzas`);
    revalidatePath(`/org/${orgSlug}/comisiones`);
    return {
      success: false,
      error: `El pago y el saldo se actualizaron, pero no se pudo recalcular la comisión. Volvé a guardar el pago para reintentar. ${error instanceof Error ? error.message : ""}`,
    };
  }
  revalidatePath(`/org/${orgSlug}/comisiones`);
  return {
    success: true,
    newPendingBalance: result.pendingBalance,
    newStatus: result.status,
    creditGenerated: result.creditGenerated || undefined,
  };
}

async function handlePayablePayment(
  ctx: UpdatePaymentContext,
  paymentId: string
): Promise<UpdatePaymentResult> {
  const {
    supabase,
    orgId,
    amount,
    paymentDate,
    referenceNumber,
    notes,
    paymentMethodValue,
  } = ctx;

  const { data: paymentData, error: paymentError } = await fetchPayablePayment(
    supabase,
    orgId,
    paymentId
  );

  const payment = paymentData as PayablePaymentRow | null;

  if (paymentError) {
    return {
      success: false,
      error: `No se pudo obtener el pago: ${paymentError.message}`,
    };
  }

  if (!payment) {
    return {
      success: false,
      error: "Pago no encontrado",
      code: "payment_not_found",
    };
  }

  const { data: accountData, error: accountError } = await supabase
    .from("accounts_payable" as never)
    .select(
      "id, total_amount, pending_balance, supplier_id, currency, purchase_order_id, supplier_invoice_id, exchange_rate"
    )
    .eq("id", payment.account_payable_id)
    .eq("organization_id", orgId)
    .maybeSingle();
  const account = accountData as
    | (PayableAccountRow & {
        supplier_id: string;
        purchase_order_id: string | null;
        supplier_invoice_id: string | null;
        exchange_rate: number | null;
      })
    | null;

  if (accountError || !account) {
    return {
      success: false,
      error:
        accountError?.message ??
        "Cuenta por pagar no encontrada para este pago",
    };
  }

  const effectiveExchangeRate = await resolvePayableExchangeRate({
    supabase,
    orgId,
    payable: account,
  });
  const exchangeRateError = assertPaymentExchangeRate(
    account.currency,
    amount,
    effectiveExchangeRate
  );
  if (exchangeRateError) {
    return {
      success: false,
      error: exchangeRateError,
      code: "exchange_rate_required",
    };
  }

  const currencyFields = resolvePaymentCurrencyFields(
    account.currency,
    amount,
    effectiveExchangeRate
  );

  const result = await mutatePayableSettlement(supabase, {
    orgId,
    accountId: account.id,
    paymentId,
    action: "update",
    expectedPending: Number(account.pending_balance),
    payment: {
      amount,
      currency: currencyFields.currency,
      amount_ars: currencyFields.amountArs,
      exchange_rate: currencyFields.exchangeRate,
      payment_method: paymentMethodValue,
      payment_date: paymentDate,
      reference_number: referenceNumber,
      notes,
    },
  });
  return {
    success: true,
    newPendingBalance: result.pendingBalance,
    newStatus: result.status,
    creditGenerated: result.creditGenerated || undefined,
  };
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: validates legacy and retained payments before dispatching the update.
export async function updatePaymentAction(
  input: UpdatePaymentInput
): Promise<UpdatePaymentResult> {
  await ensure("collections.manage", input.orgSlug);
  const org = await getOrganizationBySlug(input.orgSlug);

  if (!org?.id) {
    return {
      success: false,
      error: "Organización no encontrada",
      code: "organization_not_found",
    };
  }

  if (isCheckPaymentMethod(input.paymentMethod)) {
    return {
      success: false,
      error:
        "No se puede convertir un pago existente en cheque o e-cheq. Registrá una nueva operación.",
    };
  }

  const amount = truncateMoney(Number(input.amount));
  const parsed = withholdingsSchema.safeParse(input.withholdings ?? []);
  if (
    !parsed.success ||
    (input.type !== "receivable" && parsed.data.length > 0)
  ) {
    return {
      success: false,
      error: "Retenciones inválidas",
      code: "invalid_amount",
    };
  }
  if (
    !Number.isFinite(amount) ||
    amount < 0 ||
    (amount + withholdingTotal(parsed.data) <= 0 &&
      (input.type === "payable" || input.withholdings !== undefined))
  ) {
    return {
      success: false,
      error: "El monto debe ser mayor a cero",
      code: "invalid_amount",
    };
  }

  const supabase = await createClient();
  const paymentDate = toDateOnly(input.paymentDate);
  const referenceNumber = sanitize(input.referenceNumber);
  const notes = sanitize(input.notes);
  const paymentMethodValue = resolvePaymentMethod(input.paymentMethod);

  try {
    const context: UpdatePaymentContext = {
      supabase,
      orgId: org.id,
      orgSlug: input.orgSlug,
      amount,
      paymentDate,
      referenceNumber,
      notes,
      paymentMethodValue,
      paymentMethod: input.paymentMethod,
      withholdings: input.withholdings === undefined ? undefined : parsed.data,
    };

    const result =
      input.type === "receivable"
        ? await handleReceivablePayment(context, input.paymentId)
        : await handlePayablePayment(context, input.paymentId);

    if (result.success) {
      revalidatePath(`/org/${input.orgSlug}/cobranzas`);
    }

    return result;
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Error inesperado al actualizar el pago",
    };
  }
}
