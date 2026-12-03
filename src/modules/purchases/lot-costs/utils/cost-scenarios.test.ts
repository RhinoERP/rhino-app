import { describe, expect, it } from "vitest";
import type { InvoiceCost, LotCostSnapshot } from "../types";
import {
  calculateCostScenarios,
  calculateSuggestedPrice,
  compareSellingPrice,
  summarizeFinalLotCosts,
} from "./cost-scenarios";
import { invoiceCostFieldsSchema } from "./invoice-input";

const stock: LotCostSnapshot & { invoice: InvoiceCost } = {
  id: "lot-snapshot",
  quantity: 6,
  stock_unit: "CAJA",
  units_per_box: 6,
  receipt_currency: "ARS",
  receipt_unit_cost: 150,
  received_at: "2026-12-01T12:00:00Z",
  volume_discount_percentage: 10,
  goods_discount_percentage: 20,
  prompt_payment_discount_percentage: 5,
  post_invoice_discounts_include_taxes: false,
  list_reference: null,
  receipt: null,
  invoice: {
    confirmed_at: "2026-12-01T12:00:00Z",
    supplier_invoice_id: "00000000-0000-4000-8000-000000000042",
    invoice_date: "2026-12-01",
    invoice_line_reference: "1",
    invoice_reference: "A-0001-00000042",
    currency: "ARS",
    net_amount: 1000,
    vat_amount: 210,
    internal_tax_amount: 200,
  },
};

describe("simulación sobre costo facturado", () => {
  it("compara ocho escenarios y respeta la base post factura histórica", () => {
    const scenarios = calculateCostScenarios(stock);
    expect(scenarios).toHaveLength(8);
    expect(scenarios[0]).toMatchObject({ net: 1000, final: 1410 });
    expect(scenarios.find(({ id }) => id === "volume-prompt")).toMatchObject({
      net: 855,
      final: 1265,
    });
    expect(scenarios.find(({ id }) => id === "all")).toMatchObject({
      net: 684,
      final: 1094,
    });

    const taxed = calculateCostScenarios({
      ...stock,
      post_invoice_discounts_include_taxes: true,
    });
    expect(taxed.find(({ id }) => id === "all")).toMatchObject({
      net: 684,
      final: 964.44,
    });
  });

  it("mantiene un mismo precio sugerido para comparar ganancias entre ingresos", () => {
    const price = calculateSuggestedPrice(100, 40);
    expect(price).toBe(140);
    expect(compareSellingPrice(100, price)).toEqual({
      profit: 40,
      margin: 28.57,
    });
    expect(compareSellingPrice(120, price)).toEqual({
      profit: 20,
      margin: 14.28,
    });
    expect(compareSellingPrice(150, price)).toMatchObject({ profit: -10 });
  });

  it("arma el rango sobre cantidades originales y no mezcla monedas", () => {
    const updated = {
      ...stock,
      invoice: { ...stock.invoice, net_amount: 1190 },
    };
    expect(
      summarizeFinalLotCosts([
        { cost: stock },
        { cost: updated },
        { cost: null },
      ])
    ).toEqual({
      comparable: true,
      currency: "ARS",
      min: 235,
      max: 266.66,
    });
    expect(
      summarizeFinalLotCosts([
        { cost: stock },
        {
          cost: {
            ...updated,
            invoice: { ...updated.invoice, currency: "USD" },
          },
        },
      ])
    ).toEqual({ comparable: false });
  });
});

describe("importes cargados contra factura", () => {
  const input = {
    invoiceId: "00000000-0000-4000-8000-000000000042",
    lineReference: "3",
    net: "1500,42",
    vat: "0",
    internalTax: "5.50",
    reviewed: true,
    reason: "",
  };

  it("acepta decimales locales y exige importes explícitos", () => {
    expect(invoiceCostFieldsSchema.safeParse(input).success).toBe(true);
    for (const vat of ["", "0,005", "1e2", "1.000,50", "-5"]) {
      expect(invoiceCostFieldsSchema.safeParse({ ...input, vat }).success).toBe(
        false
      );
    }
  });
});
