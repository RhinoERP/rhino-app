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

export function todayInArgentina() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) =>
    parts.find((entry) => entry.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
