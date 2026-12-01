"use server";

import { getReceivablesByOrgSlug } from "@/modules/collections/service/collections.service";
import { ensureCollectionsRead } from "@/modules/collections/utils/permissions";
import { getGroupForCustomer } from "@/modules/customers/service/customer-groups.service";
import type { CustomerOpenReceivable } from "./get-customer-open-receivables.action";

export async function getGroupOpenReceivablesAction(
  orgSlug: string,
  customerId: string
): Promise<{
  group: { id: string; name: string };
  accounts: CustomerOpenReceivable[];
} | null> {
  await ensureCollectionsRead(orgSlug);
  const group = await getGroupForCustomer(orgSlug, customerId);
  if (!group) {
    return null;
  }
  // El servicio de cobranzas aplica el alcance propio/todos antes de filtrar por grupo.
  const accounts = await getReceivablesByOrgSlug(orgSlug);
  const customerIds = new Set(group.customerIds);
  return {
    group: { id: group.id, name: group.name },
    accounts: accounts
      .filter(
        (account) =>
          customerIds.has(account.customer_id) && account.pending_balance > 0
      )
      .map((account) => ({
        id: account.id,
        customerName: account.customer.business_name,
        invoiceNumber: account.sale?.invoice_number ?? null,
        saleNumber: account.sale?.sale_number ?? null,
        saleDate: account.sale?.sale_date ?? null,
        dueDate: account.due_date,
        currency: account.currency ?? "ARS",
        totalAmount: account.total_amount,
        pendingBalance: account.pending_balance,
      })),
  };
}
