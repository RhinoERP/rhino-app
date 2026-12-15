import { truncateMoney } from "@/lib/decimal";
import { calculatePostInvoiceCost } from "../../utils/purchase-discounts";
import type { InvoiceCost, LotCostSnapshot } from "../types";

const COST_SCENARIOS = [
  {
    id: "base",
    label: "Sin descuentos",
    volume: false,
    goods: false,
    prompt: false,
  },
  {
    id: "volume",
    label: "Solo volumen",
    volume: true,
    goods: false,
    prompt: false,
  },
  {
    id: "goods",
    label: "Solo mercadería",
    volume: false,
    goods: true,
    prompt: false,
  },
  {
    id: "prompt",
    label: "Solo pronto pago",
    volume: false,
    goods: false,
    prompt: true,
  },
  {
    id: "volume-goods",
    label: "Volumen + mercadería",
    volume: true,
    goods: true,
    prompt: false,
  },
  {
    id: "volume-prompt",
    label: "Volumen + pronto pago",
    volume: true,
    goods: false,
    prompt: true,
  },
  {
    id: "goods-prompt",
    label: "Mercadería + pronto pago",
    volume: false,
    goods: true,
    prompt: true,
  },
  { id: "all", label: "All In", volume: true, goods: true, prompt: true },
] as const;

export type CostBasis = "net" | "final";

export function calculateCostScenarios(
  cost: LotCostSnapshot & { invoice: InvoiceCost }
) {
  const { invoice } = cost;
  const tax = truncateMoney(invoice.vat_amount + invoice.internal_tax_amount);
  return COST_SCENARIOS.map((scenario) => {
    const details = {
      post_invoice_volume_discount_percentage: scenario.volume
        ? cost.volume_discount_percentage
        : 0,
      post_invoice_goods_discount_percentage: scenario.goods
        ? cost.goods_discount_percentage
        : 0,
      post_invoice_prompt_payment_discount_percentage: scenario.prompt
        ? cost.prompt_payment_discount_percentage
        : 0,
    };
    const net = calculatePostInvoiceCost(invoice.net_amount, 0, details).cost;
    // When the saved agreement excludes taxes, the tax amount is unchanged.
    // When it includes taxes, the benefit applies proportionally to both.
    const final = cost.post_invoice_discounts_include_taxes
      ? calculatePostInvoiceCost(invoice.net_amount, tax, {
          ...details,
          post_invoice_discounts_include_taxes: true,
        }).cost
      : truncateMoney(net + tax);
    return { id: scenario.id, label: scenario.label, net, final };
  });
}

export function calculateSuggestedPrice(cost: number, markup: number): number {
  return truncateMoney(cost * (1 + markup / 100));
}

export function summarizeFinalLotCosts(
  lots: { cost: LotCostSnapshot | null }[]
) {
  const confirmed = lots.flatMap(({ cost }) => {
    if (!cost?.invoice) {
      return [];
    }
    const { currency, net_amount, vat_amount, internal_tax_amount } =
      cost.invoice;
    return [
      {
        basis: `${currency}:${cost.stock_unit}`,
        currency,
        amount: truncateMoney(
          (net_amount + vat_amount + internal_tax_amount) / cost.quantity
        ),
      },
    ];
  });
  const first = confirmed[0];
  if (!first) {
    return null;
  }
  if (confirmed.some(({ basis }) => basis !== first.basis)) {
    return { comparable: false as const };
  }
  const { min, max } = confirmed.reduce(
    (range, { amount }) => ({
      min: Math.min(range.min, amount),
      max: Math.max(range.max, amount),
    }),
    { min: first.amount, max: first.amount }
  );
  return { comparable: true as const, currency: first.currency, min, max };
}

export function compareSellingPrice(cost: number, price: number | null) {
  if (price === null) {
    return { profit: null, margin: null };
  }
  const profit = truncateMoney(price - cost);
  return {
    profit,
    margin: price > 0 ? truncateMoney((profit / price) * 100) : null,
  };
}
