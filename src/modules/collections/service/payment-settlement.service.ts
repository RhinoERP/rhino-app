import type { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/supabase";
import type { CollectionAccountStatus } from "../types";

type Client = Awaited<ReturnType<typeof createClient>>;
const SQL_STATE_PATTERN = /^[0-9A-Z]{5}$/;
export type PaymentSettlementResult = {
  payment: {
    id: string;
    organization_id: string;
    account_receivable_id?: string | null;
    account_payable_id?: string | null;
    amount: number;
    amount_ars?: number | null;
    currency?: string;
    exchange_rate?: number | null;
    payment_method: string;
    payment_date: string;
    reference_number: string | null;
  } | null;
  creditGenerated: number;
  pendingBalance: number;
  status: CollectionAccountStatus;
};

export class PaymentSettlementError extends Error {
  readonly definitive: boolean;

  constructor(message: string, code?: string) {
    super(message);
    this.definitive = Boolean(code && SQL_STATE_PATTERN.test(code));
  }
}

export async function mutateReceivableSettlement(
  client: Client,
  input: {
    orgId: string;
    accountId: string;
    paymentId: string;
    action: "create" | "update" | "delete";
    payment?: Json;
    expectedPending?: number;
  }
): Promise<PaymentSettlementResult> {
  const { data, error } = await client.rpc(
    "mutate_receivable_withholding_payment",
    {
      p_org_id: input.orgId,
      p_account_id: input.accountId,
      p_payment_id: input.paymentId,
      p_action: input.action,
      p_payment: input.payment ?? {},
      p_expected_pending: input.expectedPending ?? null,
    }
  );
  if (error || !data) {
    throw new PaymentSettlementError(
      error?.message ?? "No se pudo registrar la cobranza con retenciones",
      error?.code
    );
  }
  return data as unknown as PaymentSettlementResult;
}

export async function mutatePayableSettlement(
  client: Client,
  input: {
    orgId: string;
    accountId: string;
    paymentId: string;
    action: "create" | "update" | "delete";
    payment?: Json;
    expectedPending?: number;
  }
): Promise<PaymentSettlementResult> {
  const { data, error } = await client.rpc("mutate_payable_settlement", {
    p_org_id: input.orgId,
    p_account_id: input.accountId,
    p_payment_id: input.paymentId,
    p_action: input.action,
    p_payment: input.payment ?? {},
    p_expected_pending: input.expectedPending ?? null,
  });
  if (error || !data) {
    throw new PaymentSettlementError(
      error?.message ?? "No se pudo registrar el pago",
      error?.code
    );
  }
  return data as unknown as PaymentSettlementResult;
}
