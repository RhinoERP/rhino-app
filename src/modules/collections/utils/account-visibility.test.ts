import { describe, expect, it } from "vitest";
import {
  isDispatchedCustomerSale,
  isOverdueAccount,
} from "./account-visibility";

describe("visibilidad de cuentas de clientes", () => {
  it("excluye ventas estándar previas al despacho", () => {
    expect(isDispatchedCustomerSale({ status: "DRAFT" })).toBe(false);
    expect(
      isDispatchedCustomerSale({
        status: "CONFIRMED",
        document_type: "STANDARD",
      })
    ).toBe(false);
  });

  it("incluye ventas despachadas y entregadas", () => {
    expect(isDispatchedCustomerSale({ status: "DISPATCH" })).toBe(true);
    expect(isDispatchedCustomerSale({ status: "DELIVERED" })).toBe(true);
  });

  it("conserva documentos de anticipo y facturas independientes", () => {
    expect(
      isDispatchedCustomerSale({
        status: "CONFIRMED",
        document_type: "ADVANCE",
      })
    ).toBe(true);
    expect(isDispatchedCustomerSale(null)).toBe(true);
  });
});

describe("cuentas vencidas", () => {
  const today = "2026-12-23";

  it("incluye pendientes y parciales de días anteriores", () => {
    expect(
      isOverdueAccount({ pending_balance: 100, due_date: "2026-12-22" }, today)
    ).toBe(true);
    expect(
      isOverdueAccount({ pending_balance: 10, due_date: "2026-12-01" }, today)
    ).toBe(true);
  });

  it("excluye pagadas, vencimiento de hoy y fechas futuras", () => {
    expect(
      isOverdueAccount({ pending_balance: 0, due_date: "2026-12-22" }, today)
    ).toBe(false);
    expect(
      isOverdueAccount({ pending_balance: 100, due_date: today }, today)
    ).toBe(false);
    expect(
      isOverdueAccount({ pending_balance: 100, due_date: "2026-12-24" }, today)
    ).toBe(false);
  });
});
