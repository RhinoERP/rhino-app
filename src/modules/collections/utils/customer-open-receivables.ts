import type { CustomerOpenReceivable } from "@/modules/collections/actions/get-customer-open-receivables.action";

export function summarizeOpenReceivables(
  accounts: CustomerOpenReceivable[],
  today: string
) {
  const byCurrency = new Map<
    string,
    { currency: string; total: number; overdue: number; notOverdue: number }
  >();
  for (const account of accounts) {
    const bucket = byCurrency.get(account.currency) ?? {
      currency: account.currency,
      total: 0,
      overdue: 0,
      notOverdue: 0,
    };
    bucket.total += account.pendingBalance;
    if (account.dueDate.slice(0, 10) < today) {
      bucket.overdue += account.pendingBalance;
    } else {
      bucket.notOverdue += account.pendingBalance;
    }
    byCurrency.set(account.currency, bucket);
  }
  return [...byCurrency.values()];
}
