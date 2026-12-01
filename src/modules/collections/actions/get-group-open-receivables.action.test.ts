import { beforeEach, describe, expect, it, vi } from "vitest";
import { getGroupOpenReceivablesAction } from "./get-group-open-receivables.action";

const mocks = vi.hoisted(() => ({
  ensure: vi.fn(),
  getGroup: vi.fn(),
  getReceivables: vi.fn(),
}));

vi.mock("@/modules/collections/utils/permissions", () => ({
  ensureCollectionsRead: mocks.ensure,
}));
vi.mock("@/modules/customers/service/customer-groups.service", () => ({
  getGroupForCustomer: mocks.getGroup,
}));
vi.mock("@/modules/collections/service/collections.service", () => ({
  getReceivablesByOrgSlug: mocks.getReceivables,
}));

describe("cuentas pendientes del grupo en preventa", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getGroup.mockResolvedValue({
      id: "group-a",
      name: "Grupo A",
      customerIds: ["a", "b"],
    });
    mocks.getReceivables.mockResolvedValue([
      {
        id: "1",
        customer_id: "a",
        pending_balance: 50,
        total_amount: 100,
        currency: "ARS",
        due_date: "2026-12-10",
        customer: { business_name: "Cliente A" },
        sale: null,
      },
      {
        id: "2",
        customer_id: "b",
        pending_balance: 20,
        total_amount: 20,
        currency: "USD",
        due_date: "2026-12-10",
        customer: { business_name: "Cliente B" },
        sale: null,
      },
      {
        id: "3",
        customer_id: "c",
        pending_balance: 80,
        total_amount: 80,
        currency: "ARS",
        due_date: "2026-12-10",
        customer: { business_name: "Otro" },
        sale: null,
      },
      {
        id: "4",
        customer_id: "b",
        pending_balance: 0,
        total_amount: 30,
        currency: "ARS",
        due_date: "2026-12-10",
        customer: { business_name: "Cliente B" },
        sale: null,
      },
    ]);
  });

  it("devuelve sólo cuentas abiertas de los integrantes con el alcance de cobranzas", async () => {
    const result = await getGroupOpenReceivablesAction("org", "a");
    expect(mocks.ensure).toHaveBeenCalledWith("org");
    expect(mocks.getReceivables).toHaveBeenCalledWith("org");
    expect(result?.accounts.map((account) => account.id)).toEqual(["1", "2"]);
    expect(result?.accounts[1].customerName).toBe("Cliente B");
  });

  it("no consulta cobranzas si el cliente no tiene grupo", async () => {
    mocks.getGroup.mockResolvedValue(null);
    expect(await getGroupOpenReceivablesAction("org", "a")).toBeNull();
    expect(mocks.getReceivables).not.toHaveBeenCalled();
  });
});
