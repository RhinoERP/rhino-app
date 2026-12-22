"use server";

import { revalidatePath } from "next/cache";
import { buildCobro, buildOrdenPago } from "@/lib/accounting-client";
import {
  confirmAccountingEvent,
  endorseReceivedChecksForPayableServer,
  fetchEndorsedChecksServer,
  findJournalEntryIdByReferenceServer,
  previewAccountingEvent,
} from "@/lib/accounting-server";
import { truncateMoney } from "@/lib/decimal";
import { requireAuth } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { isAccountingIntegrationEnabled } from "@/modules/accounting/service/accounting-integration.service";
import type { AnyEvento } from "@/modules/accounting/types";
import { deriveReceivableCreditSupplier } from "@/modules/collections/service/collections.service";
import {
  mutatePayableSettlement,
  mutateReceivableSettlement,
  PaymentSettlementError,
} from "@/modules/collections/service/payment-settlement.service";
import {
  assertPaymentExchangeRate,
  resolvePaymentCurrencyFields,
} from "@/modules/collections/utils/payment-currency";
import {
  NO_PAYABLE_INVOICE_RATE_MESSAGE,
  NO_RECEIVABLE_INVOICE_RATE_MESSAGE,
  resolvePayableExchangeRate,
  resolveReceivableExchangeRate,
} from "@/modules/collections/utils/payment-rate";
import {
  readWithholdings,
  withholdingsSchema,
  withholdingTotal,
} from "@/modules/collections/utils/withholdings";
import { generateCommissions } from "@/modules/commissions/service/commissions-generation.service";
import { guardOrganizationPermissionAccess } from "@/modules/organizations/service/module-access.service";
import { getOrgSettings } from "@/modules/organizations/service/org-settings.service";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import type { Database } from "@/types/supabase";
import type {
  CollectionAccountStatus,
  PaymentMethod,
  RegisterPaymentInput,
  RegisterPaymentResult,
} from "../types";

type PayableAccountRow = {
  id: string;
  organization_id: string;
  total_amount: number;
  pending_balance: number;
  status?: string | null;
  supplier_id: string;
  purchase_order_id: string | null;
  supplier_invoice_id?: string | null;
  currency?: string | null;
  exchange_rate?: number | null;
};

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

type RegisterPaymentErrorCode = Extract<
  RegisterPaymentResult,
  { success: false }
>["code"];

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

const sanitize = (value?: string | null) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

const toDateOnly = (value?: string | null) => {
  if (!value) {
    return new Date().toISOString().split("T")[0];
  }
  return value;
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

const toBuilderPaymentMethod = (method: string): PaymentMethod => {
  switch (method) {
    case "efectivo":
      return "efectivo";
    case "transferencia":
      return "transferencia";
    case "cheque":
    case "cheque_endosado":
      return "cheque";
    case "tarjeta de credito":
      return "tarjeta_de_credito";
    case "tarjeta de debito":
      return "tarjeta_de_debito";
    case "deposito":
      return "deposito";
    case "e-cheq":
      return "e-cheq";
    default:
      return "efectivo";
  }
};

type PaymentTotalsResult =
  | {
      success: true;
      creditToApply: number;
      newPendingBalance: number;
      newStatus: CollectionAccountStatus;
      creditGenerated: number;
      accountingEvent?: AnyEvento;
      accountingInformalEntryId?: string;
      paymentId?: string;
    }
  | {
      success: false;
      error: string;
      code?: "amount_exceeds_pending";
    };

const computePaymentTotals = ({
  pendingBalance,
  totalAmount,
  amount,
  creditAmount,
}: {
  pendingBalance: number;
  totalAmount: number;
  amount: number;
  creditAmount: number;
}): PaymentTotalsResult => {
  const normalizedPendingBalance = truncateMoney(pendingBalance);
  const normalizedTotalAmount = truncateMoney(totalAmount);
  const normalizedAmount = truncateMoney(amount);
  const normalizedCreditAmount = truncateMoney(creditAmount);

  if (normalizedCreditAmount > normalizedPendingBalance) {
    return {
      success: false,
      error: "El crédito excede el saldo pendiente",
      code: "amount_exceeds_pending",
    };
  }

  const totalApplied = truncateMoney(normalizedAmount + normalizedCreditAmount);
  const creditGenerated = truncateMoney(
    Math.max(0, totalApplied - normalizedPendingBalance)
  );

  const creditToApply = truncateMoney(
    Math.max(0, Math.min(normalizedCreditAmount, normalizedPendingBalance))
  );
  const newPendingBalance = truncateMoney(
    Math.max(0, normalizedPendingBalance - totalApplied)
  );
  const newStatus = deriveStatus(normalizedTotalAmount, newPendingBalance);

  return {
    success: true,
    creditToApply,
    newPendingBalance,
    newStatus,
    creditGenerated,
    accountingEvent: undefined,
    accountingInformalEntryId: undefined,
    paymentId: undefined,
  };
};

async function persistPaymentAccounting(params: {
  supabase: SupabaseServerClient;
  orgId: string;
  paymentTable: "receivable_payments" | "payable_payments";
  paymentId: string;
  accountingEvent: AnyEvento;
  sourceType: "COBRO" | "ORDEN_PAGO";
  accountingIntegrationEnabled: boolean;
  automaticAccountingEnabled: boolean;
}): Promise<{
  accountingEvent?: AnyEvento;
  paymentId: string;
}> {
  if (!params.accountingIntegrationEnabled) {
    return {
      accountingEvent: params.accountingEvent,
      paymentId: params.paymentId,
    };
  }

  if (params.automaticAccountingEnabled) {
    try {
      const preview = await previewAccountingEvent(params.accountingEvent);
      if (preview.estadoImputacion === "COMPLETO") {
        const journalId = await confirmAccountingEvent(params.accountingEvent);
        await params.supabase
          .from(params.paymentTable)
          .update({ accounting_journal_entry_id: journalId })
          .eq("id", params.paymentId)
          .eq("organization_id", params.orgId);
        return { paymentId: params.paymentId };
      }
    } catch {
      // asiento automático no disponible, revisión manual
    }
  }

  // Cuando el asiento no se puede automatizar, devolver el evento para revisión
  // manual. El modal del cliente confirmará el asiento formal directamente.
  return {
    accountingEvent: params.accountingEvent,
    paymentId: params.paymentId,
  };
}

async function syncSalesAdvanceAfterReceivablePayment(params: {
  supabase: SupabaseServerClient;
  orgId: string;
  saleId: string | null;
  nextStatus: CollectionAccountStatus;
  paymentId?: string;
}) {
  if (!(params.saleId && params.nextStatus === "PAID")) {
    return;
  }

  // biome-ignore lint/suspicious/noExplicitAny: generated Supabase types are refreshed with the migration.
  const advances = params.supabase.from("sales_advances" as never) as any;
  const { data: advanceDocument } = await advances
    .select("id")
    .eq("organization_id", params.orgId)
    .eq("advance_sales_order_id", params.saleId)
    .maybeSingle();

  if (advanceDocument?.id) {
    await advances
      .update({ status: "PAID", paid_at: new Date().toISOString() })
      .eq("organization_id", params.orgId)
      .eq("advance_sales_order_id", params.saleId)
      .in("status", ["INVOICED", "ISSUE_SUBMITTED", "FAILED_RECOVERABLE"]);
    return;
  }

  // A partial advance remains in CREDIT_APPLIED until the ordinary residual
  // payment is recorded. A 100% advance is settled atomically by the credit RPC.
  if (!params.paymentId) {
    return;
  }

  await advances
    .update({
      status: "SETTLED",
      settled_at: new Date().toISOString(),
      settlement_payment_id: params.paymentId ?? null,
    })
    .eq("organization_id", params.orgId)
    .eq("final_sales_order_id", params.saleId)
    .eq("status", "CREDIT_APPLIED");
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: compose an atomic collection with its balance, commission and accounting event.
async function applyReceivablePayment({
  supabase,
  orgId,
  input,
  amount,
  creditAmount,
  paymentDate,
  referenceNumber,
  notes,
  paymentMethodValue,
  supplierDifferentiatedCredits,
  accountingIntegrationEnabled,
  automaticAccountingEnabled,
  commissionsEnabled,
}: {
  supabase: SupabaseServerClient;
  orgId: string;
  input: RegisterPaymentInput;
  amount: number;
  creditAmount: number;
  paymentDate: string;
  referenceNumber: string | null;
  notes: string | null;
  paymentMethodValue: Database["public"]["Enums"]["payment_method_type"];
  supplierDifferentiatedCredits: boolean;
  accountingIntegrationEnabled: boolean;
  automaticAccountingEnabled: boolean;
  commissionsEnabled: boolean;
}): Promise<RegisterPaymentResult> {
  const { data: receivable, error: receivableError } = await supabase
    .from("accounts_receivable")
    .select(
      "id, organization_id, total_amount, pending_balance, status, customer_id, sales_order_id, manual_fiscal_invoice_id, currency"
    )
    .eq("id", input.accountId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (receivableError) {
    return {
      success: false,
      error: `No se pudo obtener la cuenta por cobrar: ${receivableError.message}`,
    };
  }

  if (!receivable) {
    return {
      success: false,
      error: "Cuenta por cobrar no encontrada",
      code: "account_not_found",
    };
  }

  const pendingBalance = truncateMoney(Number(receivable.pending_balance ?? 0));
  const totalAmount = truncateMoney(Number(receivable.total_amount ?? 0));
  const withheld = withholdingTotal(input.withholdings);
  if (
    withheld > 0 &&
    truncateMoney(amount + creditAmount + withheld) > pendingBalance
  ) {
    return {
      success: false,
      error: "La cobranza y las retenciones superan el saldo pendiente",
      code: "amount_exceeds_pending",
    };
  }
  const totals = computePaymentTotals({
    pendingBalance,
    totalAmount,
    amount: truncateMoney(amount + withheld),
    creditAmount,
  });
  if (!totals.success) {
    return { success: false, error: totals.error, code: totals.code };
  }

  const supplierId = supplierDifferentiatedCredits
    ? await deriveReceivableCreditSupplier(input.orgSlug, receivable.id)
    : null;
  const effectiveExchangeRate =
    amount + withheld > 0
      ? await resolveReceivableExchangeRate({ supabase, orgId, receivable })
      : null;
  const rateError = assertPaymentExchangeRate(
    receivable.currency,
    amount + withheld,
    effectiveExchangeRate
  );
  if (rateError) {
    return {
      success: false,
      error:
        receivable.currency === "USD"
          ? NO_RECEIVABLE_INVOICE_RATE_MESSAGE
          : rateError,
      code: "exchange_rate_required",
    };
  }
  const currencyFields = resolvePaymentCurrencyFields(
    receivable.currency,
    amount,
    effectiveExchangeRate
  );
  const operationId = input.operationId ?? crypto.randomUUID();
  let settlement: Awaited<ReturnType<typeof mutateReceivableSettlement>>;
  try {
    settlement = await mutateReceivableSettlement(supabase, {
      orgId,
      accountId: receivable.id,
      paymentId: operationId,
      action: "create",
      expectedPending: Number(receivable.pending_balance ?? 0),
      payment: {
        amount,
        amount_ars: currencyFields.amountArs,
        currency: currencyFields.currency,
        exchange_rate: currencyFields.exchangeRate,
        payment_method: paymentMethodValue,
        payment_date: paymentDate,
        reference_number: referenceNumber,
        notes,
        withholdings: input.withholdings ?? [],
        credit_amount: totals.creditToApply,
        credit_supplier_id: supplierId,
        selected_credit_id: input.customerCreditId ?? null,
        accounting_pending: accountingIntegrationEnabled,
        ...(input.receivedCheckData
          ? { received_check: input.receivedCheckData }
          : {}),
      },
    });
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof PaymentSettlementError && error.definitive
          ? error.message
          : "No se pudo confirmar el estado de la cobranza. Revisá el historial antes de reintentar.",
    };
  }

  const payment = settlement.payment;
  let accountingEvent: AnyEvento | undefined;
  if (payment) {
    const storedRate = payment.exchange_rate ?? currencyFields.exchangeRate;
    if (commissionsEnabled) {
      try {
        await generateCommissions(supabase, orgId, [
          {
            id: payment.id,
            account_receivable_id: receivable.id,
            amount: resolvePaymentCurrencyFields(
              currencyFields.currency,
              amount + withheld,
              storedRate
            ).amountArs,
          },
        ]);
      } catch (error) {
        console.error("No se pudo generar la comisión de la cobranza", error);
      }
    }
    if (accountingIntegrationEnabled) {
      const event = buildCobro(
        {
          ...payment,
          amount: Number(payment.amount_ars ?? currencyFields.amountArs),
          payment_method: toBuilderPaymentMethod(payment.payment_method),
        },
        {
          customer_id: receivable.customer_id,
          sales_order_id: receivable.sales_order_id,
        },
        {
          ...(currencyFields.currency === "USD"
            ? {
                moneda: "USD" as const,
                tipoCambio: storedRate,
                montoUSD: truncateMoney(amount + withheld),
              }
            : {}),
          withholdings: input.withholdings,
        }
      );
      const persisted = await persistPaymentAccounting({
        supabase,
        orgId,
        paymentTable: "receivable_payments",
        paymentId: payment.id,
        accountingEvent: event,
        sourceType: "COBRO",
        accountingIntegrationEnabled,
        automaticAccountingEnabled,
      });
      accountingEvent = persisted.accountingEvent;
    }
  }
  await syncSalesAdvanceAfterReceivablePayment({
    supabase,
    orgId,
    saleId: receivable.sales_order_id,
    nextStatus: settlement.status,
    paymentId: payment?.id,
  });
  revalidatePath(`/org/${input.orgSlug}/cobranzas`);
  return {
    success: true,
    newPendingBalance: settlement.pendingBalance,
    newStatus: settlement.status,
    creditGenerated: settlement.creditGenerated || undefined,
    accountingEvent,
    paymentId: payment?.id,
  };
}

async function applyEndorsedPayablePayment(params: {
  orgId: string;
  input: RegisterPaymentInput;
  payableAccount: PayableAccountRow;
  creditAmount: number;
  paymentDate: string;
  referenceNumber: string | null;
  notes: string | null;
  accountingIntegrationEnabled: boolean;
  automaticAccountingEnabled: boolean;
}): Promise<RegisterPaymentResult> {
  const endorsementResult =
    await createEndorsedCheckPayablePaymentWithAccounting(params);

  if (!endorsementResult.success) {
    return {
      success: false,
      error: endorsementResult.error,
      code: endorsementResult.code,
    };
  }

  if (!endorsementResult.accountingEvent) {
    revalidatePath(`/org/${params.input.orgSlug}/cobranzas`);
    revalidatePath(`/org/${params.input.orgSlug}/tesoreria`);
  }

  return {
    success: true,
    newPendingBalance: endorsementResult.newPendingBalance,
    newStatus: endorsementResult.newStatus,
    accountingEvent: endorsementResult.accountingEvent,
    paymentId: endorsementResult.paymentId,
  };
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: payable payment applies supplier credits, reconciles balance and validates currency fields.
async function applyStandardPayablePayment(params: {
  supabase: SupabaseServerClient;
  orgId: string;
  input: RegisterPaymentInput;
  payableAccount: PayableAccountRow;
  amount: number;
  creditAmount: number;
  paymentDate: string;
  referenceNumber: string | null;
  notes: string | null;
  paymentMethodValue: Database["public"]["Enums"]["payment_method_type"];
  accountingIntegrationEnabled: boolean;
  automaticAccountingEnabled: boolean;
}): Promise<RegisterPaymentResult> {
  const pendingBalance = truncateMoney(
    Number(params.payableAccount.pending_balance ?? 0)
  );
  const totalAmount = truncateMoney(
    Number(params.payableAccount.total_amount ?? 0)
  );
  const totals = computePaymentTotals({
    pendingBalance,
    totalAmount,
    amount: params.amount,
    creditAmount: params.creditAmount,
  });

  if (!totals.success) {
    return {
      success: false,
      error: totals.error,
      code: totals.code,
    };
  }

  const effectiveExchangeRate =
    params.amount > 0
      ? await resolvePayableExchangeRate({
          supabase: params.supabase,
          orgId: params.orgId,
          payable: params.payableAccount,
        })
      : null;
  const rateError = assertPaymentExchangeRate(
    params.payableAccount.currency,
    params.amount,
    effectiveExchangeRate
  );
  if (rateError) {
    return {
      success: false,
      error:
        params.payableAccount.currency === "USD"
          ? NO_PAYABLE_INVOICE_RATE_MESSAGE
          : rateError,
      code: "exchange_rate_required",
    };
  }
  const currencyFields = resolvePaymentCurrencyFields(
    params.payableAccount.currency,
    params.amount,
    effectiveExchangeRate
  );
  let settlement: Awaited<ReturnType<typeof mutatePayableSettlement>>;
  try {
    settlement = await mutatePayableSettlement(params.supabase, {
      orgId: params.orgId,
      accountId: params.payableAccount.id,
      paymentId: params.input.operationId ?? crypto.randomUUID(),
      action: "create",
      expectedPending: Number(params.payableAccount.pending_balance),
      payment: {
        amount: params.amount,
        currency: currencyFields.currency,
        amount_ars: currencyFields.amountArs,
        exchange_rate: currencyFields.exchangeRate,
        credit_amount: totals.creditToApply,
        payment_method: params.paymentMethodValue,
        payment_date: params.paymentDate,
        reference_number: params.referenceNumber,
        notes: params.notes,
        accounting_pending: params.accountingIntegrationEnabled,
        ...(params.input.issuedCheckData
          ? { issued_check: params.input.issuedCheckData }
          : {}),
      },
    });
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof PaymentSettlementError && error.definitive
          ? error.message
          : "No se pudo confirmar el estado del pago. Revisá el historial antes de reintentar.",
    };
  }
  const payment = settlement.payment;
  let accountingEvent: AnyEvento | undefined;
  if (payment && params.accountingIntegrationEnabled) {
    const event = buildOrdenPago(
      {
        ...payment,
        amount: Number(payment.amount_ars ?? currencyFields.amountArs),
        payment_method: toBuilderPaymentMethod(payment.payment_method),
      },
      {
        supplier_id: params.payableAccount.supplier_id,
        purchase_order_id: params.payableAccount.purchase_order_id ?? null,
      },
      currencyFields.currency === "USD"
        ? {
            moneda: "USD",
            tipoCambio: payment.exchange_rate ?? currencyFields.exchangeRate,
            montoUSD: params.amount,
          }
        : undefined
    );
    const result = await persistPaymentAccounting({
      supabase: params.supabase,
      orgId: params.orgId,
      paymentTable: "payable_payments",
      paymentId: payment.id,
      accountingEvent: event,
      sourceType: "ORDEN_PAGO",
      accountingIntegrationEnabled: params.accountingIntegrationEnabled,
      automaticAccountingEnabled: params.automaticAccountingEnabled,
    });
    accountingEvent = result.accountingEvent;
  }
  revalidatePath(`/org/${params.input.orgSlug}/cobranzas`);
  return {
    success: true,
    newPendingBalance: settlement.pendingBalance,
    newStatus: settlement.status,
    creditGenerated: settlement.creditGenerated || undefined,
    accountingEvent,
    paymentId: payment?.id,
  };
}

async function applyPayablePayment({
  supabase,
  orgId,
  input,
  amount,
  creditAmount,
  paymentDate,
  referenceNumber,
  notes,
  paymentMethodValue,
  accountingIntegrationEnabled,
  automaticAccountingEnabled,
}: {
  supabase: SupabaseServerClient;
  orgId: string;
  input: RegisterPaymentInput;
  amount: number;
  creditAmount: number;
  paymentDate: string;
  referenceNumber: string | null;
  notes: string | null;
  paymentMethodValue: Database["public"]["Enums"]["payment_method_type"];
  accountingIntegrationEnabled: boolean;
  automaticAccountingEnabled: boolean;
}): Promise<RegisterPaymentResult> {
  const { data: payable, error: payableError } = await supabase
    .from("accounts_payable" as never)
    .select(
      "id, organization_id, total_amount, pending_balance, status, supplier_id, purchase_order_id, supplier_invoice_id, currency, exchange_rate"
    )
    .eq("id", input.accountId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (payableError) {
    return {
      success: false,
      error: `No se pudo obtener la cuenta por pagar: ${payableError.message}`,
    };
  }

  if (!payable) {
    return {
      success: false,
      error: "Cuenta por pagar no encontrada",
      code: "account_not_found",
    };
  }

  const payableAccount = payable as PayableAccountRow;

  if (input.paymentMethod === "cheque_endosado") {
    return applyEndorsedPayablePayment({
      orgId,
      input,
      payableAccount,
      creditAmount,
      paymentDate,
      referenceNumber,
      notes,
      accountingIntegrationEnabled,
      automaticAccountingEnabled,
    });
  }

  return applyStandardPayablePayment({
    supabase,
    orgId,
    input,
    payableAccount,
    amount,
    creditAmount,
    paymentDate,
    referenceNumber,
    notes,
    paymentMethodValue,
    accountingIntegrationEnabled,
    automaticAccountingEnabled,
  });
}

async function preparePayableAccounting(
  supabase: SupabaseServerClient,
  orgId: string,
  input: { orgSlug: string; paymentId: string }
): Promise<
  { success: true; event?: AnyEvento } | { success: false; error: string }
> {
  const { data: payment, error } = await supabase
    .from("payable_payments")
    .select(
      "id, organization_id, account_payable_id, amount, amount_ars, currency, exchange_rate, payment_method, payment_date, reference_number, accounting_pending, accounting_journal_entry_id, cancelled_at"
    )
    .eq("id", input.paymentId)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (
    error ||
    !payment ||
    payment.cancelled_at ||
    !payment.accounting_pending
  ) {
    return {
      success: false,
      error:
        error?.message ?? "No hay una contabilización pendiente para este pago",
    };
  }
  if (payment.accounting_journal_entry_id) {
    return { success: true };
  }
  const existing = await findJournalEntryIdByReferenceServer({
    orgId,
    referenciaId: payment.id,
    referenciaTabla: "payable_payments",
    tipoEvento: "ORDEN_PAGO",
  });
  if (existing) {
    return markPaymentAccountingJournalAction({
      orgSlug: input.orgSlug,
      type: "payable",
      paymentId: payment.id,
      journalEntryId: existing,
    });
  }
  const { data: account } = await supabase
    .from("accounts_payable")
    .select("supplier_id, purchase_order_id")
    .eq("id", payment.account_payable_id)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!account) {
    return {
      success: false,
      error: "No se encontró la deuda del proveedor",
    };
  }
  const endorsed =
    payment.payment_method === "cheque"
      ? await fetchEndorsedChecksServer(orgId, [payment.id])
      : [];
  return {
    success: true,
    event: buildOrdenPago(
      {
        ...payment,
        amount: Number(payment.amount_ars ?? payment.amount),
        payment_method: toBuilderPaymentMethod(payment.payment_method),
      },
      account,
      {
        ...(endorsed.length ? { bancoAccountCode: "VALORES_A_DEPOSITAR" } : {}),
        ...(payment.currency === "USD"
          ? {
              moneda: "USD" as const,
              tipoCambio: payment.exchange_rate,
              montoUSD: Number(payment.amount),
            }
          : {}),
      }
    ),
  };
}

export async function preparePaymentAccountingAction(input: {
  orgSlug: string;
  paymentId: string;
  type: "receivable" | "payable";
}): Promise<
  { success: true; event?: AnyEvento } | { success: false; error: string }
> {
  try {
    await guardOrganizationPermissionAccess(
      input.orgSlug,
      "collections.manage"
    );
    const org = await getOrganizationBySlug(input.orgSlug);
    if (!org?.id) {
      return { success: false, error: "Organización no encontrada" };
    }
    const supabase = await createClient();
    if (input.type === "payable") {
      return await preparePayableAccounting(supabase, org.id, input);
    }
    const { data: payment, error } = await supabase
      .from("receivable_payments")
      .select(
        "id, organization_id, account_receivable_id, amount, amount_ars, currency, exchange_rate, payment_method, payment_date, reference_number, withholdings, accounting_pending, accounting_journal_entry_id, cancelled_at"
      )
      .eq("id", input.paymentId)
      .eq("organization_id", org.id)
      .maybeSingle();
    if (
      error ||
      !payment ||
      payment.cancelled_at ||
      !payment.accounting_pending
    ) {
      return {
        success: false,
        error:
          error?.message ??
          "No hay una contabilización pendiente para este cobro",
      };
    }
    if (payment.accounting_journal_entry_id) {
      return { success: true };
    }
    const existing = await findJournalEntryIdByReferenceServer({
      orgId: org.id,
      referenciaId: payment.id,
      referenciaTabla: "receivable_payments",
      tipoEvento: "COBRO",
    });
    if (existing) {
      const link = await markPaymentAccountingJournalAction({
        orgSlug: input.orgSlug,
        type: "receivable",
        paymentId: payment.id,
        journalEntryId: existing,
      });
      return link;
    }
    const { data: account, error: accountError } = await supabase
      .from("accounts_receivable")
      .select("customer_id, sales_order_id")
      .eq("id", payment.account_receivable_id)
      .eq("organization_id", org.id)
      .maybeSingle();
    if (accountError || !account) {
      return {
        success: false,
        error: "No se encontró la cuenta de la cobranza",
      };
    }
    const withholdings = readWithholdings(payment.withholdings);
    const event = buildCobro(
      {
        ...payment,
        amount: Number(payment.amount_ars ?? payment.amount),
        payment_method: toBuilderPaymentMethod(payment.payment_method),
      },
      account,
      {
        ...(payment.currency === "USD"
          ? {
              moneda: "USD" as const,
              tipoCambio: payment.exchange_rate,
              montoUSD: truncateMoney(
                Number(payment.amount) + withholdingTotal(withholdings)
              ),
            }
          : {}),
        withholdings,
      }
    );
    return { success: true, event };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "No se pudo recuperar la contabilización",
    };
  }
}

export async function markPaymentAccountingJournalAction(input: {
  orgSlug: string;
  type: RegisterPaymentInput["type"];
  paymentId: string;
  journalEntryId: string;
}): Promise<{ success: true } | { success: false; error: string }> {
  try {
    await requireAuth();
    await guardOrganizationPermissionAccess(
      input.orgSlug,
      "collections.manage"
    );
    const org = await getOrganizationBySlug(input.orgSlug);

    if (!org?.id) {
      return {
        success: false,
        error: "Organización no encontrada",
      };
    }

    const supabase = await createClient();
    const table =
      input.type === "receivable" ? "receivable_payments" : "payable_payments";

    const journalId = await findJournalEntryIdByReferenceServer({
      orgId: org.id,
      referenciaId: input.paymentId,
      referenciaTabla: table,
      tipoEvento: input.type === "receivable" ? "COBRO" : "ORDEN_PAGO",
    });
    if (journalId !== input.journalEntryId) {
      return { success: false, error: "El asiento no corresponde al pago" };
    }
    const { error } = await supabase
      .from(table as never)
      .update({ accounting_journal_entry_id: input.journalEntryId } as never)
      .eq("id", input.paymentId)
      .eq("organization_id", org.id);

    if (error) {
      return {
        success: false,
        error: `No se pudo vincular el asiento formal: ${error.message}`,
      };
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Error al marcar el asiento contable",
    };
  }
}

function validatePaymentAmounts(
  amount: number,
  creditAmount: number
): { success: false; error: string; code: "invalid_amount" } | null {
  if (!Number.isFinite(amount) || amount < 0) {
    return {
      success: false,
      error: "El monto debe ser mayor a cero",
      code: "invalid_amount",
    };
  }
  if (!Number.isFinite(creditAmount) || creditAmount < 0) {
    return {
      success: false,
      error: "El crédito debe ser mayor o igual a cero",
      code: "invalid_amount",
    };
  }
  if (amount <= 0 && creditAmount <= 0) {
    return {
      success: false,
      error: "El monto debe ser mayor a cero",
      code: "invalid_amount",
    };
  }
  return null;
}

function validateIssuedCheck(input: RegisterPaymentInput): string | null {
  const isIssuedCheckPayment =
    input.type === "payable" &&
    (input.paymentMethod === "cheque" || input.paymentMethod === "e-cheq");

  if (!isIssuedCheckPayment) {
    return null;
  }

  const check = input.issuedCheckData;
  if (!check) {
    return "Completa todos los datos del cheque propio";
  }

  const hasAllIssuedCheckFields = Boolean(
    check.cuentaBancariaId.trim() &&
      check.numeroCheque.trim() &&
      check.fechaEmision &&
      check.fechaDebito &&
      check.beneficiario.trim()
  );

  if (!hasAllIssuedCheckFields) {
    return "Completa todos los datos del cheque propio";
  }

  if (check.fechaDebito < check.fechaEmision) {
    return "La fecha de débito no puede ser anterior a la fecha de emisión";
  }

  return null;
}

function validateReceivedCheck(input: RegisterPaymentInput): string | null {
  const isReceivedCheckPayment =
    input.type === "receivable" &&
    (input.paymentMethod === "cheque" || input.paymentMethod === "e-cheq");

  if (!isReceivedCheckPayment) {
    return null;
  }

  const check = input.receivedCheckData;
  const hasAllFields = Boolean(
    check?.numeroCheque.trim() &&
      check.bancoEmisor.trim() &&
      check.fechaEmision &&
      check.fechaVencimiento
  );

  if (!(check && hasAllFields)) {
    return "Completa todos los datos del cheque recibido";
  }

  if (check.fechaVencimiento < check.fechaEmision) {
    return "La fecha de vencimiento no puede ser anterior a la fecha de emisión";
  }

  return null;
}

function validateEndorsedChecks(input: RegisterPaymentInput): string | null {
  if (
    !(input.type === "payable" && input.paymentMethod === "cheque_endosado")
  ) {
    return null;
  }

  if (!input.receivedCheckIds?.length) {
    return "Selecciona al menos un cheque recibido para endosar";
  }

  if (new Set(input.receivedCheckIds).size !== input.receivedCheckIds.length) {
    return "Los cheques seleccionados no pueden repetirse";
  }

  return null;
}

function mapEndorsementErrorCode(error: string): RegisterPaymentErrorCode {
  const normalized = error.toLowerCase();

  if (normalized.includes("factura de compra registrada con cotización")) {
    return "exchange_rate_required";
  }

  if (normalized.includes("crédito insuficiente")) {
    return "insufficient_credit";
  }

  if (
    normalized.includes("ya no está disponible") ||
    normalized.includes("ya fueron endosados") ||
    normalized.includes("boleta de depósito")
  ) {
    return "check_not_available";
  }

  if (normalized.includes("no puede exceder el saldo pendiente")) {
    return "total_exceeds_pending";
  }

  if (
    normalized.includes("no corresponde al proveedor") ||
    normalized.includes("saldo pendiente")
  ) {
    return "concurrency_conflict";
  }

  return;
}

function buildEndorsedChecksAccountingReference(
  checks: Array<{ numeroCheque: string }>,
  referenceNumber: string | null
): string {
  const checkNumbers = checks.map((check) => check.numeroCheque).join(", ");
  const endorsedChecksReference = `Cheques endosados N° ${checkNumbers}`;
  const trimmedReference = referenceNumber?.trim();

  return trimmedReference
    ? `${trimmedReference} - ${endorsedChecksReference}`
    : endorsedChecksReference;
}

async function createEndorsedCheckPayablePaymentWithAccounting(params: {
  orgId: string;
  input: RegisterPaymentInput;
  payableAccount: {
    id: string;
    supplier_id: string;
    purchase_order_id?: string | null;
  };
  creditAmount: number;
  paymentDate: string;
  referenceNumber: string | null;
  notes: string | null;
  accountingIntegrationEnabled: boolean;
  automaticAccountingEnabled: boolean;
}): Promise<
  | {
      success: true;
      accountingEvent?: AnyEvento;
      paymentId: string;
      newPendingBalance: number;
      newStatus: CollectionAccountStatus;
    }
  | {
      success: false;
      error: string;
      code?: RegisterPaymentErrorCode;
    }
> {
  try {
    const endorsement = await endorseReceivedChecksForPayableServer({
      orgId: params.orgId,
      operationId: params.input.operationId,
      accountPayableId: params.payableAccount.id,
      supplierId: params.payableAccount.supplier_id,
      receivedCheckIds: params.input.receivedCheckIds ?? [],
      creditAmount: truncateMoney(params.creditAmount).toFixed(4),
      accountingPending: params.accountingIntegrationEnabled,
      paymentDate: params.paymentDate,
      referenceNumber: params.referenceNumber ?? undefined,
      notes: params.notes ?? undefined,
    });

    if (!params.accountingIntegrationEnabled) {
      return {
        success: true,
        paymentId: endorsement.paymentId,
        newPendingBalance: truncateMoney(Number(endorsement.newPendingBalance)),
        newStatus: endorsement.newStatus,
      };
    }

    const builtAccountingEvent = buildOrdenPago(
      {
        id: endorsement.paymentId,
        organization_id: params.orgId,
        account_payable_id: params.payableAccount.id,
        amount: Number(endorsement.paymentAmountArs),
        payment_method: "cheque",
        payment_date: params.paymentDate,
        reference_number: buildEndorsedChecksAccountingReference(
          endorsement.endorsedChecks,
          params.referenceNumber
        ),
      },
      {
        supplier_id: params.payableAccount.supplier_id,
        purchase_order_id: params.payableAccount.purchase_order_id ?? null,
      },
      {
        bancoAccountCode: "VALORES_A_DEPOSITAR",
        ...(endorsement.currency === "USD"
          ? {
              moneda: "USD" as const,
              tipoCambio: endorsement.exchangeRate,
              montoUSD: endorsement.paymentAmount,
            }
          : {}),
      }
    );

    const accountingPersistence = await persistPaymentAccounting({
      supabase: await createClient(),
      orgId: params.orgId,
      paymentTable: "payable_payments",
      paymentId: endorsement.paymentId,
      accountingEvent: builtAccountingEvent,
      sourceType: "ORDEN_PAGO",
      accountingIntegrationEnabled: params.accountingIntegrationEnabled,
      automaticAccountingEnabled: params.automaticAccountingEnabled,
    });

    return {
      success: true,
      accountingEvent: accountingPersistence.accountingEvent,
      paymentId: accountingPersistence.paymentId ?? endorsement.paymentId,
      newPendingBalance: truncateMoney(Number(endorsement.newPendingBalance)),
      newStatus: endorsement.newStatus,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo endosar los cheques";

    return {
      success: false,
      error: message,
      code: mapEndorsementErrorCode(message),
    };
  }
}

function requiresTreasuryChecksPermission(
  input: RegisterPaymentInput
): boolean {
  if (input.type === "payable") {
    return input.paymentMethod === "cheque_endosado";
  }
  return input.paymentMethod === "cheque" || input.paymentMethod === "e-cheq";
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: validates payment methods and dispatches the collection or payable workflow.
export async function registerPaymentAction(
  rawInput: RegisterPaymentInput
): Promise<RegisterPaymentResult> {
  await guardOrganizationPermissionAccess(
    rawInput.orgSlug,
    "collections.manage"
  );

  if (requiresTreasuryChecksPermission(rawInput)) {
    await guardOrganizationPermissionAccess(
      rawInput.orgSlug,
      "treasury.checks.manage"
    );
  }

  const org = await getOrganizationBySlug(rawInput.orgSlug);

  if (!org?.id) {
    return {
      success: false,
      error: "Organización no encontrada",
      code: "organization_not_found",
    };
  }

  const amount = truncateMoney(Number(rawInput.amount));
  const creditAmount = truncateMoney(Number(rawInput.creditAmount ?? 0));

  const parsedWithholdings = withholdingsSchema.safeParse(
    rawInput.withholdings ?? []
  );
  if (
    !parsedWithholdings.success ||
    (rawInput.type !== "receivable" && parsedWithholdings.data.length > 0)
  ) {
    return {
      success: false,
      error: "Retenciones inválidas",
      code: "invalid_amount",
    };
  }
  const input = { ...rawInput, withholdings: parsedWithholdings.data };
  const withheld = withholdingTotal(input.withholdings);
  if (
    withheld > 0 &&
    amount <= 0 &&
    (input.paymentMethod === "cheque" || input.paymentMethod === "e-cheq")
  ) {
    return {
      success: false,
      error: "El cheque recibido debe tener un importe mayor a cero",
      code: "invalid_amount",
    };
  }
  const amountError =
    Number(input.creditAmount ?? 0) < 0 ||
    !Number.isFinite(Number(input.creditAmount ?? 0)) ||
    !Number.isFinite(Number(input.amount))
      ? {
          success: false as const,
          error: "El crédito debe ser mayor o igual a cero",
          code: "invalid_amount" as const,
        }
      : validatePaymentAmounts(amount, creditAmount + withheld);
  if (amountError) {
    return amountError;
  }

  const issuedCheckError = validateIssuedCheck(input);
  if (issuedCheckError) {
    return {
      success: false,
      error: issuedCheckError,
      code: "invalid_check_data",
    };
  }

  const endorsedChecksError = validateEndorsedChecks(input);
  if (endorsedChecksError) {
    return {
      success: false,
      error: endorsedChecksError,
      code: "invalid_check_data",
    };
  }

  const receivedCheckError = validateReceivedCheck(input);
  if (receivedCheckError) {
    return {
      success: false,
      error: receivedCheckError,
      code: "invalid_check_data",
    };
  }

  const supabase = await createClient();
  const paymentDate = toDateOnly(input.paymentDate);
  const referenceNumber = sanitize(input.referenceNumber);
  const notes = sanitize(input.notes);
  const paymentMethodValue = resolvePaymentMethod(input.paymentMethod);
  const accountingIntegrationEnabled = await isAccountingIntegrationEnabled(
    input.orgSlug
  );
  const orgSettings = await getOrgSettings(input.orgSlug);
  const automaticAccountingEnabled = orgSettings.automatic_accounting_enabled;

  try {
    if (input.type === "receivable") {
      return await applyReceivablePayment({
        supabase,
        orgId: org.id,
        input,
        amount,
        creditAmount,
        paymentDate,
        referenceNumber,
        notes,
        paymentMethodValue,
        supplierDifferentiatedCredits: org.supplier_differentiated_credits,
        accountingIntegrationEnabled,
        automaticAccountingEnabled,
        commissionsEnabled: org.commissions_enabled ?? false,
      });
    }

    return await applyPayablePayment({
      supabase,
      orgId: org.id,
      input,
      amount,
      creditAmount,
      paymentDate,
      referenceNumber,
      notes,
      paymentMethodValue,
      accountingIntegrationEnabled,
      automaticAccountingEnabled,
    });
  } catch (error) {
    // Error registrando pago
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Error inesperado al registrar el pago",
    };
  }
}
