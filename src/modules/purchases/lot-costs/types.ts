import type { Tables } from "@/types/supabase";

export type InvoiceCost = Pick<
  Tables<"lot_purchase_invoice_costs">,
  | "currency"
  | "confirmed_at"
  | "internal_tax_amount"
  | "invoice_date"
  | "invoice_line_reference"
  | "invoice_reference"
  | "net_amount"
  | "supplier_invoice_id"
  | "vat_amount"
>;

export type LotCostSnapshot = Pick<
  Tables<"lot_purchase_cost_snapshots">,
  | "goods_discount_percentage"
  | "id"
  | "list_reference"
  | "post_invoice_discounts_include_taxes"
  | "prompt_payment_discount_percentage"
  | "quantity"
  | "receipt_currency"
  | "receipt_unit_cost"
  | "received_at"
  | "stock_unit"
  | "units_per_box"
  | "volume_discount_percentage"
> & {
  invoice: InvoiceCost | null;
  receipt: Pick<Tables<"purchase_receipt_items">, "purchase_order_id"> | null;
};

export type CostLot = Pick<
  Tables<"product_lots">,
  "id" | "lot_number" | "product_id" | "quantity_available"
> & {
  warehouse: Pick<Tables<"warehouses">, "name"> | null;
  product: Pick<Tables<"products">, "name" | "sku" | "unit_of_measure">;
  cost: LotCostSnapshot | null;
};

export type SupplierInvoiceOption = Pick<
  Tables<"supplier_invoices">,
  | "id"
  | "invoice_type"
  | "invoice_date"
  | "point_of_sale"
  | "invoice_number"
  | "currency"
>;
