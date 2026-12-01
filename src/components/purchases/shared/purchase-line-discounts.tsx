"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency } from "@/lib/format";
import {
  calculatePostInvoiceCost,
  HABITUAL_DISCOUNT_FIELDS,
  POST_INVOICE_DISCOUNTS,
  PURCHASE_DISCOUNT_METHOD_LABELS,
  type PurchaseDiscountDetails,
} from "@/modules/purchases/utils/purchase-discounts";

export function PurchaseLineDiscounts({
  item,
  currency,
  editable,
  netAmount,
  taxAmount,
  onChange,
}: {
  item: PurchaseDiscountDetails;
  currency: string;
  editable: boolean;
  netAmount: number;
  taxAmount: number;
  onChange: (details: PurchaseDiscountDetails) => void;
}) {
  const costs = calculatePostInvoiceCost(netAmount, taxAmount, item);
  return (
    <div className="space-y-3 rounded-md bg-muted/40 p-3 text-sm">
      {item.list_unit_cost != null && (
        <>
          <p className="text-muted-foreground text-xs">
            {
              PURCHASE_DISCOUNT_METHOD_LABELS[
                item.habitual_discount_method ?? "sequential"
              ]
            }
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {HABITUAL_DISCOUNT_FIELDS.map((field, index) => (
              <span key={field}>
                Descuento {index + 1}: {item[field] ?? 0}%
              </span>
            ))}
          </div>
        </>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        {POST_INVOICE_DISCOUNTS.map(({ field, label }) => (
          <Label className="space-y-1" key={field}>
            {label} %
            <Input
              aria-label={`${label} %`}
              className="h-8"
              max={100}
              min={0}
              onChange={(e) => {
                const value = Number(e.target.value);
                if (Number.isFinite(value) && value >= 0 && value <= 100) {
                  onChange({ [field]: value });
                }
              }}
              readOnly={!editable}
              step="any"
              type="number"
              value={item[field] ?? 0}
            />
          </Label>
        ))}
      </div>
      <p>
        Base{" "}
        {item.post_invoice_discounts_include_taxes
          ? "con impuestos"
          : "sin impuestos"}
        : {formatCurrency(costs.base, currency)} · Costo operativo:{" "}
        <strong>{formatCurrency(costs.cost, currency)}</strong>
      </p>
      <p className="text-muted-foreground text-xs">
        Los descuentos post factura no reducen el total de la compra, sus
        impuestos ni la deuda con el proveedor.
      </p>
    </div>
  );
}
