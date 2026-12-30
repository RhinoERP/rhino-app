/** Standard sales enter customer current accounts only after dispatch. */
export function isDispatchedCustomerSale(
  sale:
    | { status?: string | null; document_type?: string | null }
    | null
    | undefined
): boolean {
  if (!sale || (sale.document_type && sale.document_type !== "STANDARD")) {
    return true;
  }
  return sale.status === "DISPATCH" || sale.status === "DELIVERED";
}

/** Date-only comparison avoids treating an account due today as overdue. */
export function isOverdueAccount(
  account: { pending_balance: number; due_date: string | null },
  today: string
): boolean {
  return (
    Number(account.pending_balance) > 0 &&
    Boolean(account.due_date) &&
    (account.due_date?.slice(0, 10) ?? "") < today
  );
}
