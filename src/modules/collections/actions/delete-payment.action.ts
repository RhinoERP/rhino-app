"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  mutatePayableSettlement,
  mutateReceivableSettlement,
} from "@/modules/collections/service/payment-settlement.service";
import { isCheckPaymentMethod } from "@/modules/collections/utils/check-payment-method";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";
import type { CollectionAccountStatus } from "../types";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

type PayablePaymentRow = {
  id: string;
  amount: number | null;
  account_payable_id: string;
  organization_id: string;
  payment_method: string;
};

export type DeletePaymentInput = {
  orgSlug: string;
  paymentId: string;
  accountId: string;
  type: "receivable" | "payable";
};

export type DeletePaymentResult =
  | {
      success: true;
      newPendingBalance: number;
      newStatus: CollectionAccountStatus;
    }
  | {
      success: false;
      error: string;
      code?:
        | "organization_not_found"
        | "payment_not_found"
        | "account_not_found";
    };

async function deleteReceivablePayment({
  supabase,
  orgId,
  paymentId,
  accountId,
}: {
  supabase: SupabaseServerClient;
  orgId: string;
  paymentId: string;
  accountId: string;
}): Promise<DeletePaymentResult> {
  // Get the payment to retrieve its amount
  const { data: payment, error: paymentError } = await supabase
    .from("receivable_payments")
    .select(
      "id, amount, account_receivable_id, payment_method, withholding_total, accounting_journal_entry_id"
    )
    .eq("id", paymentId)
    .eq("organization_id", orgId)
    .eq("account_receivable_id", accountId)
    .maybeSingle();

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
        "Los cobros con cheque o e-cheq no se pueden eliminar. Gestioná el rechazo desde Tesorería.",
    };
  }

  const result = await mutateReceivableSettlement(supabase, {
    orgId,
    accountId,
    paymentId,
    action: "delete",
  });
  return {
    success: true,
    newPendingBalance: result.pendingBalance,
    newStatus: result.status,
  };
}

async function deletePayablePayment({
  supabase,
  orgId,
  paymentId,
  accountId,
}: {
  supabase: SupabaseServerClient;
  orgId: string;
  paymentId: string;
  accountId: string;
}): Promise<DeletePaymentResult> {
  // Get the payment to retrieve its amount
  const { data: paymentData, error: paymentError } = await supabase
    .from("payable_payments" as never)
    .select("id, amount, account_payable_id, payment_method")
    .eq("id", paymentId)
    .eq("organization_id", orgId)
    .eq("account_payable_id", accountId)
    .maybeSingle();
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

  if (
    payment.payment_method === "cheque" ||
    payment.payment_method === "e-cheq"
  ) {
    return {
      success: false,
      error: "Los pagos con cheque se gestionan desde Tesorería.",
    };
  }

  const result = await mutatePayableSettlement(supabase, {
    orgId,
    accountId,
    paymentId,
    action: "delete",
  });
  return {
    success: true,
    newPendingBalance: result.pendingBalance,
    newStatus: result.status,
  };
}

export async function deletePaymentAction(
  input: DeletePaymentInput
): Promise<DeletePaymentResult> {
  await ensure("collections.manage", input.orgSlug);
  const org = await getOrganizationBySlug(input.orgSlug);

  if (!org?.id) {
    return {
      success: false,
      error: "Organización no encontrada",
      code: "organization_not_found",
    };
  }

  const supabase = await createClient();

  try {
    if (input.type === "receivable") {
      const result = await deleteReceivablePayment({
        supabase,
        orgId: org.id,
        paymentId: input.paymentId,
        accountId: input.accountId,
      });

      if (result.success) {
        revalidatePath(`/org/${input.orgSlug}/cobranzas`);
      }

      return result;
    }

    const result = await deletePayablePayment({
      supabase,
      orgId: org.id,
      paymentId: input.paymentId,
      accountId: input.accountId,
    });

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
          : "Error inesperado al eliminar el pago",
    };
  }
}
