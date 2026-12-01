export type GroupAccount = {
  id: string;
  customerId: string;
  currency: string;
  pendingBalance: number;
  totalAmount: number;
  invoiceNumber: string | null;
  saleNumber: number | null;
  dueDate: string;
  lastPaymentDate: string | null;
};

export function todayInArgentina(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) =>
    parts.find((entry) => entry.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function getAccountStatus(account: GroupAccount, today: string) {
  if (account.pendingBalance <= 0) {
    return "paid" as const;
  }
  return account.dueDate.slice(0, 10) < today
    ? ("overdue" as const)
    : ("pending" as const);
}

export function summarizeGroupAccounts(
  accounts: GroupAccount[],
  today: string
) {
  const byCurrency = new Map<
    string,
    { currency: string; pending: number; overdue: number; notOverdue: number }
  >();
  for (const account of accounts) {
    if (account.pendingBalance <= 0) {
      continue;
    }
    const bucket = byCurrency.get(account.currency) ?? {
      currency: account.currency,
      pending: 0,
      overdue: 0,
      notOverdue: 0,
    };
    bucket.pending += account.pendingBalance;
    if (getAccountStatus(account, today) === "overdue") {
      bucket.overdue += account.pendingBalance;
    } else {
      bucket.notOverdue += account.pendingBalance;
    }
    byCurrency.set(account.currency, bucket);
  }
  return [...byCurrency.values()].sort((a, b) =>
    a.currency.localeCompare(b.currency)
  );
}
