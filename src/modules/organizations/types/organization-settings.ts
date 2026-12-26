import { z } from "zod";
import { DASHBOARD_WIDGETS } from "@/modules/reports/dashboard-layout";
import {
  PRODUCT_GOAL_MEASURES,
  PROGRESS_WIDGETS,
} from "@/modules/seller-progress/progress";

/**
 * Schema for organization_settings.settings JSONB column.
 * Add new settings here — never touches the organizations table.
 * Existing settings (remittance_auto_enabled, etc.) remain in organizations.
 */
export const organizationSettingsSchema = z.object({
  invoice_backed_debt_enabled: z.boolean().default(false),
  accounting_integration_enabled: z.boolean().default(false),
  mercadolibre_accounting_enabled: z.boolean().default(false),
  automatic_accounting_enabled: z.boolean().default(false),
  credit_note_accounting_modal_enabled: z.boolean().default(false),
  remittance_single_page_duplicate: z.boolean().default(false),
  remittance_final_show_sku: z.boolean().default(false),
  remittance_final_show_weight: z.boolean().default(false),
  remittance_final_show_unit_price: z.boolean().default(false),
  remittance_final_show_discount: z.boolean().default(false),
  remittance_final_show_line_total: z.boolean().default(false),
  remittance_final_show_total: z.boolean().default(false),
  remittance_mask_printing_enabled: z.boolean().default(false),
  remittance_fiscal_enabled: z.boolean().default(false),
  remittance_fiscal_mode: z
    .enum(["self_printed", "preprinted"])
    .default("self_printed"),
  dispatch_declared_value_percentage: z.number().min(0).max(100).default(0),
  invoice_email_from_name: z.string().trim().max(80).default(""),
  invoice_email_subject_template: z.string().trim().max(160).default(""),
  invoice_email_body_template: z.string().trim().max(2000).default(""),
  invoice_email_attach_pdf: z.boolean().default(true),
  require_carrier_on_dispatch: z.boolean().default(false),
  invoice_print_duplicate: z.boolean().default(false),
  due_days_enabled: z.boolean().default(false),
  due_days_default: z.number().int().min(1).default(30),
  configurable_price_lists_enabled: z.boolean().default(false),
  case_units_enabled: z.boolean().default(false),
  purchase_discounts_enabled: z.boolean().default(false),
  post_invoice_discounts_include_taxes: z.boolean().default(false),
  lot_cost_tracking_enabled: z.boolean().default(false),
  kardex_enabled: z.boolean().default(false),
  kardex_method: z.enum(["LOTE", "PPP", "PEPS"]).default("LOTE"),
  seller_reports_enabled: z.boolean().default(false),
  report_dashboard_hidden_widgets: z
    .array(z.enum(DASHBOARD_WIDGETS))
    .default([]),
  report_sales_by_dispatch: z.boolean().default(false),
  report_excluded_seller_ids: z.array(z.string().uuid()).max(500).default([]),
  report_excluded_customer_ids: z
    .array(z.string().uuid())
    .max(10_000)
    .default([]),
  seller_progress_hidden_kpis: z.array(z.enum(PROGRESS_WIDGETS)).default([]),
  seller_progress_brands: z
    .array(z.string().trim().min(1).max(100))
    .max(100)
    .default([]),
  seller_progress_suppliers: z.array(z.uuid()).max(100).default([]),
  seller_progress_suppliers_hidden: z.boolean().default(false),
  seller_progress_brand_measures: z
    .record(z.string(), z.enum(PRODUCT_GOAL_MEASURES))
    .default({}),
  seller_progress_supplier_measures: z
    .record(z.string(), z.enum(PRODUCT_GOAL_MEASURES))
    .default({}),
  seller_progress_primary: z
    .object({
      kind: z.enum(["kpi", "brand", "supplier"]),
      ref: z.string().max(100),
      measure: z.enum([
        "billing",
        "buyingCustomers",
        "products",
        "boxes",
        "units",
        "kilos",
        "sellingSites",
        "newCustomers",
        "visitedCustomers",
      ]),
    })
    .default({ kind: "kpi", ref: "", measure: "billing" }),
  seller_offline_snapshot_enabled: z.boolean().default(false),
  seller_offline_snapshot_ttl_hours: z.number().int().min(1).default(12),
  seller_offline_purge_after_hours: z.number().int().min(1).default(72),
  initial_balances_enabled: z.boolean().default(false),
  allow_preventa_arca_invoicing: z.boolean().default(false),
  commercial_sale_review_enabled: z.boolean().default(false),
  sales_default_tax_ids: z.array(z.string().uuid()).default([]),
  sales_enabled_payment_methods: z
    .array(
      z.enum([
        "efectivo",
        "tarjeta_de_credito",
        "tarjeta_de_debito",
        "transferencia",
        "qr",
        "cheque",
        "deposito",
        "e-cheq",
      ])
    )
    .default([]),
  non_invoiced_payment_methods: z
    .array(
      z.enum([
        "efectivo",
        "tarjeta_de_credito",
        "tarjeta_de_debito",
        "transferencia",
        "qr",
        "cheque",
        "deposito",
        "e-cheq",
      ])
    )
    .default([]),
  sales_default_payment_method: z
    .enum([
      "efectivo",
      "tarjeta_de_credito",
      "tarjeta_de_debito",
      "transferencia",
      "qr",
      "cheque",
      "deposito",
      "e-cheq",
    ])
    .default("efectivo"),
  sales_default_invoice_type: z
    .enum([
      "NOTA_DE_VENTA",
      "FACTURA_A",
      "FACTURA_A_RETENCION",
      "FACTURA_B",
      "FACTURA_C",
      "FACTURA_E",
    ])
    .default("NOTA_DE_VENTA"),
  distributor_catalog_margin: z.number().min(0).max(100).default(30),
  pos_default_customer_id: z.string().uuid().nullable().default(null),
  pos_cash_account_code: z.string().trim().nullable().default(null),
  pos_card_account_code: z.string().trim().nullable().default(null),
  pos_transfer_account_code: z.string().trim().nullable().default(null),
  pos_electronic_account_code: z.string().trim().nullable().default(null),
});

export type OrganizationSettingsData = z.infer<
  typeof organizationSettingsSchema
>;

export const ORGANIZATION_SETTINGS_DEFAULTS: OrganizationSettingsData = {
  invoice_backed_debt_enabled: false,
  accounting_integration_enabled: false,
  mercadolibre_accounting_enabled: false,
  automatic_accounting_enabled: false,
  credit_note_accounting_modal_enabled: false,
  remittance_single_page_duplicate: false,
  remittance_final_show_sku: false,
  remittance_final_show_weight: false,
  remittance_final_show_unit_price: false,
  remittance_final_show_discount: false,
  remittance_final_show_line_total: false,
  remittance_final_show_total: false,
  remittance_mask_printing_enabled: false,
  remittance_fiscal_enabled: false,
  remittance_fiscal_mode: "self_printed",
  dispatch_declared_value_percentage: 0,
  invoice_email_from_name: "",
  invoice_email_subject_template: "",
  invoice_email_body_template: "",
  invoice_email_attach_pdf: true,
  require_carrier_on_dispatch: false,
  invoice_print_duplicate: false,
  due_days_enabled: false,
  due_days_default: 30,
  configurable_price_lists_enabled: false,
  case_units_enabled: false,
  purchase_discounts_enabled: false,
  post_invoice_discounts_include_taxes: false,
  lot_cost_tracking_enabled: false,
  kardex_enabled: false,
  kardex_method: "LOTE",
  seller_reports_enabled: false,
  report_dashboard_hidden_widgets: [],
  report_sales_by_dispatch: false,
  report_excluded_seller_ids: [],
  report_excluded_customer_ids: [],
  seller_progress_hidden_kpis: [],
  seller_progress_brands: [],
  seller_progress_suppliers: [],
  seller_progress_suppliers_hidden: false,
  seller_progress_brand_measures: {},
  seller_progress_supplier_measures: {},
  seller_progress_primary: { kind: "kpi", ref: "", measure: "billing" },
  seller_offline_snapshot_enabled: false,
  seller_offline_snapshot_ttl_hours: 12,
  seller_offline_purge_after_hours: 72,
  initial_balances_enabled: false,
  allow_preventa_arca_invoicing: false,
  commercial_sale_review_enabled: false,
  sales_default_tax_ids: [],
  sales_enabled_payment_methods: [],
  non_invoiced_payment_methods: [],
  sales_default_payment_method: "efectivo",
  sales_default_invoice_type: "NOTA_DE_VENTA",
  distributor_catalog_margin: 30,
  pos_default_customer_id: null,
  pos_cash_account_code: null,
  pos_card_account_code: null,
  pos_transfer_account_code: null,
  pos_electronic_account_code: null,
};

export function getRemittanceFinalVisibility(
  settings: OrganizationSettingsData
) {
  return {
    showSku: settings.remittance_final_show_sku,
    showWeight: settings.remittance_final_show_weight,
    showUnitPrice: settings.remittance_final_show_unit_price,
    showDiscount: settings.remittance_final_show_discount,
    showLineTotal: settings.remittance_final_show_line_total,
    showTotal: settings.remittance_final_show_total,
  };
}
