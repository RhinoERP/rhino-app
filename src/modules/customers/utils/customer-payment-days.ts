const NONNEGATIVE_INTEGER = /^\d+$/;

export function parseCustomerPaymentDays(
  value: unknown
): number | null | undefined {
  if (value === null || value === undefined || String(value).trim() === "") {
    return null;
  }

  const text = String(value).trim();
  if (!NONNEGATIVE_INTEGER.test(text)) {
    return;
  }

  const days = Number(text);
  return Number.isSafeInteger(days) ? days : undefined;
}
