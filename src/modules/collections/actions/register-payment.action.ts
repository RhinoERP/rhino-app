"use server";

import { revalidatePath } from "next/cache";
import { buildCobro, buildOrdenPago } from "@/lib/accounting-client";
import {
  confirmAccountingEvent,
  createChequeEmitidoServer,
  createChequeRecibidoServer,
  endorseReceivedChecksForPayableServer,
  previewAccountingEvent,
} from "@/lib/accounting-server";
import { truncateMoney } from "@/lib/decimal";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { requireAuth } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { isAccountingIntegrationEnabled } from "@/modules/accounting/service/accounting-integration.service";
import type { AnyEvento } from "@/modules/accounting/types";
import { deriveReceivableCreditSupplier } from "@/modules/collections/service/collections.service";
import {
  type AppliedCustomerCredit,
  type AppliedSupplierCredit,
  restoreCustomerCreditBalances,
  restoreSupplierCreditBalances,
  rollbackCustomerCreditApplications,
} from "@/modules/collections/service/credit-restoration.service";
import {
  mutateWithholdingPayment,
  WithholdingMutationError,
} from "@/modules/collections/service/withholding-payment.service";
import {
  assertPaymentExchangeRate,
  type PaymentCurrencyFields,
  resolvePaymentCurrencyFields,
} from "@/modules/collections/utils/payment-currency";
import {
  NO_PAYABLE_INVOICE_RATE_MESSAGE,
  NO_RECEIVABLE_INVOICE_RATE_MESSAGE,
  resolvePayableExchangeRate,
  resolveReceivableExchangeRate,
} from "@/modules/collections/utils/payment-rate";
import {
  type Withholding,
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

type PaymentInsertRow = {
  id: string;
  organization_id: string;
  account_receivable_id?: string | null;
  account_payable_id?: string | null;
  amount: number;
  currency?: string;
  exchange_rate?: number | null;
  amount_ars?: number | null;
  payment_method: string;
  payment_date: string;
  reference_number?: string | null;
};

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

const sumRemainingAmounts = (credits: Array<{ remaining_amount: number }>) =>
  credits.reduce(
    (sum, credit) =>
      truncateMoney(sum + truncateMoney(Number(credit.remaining_amount ?? 0))),
    0
  );

function getSupplierCreditScopeError(
  supplierDifferentiatedCredits: boolean | undefined,
  supplierId: string | null | undefined
) {
  return supplierDifferentiatedCredits && !supplierId
    ? "No se pudo determinar el proveedor asociado a esta venta. No se pueden aplicar créditos."
    : null;
}

type ApplyCustomerCreditsResult =
  | { success: true; applications: AppliedCustomerCredit[] }
  | { success: false; error: string };

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: credit application validates availability, mutates balances and records applications.
async function applyCustomerCredits({
  supabase,
  orgId,
  customerId,
  creditToApply,
  accountReceivableId,
  paymentDate,
  referenceNumber,
  notes,
  supplierId,
  supplierDifferentiatedCredits,
  customerCreditId,
  currency,
}: {
  supabase: SupabaseServerClient;
  orgId: string;
  customerId: string;
  creditToApply: number;
  accountReceivableId: string | null;
  paymentDate: string;
  referenceNumber: string | null;
  notes: string | null;
  supplierId?: string | null;
  supplierDifferentiatedCredits?: boolean;
  customerCreditId?: string | null;
  currency: string;
}): Promise<ApplyCustomerCreditsResult> {
  if (creditToApply <= 0) {
    return { success: true, applications: [] };
  }

  let query = supabase
    .from("customer_credits")
    .select("id, remaining_amount")
    .eq("organization_id", orgId)
    .eq("customer_id", customerId)
    .eq("currency", currency)
    .gt("remaining_amount", 0)
    .order("created_at", { ascending: true });

  if (customerCreditId) {
    query = query.eq("id", customerCreditId);
  }

  const supplierScopeError = getSupplierCreditScopeError(
    supplierDifferentiatedCredits,
    supplierId
  );
  if (supplierScopeError) {
    return { success: false, error: supplierScopeError };
  }
  if (supplierDifferentiatedCredits) {
    query = query.eq("supplier_id", supplierId as string);
  }

  const { data: credits, error: creditsError } = await query;

  if (creditsError || !credits) {
    return {
      success: false,
      error: "No se pudo obtener los créditos disponibles",
    };
  }

  const totalAvailable = sumRemainingAmounts(credits);

  if (totalAvailable < creditToApply) {
    return {
      success: false,
      error: `Crédito insuficiente. Disponible: $${truncateMoney(totalAvailable).toFixed(2)}`,
    };
  }

  let remainingToApply = creditToApply;
  const appliedCredits: Array<{ customerCreditId: string; amount: number }> =
    [];

  for (const credit of credits) {
    if (remainingToApply <= 0) {
      break;
    }

    const availableAmount = truncateMoney(Number(credit.remaining_amount ?? 0));
    const amountToUse = truncateMoney(
      Math.min(remainingToApply, availableAmount)
    );
    const newRemaining = truncateMoney(
      Math.max(0, availableAmount - amountToUse)
    );

    const { error: updateCreditError } = await supabase
      .from("customer_credits")
      .update({
        remaining_amount: truncateMoney(newRemaining),
      })
      .eq("id", credit.id)
      .eq("organization_id", orgId);

    if (updateCreditError) {
      const rollbackError = await restoreCustomerCreditBalances({
        supabase,
        orgId,
        credits: appliedCredits,
      });
      return {
        success: false,
        error: rollbackError
          ? `Error al aplicar crédito: ${updateCreditError.message} ${rollbackError}`
          : `Error al aplicar crédito: ${updateCreditError.message}`,
      };
    }

    remainingToApply = truncateMoney(remainingToApply - amountToUse);
    appliedCredits.push({
      customerCreditId: credit.id,
      amount: amountToUse,
    });
  }

  const applicationRows = appliedCredits.map((application) => ({
    id: crypto.randomUUID(),
    organization_id: orgId,
    customer_id: customerId,
    customer_credit_id: application.customerCreditId,
    account_receivable_id: accountReceivableId,
    amount: application.amount,
    payment_date: paymentDate,
    reference_number: referenceNumber,
    notes,
  }));

  const { error: insertError } = await supabase
    .from("customer_credit_applications")
    .insert(applicationRows);

  if (insertError) {
    const rollbackError = await restoreCustomerCreditBalances({
      supabase,
      orgId,
      credits: appliedCredits,
    });
    return {
      success: false,
      error: rollbackError
        ? `Error al registrar aplicacion de credito: ${insertError.message} ${rollbackError}`
        : `Error al registrar aplicacion de credito: ${insertError.message}`,
    };
  }

  return {
    success: true,
    applications: applicationRows.map((application) => ({
      applicationId: application.id,
      customerCreditId: application.customer_credit_id,
      amount: application.amount,
    })),
  };
}

const createCustomerOverpaymentCredit = async (params: {
  supabase: SupabaseServerClient;
  orgId: string;
  customerId: string;
  supplierId: string | null;
  paymentId?: string;
  creditGenerated: number;
  notes: string | null;
  currency: string;
}) => {
  if (params.creditGenerated <= 0) {
    return;
  }

  await params.supabase.from("customer_credits").insert({
    organization_id: params.orgId,
    customer_id: params.customerId,
    supplier_id: params.supplierId,
    amount: params.creditGenerated,
    remaining_amount: params.creditGenerated,
    currency: params.currency,
    source_payment_id: params.paymentId ?? null,
    notes: params.notes
      ? `Saldo a favor por sobrepago — ${params.notes}`
      : "Saldo a favor por sobrepago",
  });
};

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

const createSupplierOverpaymentCredit = async (params: {
  supabase: SupabaseServerClient;
  orgId: string;
  supplierId: string;
  creditGenerated: number;
  notes: string | null;
  currency: string;
}) => {
  if (params.creditGenerated <= 0) {
    return;
  }

  await params.supabase.from("supplier_credits" as never).insert({
    organization_id: params.orgId,
    supplier_id: params.supplierId,
    amount: params.creditGenerated,
    remaining_amount: params.creditGenerated,
    currency: params.currency === "USD" ? "USD" : "ARS",
    source_payment_id: null,
    notes: params.notes
      ? `Saldo a favor por sobrepago — ${params.notes}`
      : "Saldo a favor por sobrepago",
  } as never);
};

type ApplySupplierCreditsResult =
  | { success: true; applied: AppliedSupplierCredit[] }
  | { success: false; error: string };

const applySupplierCredits = async ({
  supabase,
  orgId,
  supplierId,
  creditToApply,
  currency,
}: {
  supabase: SupabaseServerClient;
  orgId: string;
  supplierId: string;
  creditToApply: number;
  currency: string;
}): Promise<ApplySupplierCreditsResult> => {
  if (creditToApply <= 0) {
    return { success: true, applied: [] };
  }

  const { data: credits, error: creditsError } = await supabase
    .from("supplier_credits" as never)
    .select("id, remaining_amount")
    .eq("organization_id", orgId)
    .eq("supplier_id", supplierId)
    .eq("currency", currency)
    .gt("remaining_amount", 0)
    .order("created_at", { ascending: true });

  if (creditsError || !credits) {
    return {
      success: false,
      error: "No se pudo obtener los créditos disponibles",
    };
  }

  const totalAvailable = sumRemainingAmounts(
    credits as Array<{ remaining_amount: number }>
  );

  if (totalAvailable < creditToApply) {
    return {
      success: false,
      error: `Crédito insuficiente. Disponible: $${truncateMoney(totalAvailable).toFixed(2)}`,
    };
  }

  let remainingToApply = creditToApply;
  const applied: AppliedSupplierCredit[] = [];

  for (const credit of credits as Array<{
    id: string;
    remaining_amount: number;
  }>) {
    if (remainingToApply <= 0) {
      break;
    }

    const availableAmount = truncateMoney(Number(credit.remaining_amount ?? 0));
    const amountToUse = truncateMoney(
      Math.min(remainingToApply, availableAmount)
    );
    const newRemaining = truncateMoney(
      Math.max(0, availableAmount - amountToUse)
    );

    const { error: updateCreditError } = await supabase
      .from("supplier_credits" as never)
      .update({
        remaining_amount: truncateMoney(newRemaining),
      } as never)
      .eq("id", credit.id)
      .eq("organization_id", orgId);

    if (updateCreditError) {
      const rollbackError = await restoreSupplierCreditBalances({
        supabase,
        orgId,
        credits: applied,
      });
      return {
        success: false,
        error: rollbackError
          ? `Error al aplicar crédito: ${updateCreditError.message} ${rollbackError}`
          : `Error al aplicar crédito: ${updateCreditError.message}`,
      };
    }

    remainingToApply = truncateMoney(remainingToApply - amountToUse);
    applied.push({
      supplierCreditId: credit.id,
      amount: amountToUse,
    });
  }

  return { success: true, applied };
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: payment creation coordinates transactional settlement, treasury, commissions, and accounting.
async function createReceivablePaymentWithAccounting(params: {
  supabase: SupabaseServerClient;
  orgId: string;
  receivable: {
    id: string;
    customer_id: string;
    sales_order_id?: string | null;
  };
  amount: number;
  currencyFields: PaymentCurrencyFields;
  paymentMethod: PaymentMethod;
  paymentMethodValue: Database["public"]["Enums"]["payment_method_type"];
  paymentDate: string;
  referenceNumber: string | null;
  notes: string | null;
  receivedCheckData?: NonNullable<RegisterPaymentInput["receivedCheckData"]>;
  accountingIntegrationEnabled: boolean;
  automaticAccountingEnabled: boolean;
  commissionsEnabled: boolean;
  withholdingSettlement?: {
    items: Withholding[];
    paymentId: string;
    expectedPending: number;
    creditIds: string[];
  };
}): Promise<
  | {
      success: true;
      accountingEvent?: AnyEvento;
      accountingInformalEntryId?: string;
      paymentId: string;
    }
  | {
      success: false;
      error: string;
      paymentRolledBack: boolean;
    }
> {
  const paymentValues = {
    organization_id: params.orgId,
    account_receivable_id: params.receivable.id,
    amount: truncateMoney(params.amount),
    currency: params.currencyFields.currency,
    exchange_rate: params.currencyFields.exchangeRate,
    amount_ars: params.currencyFields.amountArs,
    payment_method: params.paymentMethodValue,
    payment_date: params.paymentDate,
    reference_number: params.referenceNumber,
    notes: params.notes,
  };
  let insertedPayment: PaymentInsertRow | null = null;
  let insertError: { message: string } | null = null;
  if (params.withholdingSettlement) {
    try {
      const result = await mutateWithholdingPayment(params.supabase, {
        orgId: params.orgId,
        accountId: params.receivable.id,
        paymentId: params.withholdingSettlement.paymentId,
        action: "create",
        payment: {
          ...paymentValues,
          withholdings: params.withholdingSettlement.items,
        },
        expectedPending: params.withholdingSettlement.expectedPending,
        creditIds: params.withholdingSettlement.creditIds,
      });
      insertedPayment = result.payment;
    } catch (error) {
      if (error instanceof WithholdingMutationError && error.definitive) {
        insertError = { message: error.message };
      } else {
        // Resolve an ambiguous transport failure using the reserved payment ID
        // before reversing credits or attempting another write.
        const verification = await params.supabase
          .from("receivable_payments")
          .select(
            "id, organization_id, account_receivable_id, amount, payment_method, payment_date, reference_number"
          )
          .eq("id", params.withholdingSettlement.paymentId)
          .eq("organization_id", params.orgId)
          .maybeSingle();
        if (
          verification.data?.account_receivable_id === params.receivable.id &&
          Number(verification.data.amount) === params.amount
        ) {
          insertedPayment = verification.data as PaymentInsertRow;
        } else {
          return {
            success: false,
            paymentRolledBack: false,
            error:
              "No se pudo confirmar el estado de la cobranza. Revisá el historial antes de reintentar.",
          };
        }
      }
    }
  } else {
    const result = await params.supabase
      .from("receivable_payments")
      .insert(paymentValues)
      .select(
        "id, organization_id, account_receivable_id, amount, payment_method, payment_date, reference_number"
      )
      .single();
    insertedPayment = result.data as PaymentInsertRow | null;
    insertError = result.error;
  }

  if (insertError || !insertedPayment) {
    return {
      success: false,
      error: `No se pudo registrar el pago: ${insertError?.message ?? "Sin respuesta"}`,
      paymentRolledBack: true,
    };
  }

  const payment = insertedPayment as PaymentInsertRow;

  if (params.receivedCheckData) {
    const receivedCheckResult = await persistReceivedCheckForPayment({
      supabase: params.supabase,
      orgId: params.orgId,
      payment,
      customerId: params.receivable.customer_id,
      paymentMethod: params.paymentMethod,
      faceAmountArs: params.currencyFields.amountArs,
      receivedCheckData: params.receivedCheckData,
      withholdingSettlement: Boolean(params.withholdingSettlement),
    });
    if (!receivedCheckResult.success) {
      return receivedCheckResult;
    }
  }

  if (params.commissionsEnabled && payment.account_receivable_id) {
    await generateCommissions(params.supabase, params.orgId, [
      {
        id: payment.id,
        account_receivable_id: payment.account_receivable_id,
        amount: resolvePaymentCurrencyFields(
          params.currencyFields.currency,
          params.amount + withholdingTotal(params.withholdingSettlement?.items),
          params.currencyFields.exchangeRate
        ).amountArs,
      },
    ]);
  }

  if (!params.accountingIntegrationEnabled) {
    return {
      success: true,
      paymentId: payment.id,
    };
  }

  const builtAccountingEvent = buildCobro(
    {
      ...payment,
      amount: params.currencyFields.amountArs,
      payment_method: toBuilderPaymentMethod(payment.payment_method),
    },
    {
      customer_id: params.receivable.customer_id,
      sales_order_id: params.receivable.sales_order_id ?? null,
    },
    {
      ...(params.currencyFields.currency === "USD"
        ? {
            moneda: "USD" as const,
            tipoCambio: params.currencyFields.exchangeRate,
            montoUSD: truncateMoney(
              params.amount +
                withholdingTotal(params.withholdingSettlement?.items)
            ),
          }
        : {}),
      withholdings: params.withholdingSettlement?.items,
    }
  );

  const accountingPersistence = await persistPaymentAccounting({
    supabase: params.supabase,
    orgId: params.orgId,
    paymentTable: "receivable_payments",
    paymentId: payment.id,
    accountingEvent: builtAccountingEvent,
    sourceType: "COBRO",
    accountingIntegrationEnabled: params.accountingIntegrationEnabled,
    automaticAccountingEnabled: params.automaticAccountingEnabled,
  });

  return {
    success: true,
    accountingEvent: accountingPersistence.accountingEvent,
    paymentId: accountingPersistence.paymentId ?? payment.id,
  };
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: failed cheque registration must compensate the correct payment and credit effects.
async function persistReceivedCheckForPayment(params: {
  supabase: SupabaseServerClient;
  orgId: string;
  payment: PaymentInsertRow;
  customerId: string;
  paymentMethod: PaymentMethod;
  faceAmountArs: number;
  receivedCheckData: NonNullable<RegisterPaymentInput["receivedCheckData"]>;
  withholdingSettlement?: boolean;
}): Promise<
  | { success: true }
  | { success: false; error: string; paymentRolledBack: boolean }
> {
  try {
    await createChequeRecibidoServer({
      orgId: params.orgId,
      numeroCheque: params.receivedCheckData.numeroCheque,
      bancoEmisor: params.receivedCheckData.bancoEmisor,
      importe: truncateMoney(params.faceAmountArs).toFixed(4),
      fechaEmision: params.receivedCheckData.fechaEmision,
      fechaVencimiento: params.receivedCheckData.fechaVencimiento,
      tipo: params.paymentMethod === "e-cheq" ? "ECH" : "CDF",
      librador: sanitize(params.receivedCheckData.librador) ?? undefined,
      libradorId: params.customerId,
      notas: sanitize(params.receivedCheckData.notas) ?? undefined,
      receivablePaymentId: params.payment.id,
    });
    return { success: true };
  } catch (error) {
    if (params.withholdingSettlement) {
      try {
        await mutateWithholdingPayment(createAdminClient(), {
          orgId: params.orgId,
          accountId: params.payment.account_receivable_id as string,
          paymentId: params.payment.id,
          action: "rollback",
        });
      } catch {
        return {
          success: false,
          error:
            "El cheque no se registró y la cobranza requiere revisión manual. No vuelvas a intentarlo.",
          paymentRolledBack: false,
        };
      }
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "No se pudo registrar el cheque recibido",
        paymentRolledBack: true,
      };
    }
    const { data: rolledBackPayment, error: rollbackError } =
      await params.supabase
        .from("receivable_payments")
        .delete()
        .eq("id", params.payment.id)
        .eq("organization_id", params.orgId)
        .select("id")
        .maybeSingle();

    if (rollbackError || !rolledBackPayment) {
      return {
        success: false,
        error:
          "El cheque no se registró y la cobranza requiere revisión manual. No vuelvas a intentarlo.",
        paymentRolledBack: false,
      };
    }

    return {
      success: false,
      error:
        error instanceof Error
          ? `No se pudo registrar el cheque recibido: ${error.message}`
          : "No se pudo registrar el cheque recibido",
      paymentRolledBack: true,
    };
  }
}

async function persistIssuedCheckForPayment(params: {
  supabase: SupabaseServerClient;
  orgId: string;
  payment: PaymentInsertRow;
  supplierId: string;
  faceAmountArs: number;
  paymentMethod: PaymentMethod;
  issuedCheckData: NonNullable<RegisterPaymentInput["issuedCheckData"]>;
}): Promise<
  | { success: true }
  | { success: false; error: string; paymentRolledBack: boolean }
> {
  try {
    await createChequeEmitidoServer({
      orgId: params.orgId,
      cuentaBancariaId: params.issuedCheckData.cuentaBancariaId,
      numeroCheque: params.issuedCheckData.numeroCheque,
      importe: truncateMoney(params.faceAmountArs).toFixed(4),
      fechaEmision: params.issuedCheckData.fechaEmision,
      fechaDebito: params.issuedCheckData.fechaDebito,
      beneficiario: params.issuedCheckData.beneficiario,
      beneficiarioId: params.supplierId,
      tipo: params.paymentMethod === "e-cheq" ? "ECH" : "CDF",
      notas: params.issuedCheckData.notas,
      referenciaPagoId: params.payment.id,
      referenciaPagoTabla: "payable_payments",
    });
    return { success: true };
  } catch (error) {
    const { data: rolledBackPayment, error: rollbackError } =
      await params.supabase
        .from("payable_payments" as never)
        .delete()
        .eq("id", params.payment.id)
        .eq("organization_id", params.orgId)
        .select("id")
        .maybeSingle();

    if (rollbackError || !rolledBackPayment) {
      return {
        success: false,
        error:
          "El cheque no se registró y el pago requiere revisión manual. No vuelvas a intentarlo.",
        paymentRolledBack: false,
      };
    }

    return {
      success: false,
      error:
        error instanceof Error
          ? `No se pudo registrar el cheque propio: ${error.message}`
          : "No se pudo registrar el cheque propio",
      paymentRolledBack: true,
    };
  }
}

async function createPayablePaymentWithAccounting(params: {
  supabase: SupabaseServerClient;
  orgId: string;
  payableAccount: {
    id: string;
    supplier_id: string;
    purchase_order_id?: string | null;
  };
  amount: number;
  currencyFields: PaymentCurrencyFields;
  paymentMethod: PaymentMethod;
  paymentMethodValue: Database["public"]["Enums"]["payment_method_type"];
  paymentDate: string;
  referenceNumber: string | null;
  notes: string | null;
  issuedCheckData?: NonNullable<RegisterPaymentInput["issuedCheckData"]>;
  accountingIntegrationEnabled: boolean;
  automaticAccountingEnabled: boolean;
}): Promise<
  | {
      success: true;
      accountingEvent?: AnyEvento;
      paymentId: string;
    }
  | {
      success: false;
      error: string;
      paymentRolledBack: boolean;
    }
> {
  const { data: insertedPayment, error: insertError } = await params.supabase
    .from("payable_payments" as never)
    .insert({
      organization_id: params.orgId,
      account_payable_id: params.payableAccount.id,
      amount: truncateMoney(params.amount),
      currency: params.currencyFields.currency,
      exchange_rate: params.currencyFields.exchangeRate,
      amount_ars: params.currencyFields.amountArs,
      payment_method: params.paymentMethodValue,
      payment_date: params.paymentDate,
      reference_number: params.referenceNumber,
      notes: params.notes,
    } as never)
    .select(
      "id, organization_id, account_payable_id, amount, payment_method, payment_date, reference_number"
    )
    .single();

  if (insertError) {
    return {
      success: false,
      error: `No se pudo registrar el pago: ${insertError.message}`,
      paymentRolledBack: true,
    };
  }

  const payment = insertedPayment as PaymentInsertRow;

  if (params.issuedCheckData) {
    const issuedCheckResult = await persistIssuedCheckForPayment({
      supabase: params.supabase,
      orgId: params.orgId,
      payment,
      supplierId: params.payableAccount.supplier_id,
      faceAmountArs: params.currencyFields.amountArs,
      paymentMethod: params.paymentMethod,
      issuedCheckData: params.issuedCheckData,
    });
    if (!issuedCheckResult.success) {
      return issuedCheckResult;
    }
  }

  if (!params.accountingIntegrationEnabled) {
    return {
      success: true,
      paymentId: payment.id,
    };
  }

  const builtAccountingEvent = buildOrdenPago(
    {
      ...payment,
      amount: params.currencyFields.amountArs,
      payment_method: toBuilderPaymentMethod(payment.payment_method),
    },
    {
      supplier_id: params.payableAccount.supplier_id,
      purchase_order_id: params.payableAccount.purchase_order_id ?? null,
    },
    params.currencyFields.currency === "USD"
      ? {
          moneda: "USD",
          tipoCambio: params.currencyFields.exchangeRate,
          montoUSD: truncateMoney(params.amount),
        }
      : undefined
  );

  const accountingPersistence = await persistPaymentAccounting({
    supabase: params.supabase,
    orgId: params.orgId,
    paymentTable: "payable_payments",
    paymentId: payment.id,
    accountingEvent: builtAccountingEvent,
    sourceType: "ORDEN_PAGO",
    accountingIntegrationEnabled: params.accountingIntegrationEnabled,
    automaticAccountingEnabled: params.automaticAccountingEnabled,
  });

  return {
    success: true,
    accountingEvent: accountingPersistence.accountingEvent,
    paymentId: accountingPersistence.paymentId ?? payment.id,
  };
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: receivable payment applies credits, reconciles balance and validates currency fields.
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
  const withholdingPaymentId =
    withheld > 0 ? (input.operationId ?? crypto.randomUUID()) : undefined;
  if (withholdingPaymentId) {
    const { data: existing, error: lookupError } = await supabase
      .from("receivable_payments")
      .select("id")
      .eq("id", withholdingPaymentId)
      .eq("organization_id", orgId)
      .maybeSingle();
    if (lookupError) {
      return { success: false, error: lookupError.message };
    }
    if (existing) {
      return {
        success: false,
        error:
          "Esta cobranza ya fue registrada. Revisá el historial antes de reintentar.",
      };
    }
  }
  const totals = computePaymentTotals({
    pendingBalance,
    totalAmount,
    amount: truncateMoney(amount + withheld),
    creditAmount,
  });

  if (!totals.success) {
    return {
      success: false,
      error: totals.error,
      code: totals.code,
    };
  }

  const { creditToApply, newPendingBalance, newStatus, creditGenerated } =
    totals;

  let accountingEvent: AnyEvento | undefined;
  let paymentId: string | undefined;

  let creditSupplierId: string | null = null;
  if (supplierDifferentiatedCredits) {
    creditSupplierId = await deriveReceivableCreditSupplier(
      input.orgSlug,
      receivable.id
    );
  }

  const creditResult = await applyCustomerCredits({
    supabase,
    orgId,
    customerId: receivable.customer_id,
    creditToApply,
    accountReceivableId: receivable.id,
    paymentDate,
    referenceNumber,
    notes,
    supplierId: creditSupplierId,
    supplierDifferentiatedCredits,
    customerCreditId: input.customerCreditId,
    currency: receivable.currency ?? "ARS",
  });

  if (!creditResult.success) {
    return {
      success: false,
      error: creditResult.error,
    };
  }

  if (amount > 0 || withheld > 0) {
    const effectiveExchangeRate = await resolveReceivableExchangeRate({
      supabase,
      orgId,
      receivable,
    });
    const exchangeRateError = assertPaymentExchangeRate(
      receivable.currency,
      amount + withheld,
      effectiveExchangeRate
    );
    if (exchangeRateError) {
      const exchangeRateFailureMessage =
        (receivable.currency ?? "ARS") === "USD"
          ? NO_RECEIVABLE_INVOICE_RATE_MESSAGE
          : exchangeRateError;
      const rollbackError = await rollbackCustomerCreditApplications({
        supabase,
        orgId,
        applications: creditResult.applications,
      });
      return {
        success: false,
        error: rollbackError
          ? `${exchangeRateFailureMessage} ${rollbackError}`
          : exchangeRateFailureMessage,
        code: "exchange_rate_required",
      };
    }

    const currencyFields = resolvePaymentCurrencyFields(
      receivable.currency,
      amount,
      effectiveExchangeRate
    );
    const paymentPersistence = await createReceivablePaymentWithAccounting({
      supabase,
      orgId,
      receivable,
      amount,
      currencyFields,
      paymentMethod: input.paymentMethod,
      paymentMethodValue,
      paymentDate,
      referenceNumber,
      notes,
      receivedCheckData:
        input.paymentMethod === "cheque" || input.paymentMethod === "e-cheq"
          ? input.receivedCheckData
          : undefined,
      accountingIntegrationEnabled,
      automaticAccountingEnabled,
      commissionsEnabled,
      withholdingSettlement: withholdingPaymentId
        ? {
            items: input.withholdings ?? [],
            paymentId: withholdingPaymentId,
            expectedPending: Number(receivable.pending_balance ?? 0),
            creditIds: creditResult.applications.map(
              (application) => application.applicationId
            ),
          }
        : undefined,
    });

    if (!paymentPersistence.success) {
      if (paymentPersistence.paymentRolledBack) {
        const rollbackError = await rollbackCustomerCreditApplications({
          supabase,
          orgId,
          applications: creditResult.applications,
        });
        if (rollbackError) {
          return {
            success: false,
            error: `${paymentPersistence.error} ${rollbackError}`,
          };
        }
      }

      return {
        success: false,
        error: paymentPersistence.error,
      };
    }

    accountingEvent = paymentPersistence.accountingEvent;
    paymentId = paymentPersistence.paymentId;
  }

  const { error: updateError } = withholdingPaymentId
    ? { error: null }
    : await supabase
        .from("accounts_receivable")
        .update({
          pending_balance: truncateMoney(newPendingBalance),
          status: toReceivableStatus(newStatus),
          updated_at: new Date().toISOString(),
        })
        .eq("id", receivable.id)
        .eq("organization_id", orgId);

  if (updateError) {
    return {
      success: false,
      error: `No se pudo actualizar el saldo: ${updateError.message}`,
    };
  }

  await createCustomerOverpaymentCredit({
    supabase,
    orgId,
    customerId: receivable.customer_id,
    supplierId: creditSupplierId,
    paymentId,
    creditGenerated,
    notes,
    currency: receivable.currency ?? "ARS",
  });

  await syncSalesAdvanceAfterReceivablePayment({
    supabase,
    orgId,
    saleId: receivable.sales_order_id,
    nextStatus: newStatus,
    paymentId,
  });

  if (!accountingEvent) {
    revalidatePath(`/org/${input.orgSlug}/cobranzas`);
  }

  return {
    success: true,
    newPendingBalance,
    newStatus,
    creditGenerated: creditGenerated > 0 ? creditGenerated : undefined,
    accountingEvent,
    paymentId,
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

  const { creditToApply, newPendingBalance, newStatus, creditGenerated } =
    totals;
  const creditResult = await applySupplierCredits({
    supabase: params.supabase,
    orgId: params.orgId,
    supplierId: params.payableAccount.supplier_id,
    creditToApply,
    currency: params.payableAccount.currency ?? "ARS",
  });

  if (!creditResult.success) {
    return {
      success: false,
      error: creditResult.error,
    };
  }

  let accountingEvent: AnyEvento | undefined;
  let paymentId: string | undefined;

  if (params.amount > 0) {
    const effectiveExchangeRate = await resolvePayableExchangeRate({
      supabase: params.supabase,
      orgId: params.orgId,
      payable: params.payableAccount,
    });
    const exchangeRateError = assertPaymentExchangeRate(
      params.payableAccount.currency,
      params.amount,
      effectiveExchangeRate
    );
    if (exchangeRateError) {
      const exchangeRateFailureMessage =
        (params.payableAccount.currency ?? "ARS") === "USD"
          ? NO_PAYABLE_INVOICE_RATE_MESSAGE
          : exchangeRateError;
      const rollbackError = await restoreSupplierCreditBalances({
        supabase: params.supabase,
        orgId: params.orgId,
        credits: creditResult.applied,
      });
      return {
        success: false,
        error: rollbackError
          ? `${exchangeRateFailureMessage} ${rollbackError}`
          : exchangeRateFailureMessage,
        code: "exchange_rate_required",
      };
    }

    const currencyFields = resolvePaymentCurrencyFields(
      params.payableAccount.currency,
      params.amount,
      effectiveExchangeRate
    );
    const paymentPersistence = await createPayablePaymentWithAccounting({
      supabase: params.supabase,
      orgId: params.orgId,
      payableAccount: params.payableAccount,
      amount: params.amount,
      currencyFields,
      paymentMethod: params.input.paymentMethod,
      paymentMethodValue: params.paymentMethodValue,
      paymentDate: params.paymentDate,
      referenceNumber: params.referenceNumber,
      notes: params.notes,
      issuedCheckData:
        params.input.paymentMethod === "cheque" ||
        params.input.paymentMethod === "e-cheq"
          ? params.input.issuedCheckData
          : undefined,
      accountingIntegrationEnabled: params.accountingIntegrationEnabled,
      automaticAccountingEnabled: params.automaticAccountingEnabled,
    });

    if (!paymentPersistence.success) {
      if (paymentPersistence.paymentRolledBack) {
        const rollbackError = await restoreSupplierCreditBalances({
          supabase: params.supabase,
          orgId: params.orgId,
          credits: creditResult.applied,
        });
        if (rollbackError) {
          return {
            success: false,
            error: `${paymentPersistence.error} ${rollbackError}`,
          };
        }
      }

      return {
        success: false,
        error: paymentPersistence.error,
      };
    }

    accountingEvent = paymentPersistence.accountingEvent;
    paymentId = paymentPersistence.paymentId;
  }

  const { error: updateError } = await params.supabase
    .from("accounts_payable" as never)
    .update({
      pending_balance: truncateMoney(newPendingBalance),
      status: newStatus,
    } as never)
    .eq("id", params.payableAccount.id)
    .eq("organization_id", params.orgId);

  if (updateError) {
    return {
      success: false,
      error: `No se pudo actualizar el saldo: ${updateError.message}`,
    };
  }

  if (!accountingEvent) {
    revalidatePath(`/org/${params.input.orgSlug}/cobranzas`);
  }

  await createSupplierOverpaymentCredit({
    supabase: params.supabase,
    orgId: params.orgId,
    supplierId: params.payableAccount.supplier_id,
    creditGenerated,
    notes: params.notes,
    currency: params.payableAccount.currency ?? "ARS",
  });

  return {
    success: true,
    newPendingBalance,
    newStatus,
    creditGenerated: creditGenerated > 0 ? creditGenerated : undefined,
    accountingEvent,
    paymentId,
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

export async function markPaymentAccountingJournalAction(input: {
  orgSlug: string;
  type: RegisterPaymentInput["type"];
  paymentId: string;
  journalEntryId: string;
}): Promise<{ success: true } | { success: false; error: string }> {
  try {
    await requireAuth();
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
