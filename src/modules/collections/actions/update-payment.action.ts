"use server";

import { revalidatePath } from "next/cache";
import { truncateMoney } from "@/lib/decimal";
import { createClient } from "@/lib/supabase/server";
import { deriveReceivableCreditSupplier } from "@/modules/collections/service/collections.service";
import { mutateWithholdingPayment } from "@/modules/collections/service/withholding-payment.service";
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

const toReceivableStatus = (
  status: CollectionAccountStatus
): Database["public"]["Enums"]["receivable_status"] => {
  switch (status) {
    case "PAID":
      return "PAID";
    case "PARTIAL":
      return "PARTIALLY_PAID";
    default:
      return "PENDING";
  }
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

const insertReceivableCredit = async ({
  supabase,
  orgId,
  orgSlug,
  customerId,
  accountId,
  creditGenerated,
  notes,
  currency,
}: {
  supabase: SupabaseServerClient;
  orgId: string;
  orgSlug: string;
  customerId: string;
  accountId: string;
  creditGenerated: number;
  notes: string | null;
  currency: string;
}) => {
  const creditSupplierId = await deriveReceivableCreditSupplier(
    orgSlug,
    accountId
  );

  await supabase.from("customer_credits").insert({
    organization_id: orgId,
    customer_id: customerId,
    supplier_id: creditSupplierId,
    amount: creditGenerated,
    remaining_amount: creditGenerated,
    currency,
    source_payment_id: null,
    notes: notes
      ? `Saldo a favor por sobrepago (edición) — ${notes}`
      : "Saldo a favor por sobrepago (edición)",
  });
};

const insertPayableCredit = async ({
  supabase,
  orgId,
  supplierId,
  creditGenerated,
  notes,
  currency,
}: {
  supabase: SupabaseServerClient;
  orgId: string;
  supplierId: string;
  creditGenerated: number;
  notes: string | null;
  currency: string;
}) => {
  await supabase.from("supplier_credits" as never).insert({
    organization_id: orgId,
    supplier_id: supplierId,
    amount: creditGenerated,
    remaining_amount: creditGenerated,
    currency: currency === "USD" ? "USD" : "ARS",
    source_payment_id: null,
    notes: notes
      ? `Saldo a favor por sobrepago (edición) — ${notes}`
      : "Saldo a favor por sobrepago (edición)",
  } as never);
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
    paymentMethod,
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

  const oldAmount = truncateMoney(Number(payment.amount ?? 0));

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

  const pendingBefore = truncateMoney(Number(account.pending_balance ?? 0));
  const maxAllowed = truncateMoney(pendingBefore + oldAmount);
  const creditGenerated = truncateMoney(Math.max(0, amount - maxAllowed));

  const newPendingBalance = truncateMoney(
    Math.max(0, pendingBefore + oldAmount - amount)
  );
  const newStatus = deriveStatus(
    truncateMoney(Number(account.total_amount ?? 0)),
    newPendingBalance
  );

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

  const previousWithholdings = readWithholdings(payment.withholdings);
  const withholdings = ctx.withholdings ?? previousWithholdings;
  if (previousWithholdings.length || withholdings.length) {
    try {
      const result = await mutateWithholdingPayment(supabase, {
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
        },
      });
      await recalculateCommissionsForPayment(
        supabase,
        orgId,
        paymentId,
        resolvePaymentCurrencyFields(
          account.currency,
          amount + withholdingTotal(withholdings),
          effectiveExchangeRate
        ).amountArs
      );
      return {
        success: true,
        newPendingBalance: result.pendingBalance,
        newStatus: result.status,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  const updatePayment = async (
    method: Database["public"]["Enums"]["payment_method_type"]
  ) =>
    supabase
      .from("receivable_payments")
      .update({
        amount: truncateMoney(amount),
        currency: currencyFields.currency,
        exchange_rate: currencyFields.exchangeRate,
        amount_ars: currencyFields.amountArs,
        payment_method: method,
        payment_date: paymentDate,
        reference_number: referenceNumber,
        notes,
      })
      .eq("id", payment.id)
      .eq("organization_id", orgId);

  let updatePaymentError = (await updatePayment(paymentMethodValue)).error;

  if (updatePaymentError) {
    const normalizedMethod = resolvePaymentMethod(paymentMethod);
    if (normalizedMethod !== paymentMethodValue) {
      updatePaymentError = (await updatePayment(normalizedMethod)).error;
    }
  }

  if (updatePaymentError) {
    return {
      success: false,
      error: `No se pudo actualizar el pago: ${updatePaymentError.message}`,
    };
  }

  const { error: updateAccountError } = await supabase
    .from("accounts_receivable")
    .update({
      pending_balance: truncateMoney(newPendingBalance),
      status: toReceivableStatus(newStatus),
      updated_at: new Date().toISOString(),
    })
    .eq("id", account.id)
    .eq("organization_id", orgId);

  if (updateAccountError) {
    return {
      success: false,
      error: `No se pudo actualizar la cuenta: ${updateAccountError.message}`,
    };
  }

  if (creditGenerated > 0) {
    await insertReceivableCredit({
      supabase,
      orgId,
      orgSlug,
      customerId: account.customer_id,
      accountId: account.id,
      creditGenerated,
      notes,
      currency: account.currency ?? "ARS",
    });
  }

  try {
    await recalculateCommissionsForPayment(
      supabase,
      orgId,
      payment.id,
      currencyFields.amountArs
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
    newPendingBalance,
    newStatus,
    creditGenerated: creditGenerated > 0 ? creditGenerated : undefined,
  };
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: payment update reconciles balance, currency fields and method normalization.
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
    paymentMethod,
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

  const oldAmount = truncateMoney(Number(payment.amount ?? 0));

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

  const pendingBefore = truncateMoney(Number(account.pending_balance ?? 0));
  const maxAllowed = truncateMoney(pendingBefore + oldAmount);
  const creditGenerated = truncateMoney(Math.max(0, amount - maxAllowed));

  const newPendingBalance = truncateMoney(
    Math.max(0, pendingBefore + oldAmount - amount)
  );
  const newStatus = deriveStatus(
    truncateMoney(Number(account.total_amount ?? 0)),
    newPendingBalance
  );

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

  const updatePayment = async (
    method: Database["public"]["Enums"]["payment_method_type"]
  ) =>
    supabase
      .from("payable_payments" as never)
      .update({
        amount: truncateMoney(amount),
        currency: currencyFields.currency,
        exchange_rate: currencyFields.exchangeRate,
        amount_ars: currencyFields.amountArs,
        payment_method: method,
        payment_date: paymentDate,
        reference_number: referenceNumber,
        notes,
      } as never)
      .eq("id", payment.id)
      .eq("organization_id", orgId);

  let updatePaymentError = (await updatePayment(paymentMethodValue)).error;

  if (updatePaymentError) {
    const normalizedMethod = resolvePaymentMethod(paymentMethod);
    if (normalizedMethod !== paymentMethodValue) {
      updatePaymentError = (await updatePayment(normalizedMethod)).error;
    }
  }

  if (updatePaymentError) {
    return {
      success: false,
      error: `No se pudo actualizar el pago: ${updatePaymentError.message}`,
    };
  }

  const { error: updateAccountError } = await supabase
    .from("accounts_payable" as never)
    .update({
      pending_balance: truncateMoney(newPendingBalance),
      status: newStatus,
    } as never)
    .eq("id", account.id)
    .eq("organization_id", orgId);

  if (updateAccountError) {
    return {
      success: false,
      error: `No se pudo actualizar la cuenta: ${updateAccountError.message}`,
    };
  }

  if (creditGenerated > 0) {
    await insertPayableCredit({
      supabase,
      orgId,
      supplierId: account.supplier_id,
      creditGenerated,
      notes,
      currency: account.currency ?? "ARS",
    });
  }

  return {
    success: true,
    newPendingBalance,
    newStatus,
    creditGenerated: creditGenerated > 0 ? creditGenerated : undefined,
  };
}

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
    amount + withholdingTotal(parsed.data) <= 0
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
