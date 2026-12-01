import { describe, expect, it } from "vitest";
import {
  type GroupAccount,
  getAccountStatus,
  summarizeGroupAccounts,
} from "./customer-group-finances";

const account = (
  id: string,
  currency: string,
  pendingBalance: number,
  dueDate: string
): GroupAccount => ({
  id,
  customerId: "customer",
  currency,
  pendingBalance,
  totalAmount: 200,
  invoiceNumber: null,
  saleNumber: null,
  dueDate,
  lastPaymentDate: null,
});

describe("resumen de deuda de grupos", () => {
  it("separa vencidas y no vencidas por moneda sin incluir facturas pagadas", () => {
    const accounts = [
      account("a", "ARS", 100, "2026-11-30"),
      account("b", "ARS", 40, "2026-12-01"),
      account("c", "USD", 25, "2026-12-02"),
      account("d", "ARS", 0, "2026-11-01"),
    ];
    expect(summarizeGroupAccounts(accounts, "2026-12-01")).toEqual([
      { currency: "ARS", pending: 140, overdue: 100, notOverdue: 40 },
      { currency: "USD", pending: 25, overdue: 0, notOverdue: 25 },
    ]);
    expect(getAccountStatus(accounts[0], "2026-12-01")).toBe("overdue");
    expect(getAccountStatus(accounts[1], "2026-12-01")).toBe("pending");
    expect(getAccountStatus(accounts[3], "2026-12-01")).toBe("paid");
  });
});
