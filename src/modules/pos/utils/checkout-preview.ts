import { truncateMoney } from "@/lib/decimal";
import {
  buildItemizedTaxPlan,
  type ItemTaxInput,
} from "@/modules/taxes/item-tax-calculations";

type CheckoutLine = {
  lineId: string;
  productId: string;
  quantity: number;
  unitPrice: number;
  discountPercentage: number;
  taxes?: ItemTaxInput[];
};

/** Misma base, descuentos y cálculo tributario que el registro de la venta. */
export function checkoutPreview(
  items: CheckoutLine[],
  globalDiscountPercentage: number,
  fallbackTaxes: ItemTaxInput[]
) {
  const lines = items.map((item) => {
    const gross = truncateMoney(item.quantity * item.unitPrice);
    const discount = truncateMoney(
      Math.min(gross, Math.max(0, gross * (item.discountPercentage / 100)))
    );
    return {
      lineId: item.lineId,
      productId: item.productId,
      netAmount: truncateMoney(Math.max(0, gross - discount)),
      discount,
      taxes: item.taxes,
    };
  });
  const subtotal = truncateMoney(
    lines.reduce((sum, line) => sum + line.netAmount, 0)
  );
  const lineDiscountAmount = truncateMoney(
    lines.reduce((sum, line) => sum + line.discount, 0)
  );
  const globalDiscountAmount = truncateMoney(
    subtotal * (Math.min(100, Math.max(0, globalDiscountPercentage)) / 100)
  );
  const totalTaxAmount = buildItemizedTaxPlan({
    lines,
    globalDiscountAmount,
    fallbackTaxes,
  }).totalTaxAmount;

  return {
    subtotal,
    lineDiscountAmount,
    globalDiscountAmount,
    totalTaxAmount,
    totalDiscount: truncateMoney(lineDiscountAmount + globalDiscountAmount),
    total: truncateMoney(
      Math.max(0, subtotal - globalDiscountAmount) + totalTaxAmount
    ),
  };
}
