import { describe, expect, it } from "vitest";
import { normalizeFieldName } from "@/lib/excel-parser";
import { computeDueDate } from "@/modules/sales/utils/date";
import { parseCustomerPaymentDays } from "./customer-payment-days";

describe("plazo de pago de clientes", () => {
  it("reconoce las columnas de plazo en la plantilla de importación", () => {
    expect(normalizeFieldName("Plazo de pago")).toBe("due_days");
    expect(normalizeFieldName("Días de vencimiento")).toBe("due_days");
  });

  it("conserva el cero como contado y los días positivos como crédito", () => {
    expect(parseCustomerPaymentDays(0)).toBe(0);
    expect(parseCustomerPaymentDays(" 0 ")).toBe(0);
    expect(parseCustomerPaymentDays("30")).toBe(30);
    expect(computeDueDate("2026-12-14", null, 0)).toBe("2026-12-14");
  });

  it("deja el valor vacío para usar el plazo por defecto", () => {
    expect(parseCustomerPaymentDays("")).toBeNull();
    expect(parseCustomerPaymentDays(null)).toBeNull();
    expect(parseCustomerPaymentDays(undefined)).toBeNull();
  });

  it("rechaza plazos inválidos", () => {
    expect(parseCustomerPaymentDays("-1")).toBeUndefined();
    expect(parseCustomerPaymentDays("1.5")).toBeUndefined();
    expect(parseCustomerPaymentDays("abc")).toBeUndefined();
    expect(parseCustomerPaymentDays("9007199254740992")).toBeUndefined();
  });
});
