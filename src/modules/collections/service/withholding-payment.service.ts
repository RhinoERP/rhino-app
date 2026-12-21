import type { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/supabase";
import type { CollectionAccountStatus } from "../types";

type Client = Awaited<ReturnType<typeof createClient>>;
const SQL_STATE_PATTERN = /^[0-9A-Z]{5}$/;
export type WithholdingMutationResult = {
  payment: {
    id: string;
    organization_id: string;
    account_receivable_id: string;
    amount: number;
    payment_method: string;
    payment_date: string;
    reference_number: string | null;
  };
  pendingBalance: number;
  status: CollectionAccountStatus;
};

export class WithholdingMutationError extends Error {
  readonly definitive: boolean;

  constructor(message: string, code?: string) {
    super(message);
    this.definitive = Boolean(code && SQL_STATE_PATTERN.test(code));
  }
}

export async function mutateWithholdingPayment(
  client: Client,
  input: {
    orgId: string;
    accountId: string;
    paymentId: string;
    action: "create" | "update" | "delete" | "rollback";
    payment?: Json;
    creditIds?: string[];
    expectedPending?: number;
  }
): Promise<WithholdingMutationResult> {
  const { data, error } = await client.rpc(
    "mutate_receivable_withholding_payment",
    {
      p_org_id: input.orgId,
      p_account_id: input.accountId,
      p_payment_id: input.paymentId,
      p_action: input.action,
      p_payment: input.payment ?? {},
      p_credit_ids: input.creditIds ?? [],
      p_expected_pending: input.expectedPending ?? null,
    }
  );
  if (error || !data) {
    throw new WithholdingMutationError(
      error?.message ?? "No se pudo registrar la cobranza con retenciones",
      error?.code
    );
  }
  return data as unknown as WithholdingMutationResult;
}
