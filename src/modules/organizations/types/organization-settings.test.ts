import { describe, expect, it } from "vitest";
import { OrgSettingsSchema } from "../service/org-settings.service";
import {
  ORGANIZATION_SETTINGS_DEFAULTS,
  organizationSettingsSchema,
} from "./organization-settings";

describe("diseño del tablero comercial", () => {
  it("mantiene la fecha de venta por defecto y conserva el despacho al editar otros ajustes", () => {
    expect(organizationSettingsSchema.parse({}).report_sales_by_dispatch).toBe(
      false
    );
    expect(ORGANIZATION_SETTINGS_DEFAULTS.report_sales_by_dispatch).toBe(false);
    const settings = OrgSettingsSchema.parse({
      report_sales_by_dispatch: true,
    });
    expect(
      OrgSettingsSchema.parse({ ...settings, due_days_enabled: true })
        .report_sales_by_dispatch
    ).toBe(true);
  });

  it("muestra todos los bloques por defecto y conserva las preferencias al actualizar otros ajustes", () => {
    expect(
      organizationSettingsSchema.parse({}).report_dashboard_hidden_widgets
    ).toEqual([]);
    expect(
      ORGANIZATION_SETTINGS_DEFAULTS.report_dashboard_hidden_widgets
    ).toEqual([]);
    const settings = organizationSettingsSchema.parse({
      report_dashboard_hidden_widgets: ["buyer_volumetricos", "zones"],
    });
    expect(
      organizationSettingsSchema.parse({ ...settings, due_days_enabled: true })
        .report_dashboard_hidden_widgets
    ).toEqual(["buyer_volumetricos", "zones"]);
  });

  it("rechaza claves desconocidas", () => {
    expect(
      organizationSettingsSchema.safeParse({
        report_dashboard_hidden_widgets: ["acceso_a_clientes"],
      }).success
    ).toBe(false);
  });

  it("permite ocultar kilos y cajas por organización", () => {
    expect(
      organizationSettingsSchema.parse({
        report_dashboard_hidden_widgets: ["kilos", "boxes"],
      }).report_dashboard_hidden_widgets
    ).toEqual(["kilos", "boxes"]);
  });
});

describe("visibilidad del progreso comercial", () => {
  it("muestra todos los indicadores por defecto y conserva las marcas seleccionadas", () => {
    expect(organizationSettingsSchema.parse({})).toMatchObject({
      seller_progress_hidden_kpis: [],
      seller_progress_brands: [],
    });
    const settings = organizationSettingsSchema.parse({
      seller_progress_hidden_kpis: ["billing", "brandSales"],
      seller_progress_brands: ["Sol"],
    });
    expect(
      organizationSettingsSchema.parse({
        ...settings,
        case_units_enabled: true,
      })
    ).toMatchObject({
      seller_progress_hidden_kpis: ["billing", "brandSales"],
      seller_progress_brands: ["Sol"],
    });
  });

  it("rechaza KPI que no existen en Progreso comercial", () => {
    expect(
      organizationSettingsSchema.safeParse({
        seller_progress_hidden_kpis: ["buyer_volumetricos"],
      }).success
    ).toBe(false);
  });
});

describe("Mercado Libre accounting setting", () => {
  it("defaults to disabled in both readers for existing organizations", () => {
    expect(
      organizationSettingsSchema.parse({}).mercadolibre_accounting_enabled
    ).toBe(false);
    expect(OrgSettingsSchema.parse({}).mercadolibre_accounting_enabled).toBe(
      false
    );
    expect(ORGANIZATION_SETTINGS_DEFAULTS.mercadolibre_accounting_enabled).toBe(
      false
    );
  });

  it("preserves the flag through both settings schemas", () => {
    const current = organizationSettingsSchema.parse({
      mercadolibre_accounting_enabled: true,
    });
    const viaService = OrgSettingsSchema.parse({
      ...current,
      due_days_enabled: true,
    });
    const viaAction = organizationSettingsSchema.parse({
      ...viaService,
      invoice_print_duplicate: true,
    });
    expect(viaAction.mercadolibre_accounting_enabled).toBe(true);
  });
});

describe("invoice-backed debt setting", () => {
  it("keeps both settings readers disabled for existing organizations", () => {
    expect(
      organizationSettingsSchema.parse({}).invoice_backed_debt_enabled
    ).toBe(false);
    expect(OrgSettingsSchema.parse({}).invoice_backed_debt_enabled).toBe(false);
    expect(ORGANIZATION_SETTINGS_DEFAULTS.invoice_backed_debt_enabled).toBe(
      false
    );
  });

  it("retains the policy through either settings writer when another setting changes", () => {
    const current = organizationSettingsSchema.parse({
      invoice_backed_debt_enabled: true,
    });
    const viaService = OrgSettingsSchema.parse({
      ...current,
      due_days_enabled: true,
    });
    const viaAction = organizationSettingsSchema.parse({
      ...viaService,
      invoice_print_duplicate: true,
    });
    expect(viaAction.invoice_backed_debt_enabled).toBe(true);
  });
});

describe("invoice original and duplicate setting", () => {
  it("keeps a single original for companies without an explicit preference", () => {
    expect(organizationSettingsSchema.parse({}).invoice_print_duplicate).toBe(
      false
    );
    expect(ORGANIZATION_SETTINGS_DEFAULTS.invoice_print_duplicate).toBe(false);
  });

  it("preserves the printing preference when saving other company settings", () => {
    const current = organizationSettingsSchema.parse({
      invoice_print_duplicate: true,
    });
    const updated = organizationSettingsSchema.parse({
      ...current,
      invoice_email_attach_pdf: false,
    });
    expect(updated.invoice_print_duplicate).toBe(true);
    expect(updated.invoice_email_attach_pdf).toBe(false);
    expect(
      organizationSettingsSchema.parse({
        ...updated,
        invoice_print_duplicate: false,
      }).invoice_print_duplicate
    ).toBe(false);
  });
});

describe("organization remittance mask setting", () => {
  it("defaults to disabled for existing organizations", () => {
    expect(
      organizationSettingsSchema.parse({}).remittance_mask_printing_enabled
    ).toBe(false);
    expect(
      ORGANIZATION_SETTINGS_DEFAULTS.remittance_mask_printing_enabled
    ).toBe(false);
  });

  it("accepts explicit enablement", () => {
    expect(
      organizationSettingsSchema.parse({
        remittance_mask_printing_enabled: true,
      }).remittance_mask_printing_enabled
    ).toBe(true);
  });
});

describe("organization preventa ARCA setting", () => {
  it("defaults to disabled for existing organizations", () => {
    expect(
      organizationSettingsSchema.parse({}).allow_preventa_arca_invoicing
    ).toBe(false);
    expect(ORGANIZATION_SETTINGS_DEFAULTS.allow_preventa_arca_invoicing).toBe(
      false
    );
  });

  it("accepts explicit enablement", () => {
    expect(
      organizationSettingsSchema.parse({ allow_preventa_arca_invoicing: true })
        .allow_preventa_arca_invoicing
    ).toBe(true);
  });
});

describe("organization commercial review setting", () => {
  it("defaults to off for existing organizations", () => {
    expect(
      organizationSettingsSchema.parse({}).commercial_sale_review_enabled
    ).toBe(false);
    expect(ORGANIZATION_SETTINGS_DEFAULTS.commercial_sale_review_enabled).toBe(
      false
    );
  });

  it("can be enabled per organization", () => {
    expect(
      organizationSettingsSchema.parse({ commercial_sale_review_enabled: true })
        .commercial_sale_review_enabled
    ).toBe(true);
  });
});

describe("organization POS accounting defaults", () => {
  it("keeps default POS customer and account codes nullable", () => {
    const parsed = organizationSettingsSchema.parse({});

    expect(parsed.pos_default_customer_id).toBeNull();
    expect(parsed.pos_cash_account_code).toBeNull();
    expect(parsed.pos_card_account_code).toBeNull();
    expect(parsed.pos_transfer_account_code).toBeNull();
    expect(parsed.pos_electronic_account_code).toBeNull();
    expect(ORGANIZATION_SETTINGS_DEFAULTS.pos_default_customer_id).toBeNull();
    expect(ORGANIZATION_SETTINGS_DEFAULTS.pos_cash_account_code).toBeNull();
    expect(
      ORGANIZATION_SETTINGS_DEFAULTS.pos_electronic_account_code
    ).toBeNull();
  });

  it("accepts explicitly configured POS defaults", () => {
    const parsed = organizationSettingsSchema.parse({
      pos_default_customer_id: "00000000-0000-4000-8000-000000000123",
      pos_cash_account_code: "CAJA_PESOS",
      pos_card_account_code: "POS tarjetas",
      pos_transfer_account_code: "BANCO_PESOS",
    });

    expect(parsed.pos_default_customer_id).toBe(
      "00000000-0000-4000-8000-000000000123"
    );
    expect(parsed.pos_cash_account_code).toBe("CAJA_PESOS");
    expect(parsed.pos_card_account_code).toBe("POS tarjetas");
    expect(parsed.pos_transfer_account_code).toBe("BANCO_PESOS");
  });
});

describe("organization case units setting", () => {
  it("keeps case-based inventory disabled for existing organizations", () => {
    expect(organizationSettingsSchema.parse({}).case_units_enabled).toBe(false);
    expect(OrgSettingsSchema.parse({}).case_units_enabled).toBe(false);
    expect(ORGANIZATION_SETTINGS_DEFAULTS.case_units_enabled).toBe(false);
  });

  it("preserves opt-in when other organization settings are saved", () => {
    const current = organizationSettingsSchema.parse({
      case_units_enabled: true,
      dispatch_declared_value_percentage: 35,
      non_invoiced_payment_methods: ["qr"],
      sales_default_payment_method: "qr",
    });
    const updated = OrgSettingsSchema.parse({
      ...current,
      due_days_enabled: true,
    });

    expect(updated.case_units_enabled).toBe(true);
    expect(updated.due_days_enabled).toBe(true);
    expect(updated.dispatch_declared_value_percentage).toBe(35);
    expect(updated.non_invoiced_payment_methods).toEqual(["qr"]);
    expect(updated.sales_default_payment_method).toBe("qr");
  });
});

describe("organization lot cost tracking setting", () => {
  it("requires explicit opt-in and preserves it when discounts change", () => {
    expect(OrgSettingsSchema.parse({}).lot_cost_tracking_enabled).toBe(false);
    const enabled = OrgSettingsSchema.parse({
      lot_cost_tracking_enabled: true,
    });
    const updated = OrgSettingsSchema.parse({
      ...enabled,
      purchase_discounts_enabled: true,
    });
    expect(updated.lot_cost_tracking_enabled).toBe(true);
  });
});

describe("organization Kardex settings", () => {
  it("is opt-in and defaults to the lot-specific method", () => {
    const settings = OrgSettingsSchema.parse({});
    expect(settings.kardex_enabled).toBe(false);
    expect(settings.kardex_method).toBe("LOTE");
  });

  it.each([
    "LOTE",
    "PPP",
    "PEPS",
  ] as const)("accepts %s as the organization's official valuation method", (method) => {
    expect(
      OrgSettingsSchema.parse({ kardex_enabled: true, kardex_method: method })
    ).toMatchObject({ kardex_enabled: true, kardex_method: method });
  });

  it("rejects unknown valuation methods", () => {
    expect(() => OrgSettingsSchema.parse({ kardex_method: "LIFO" })).toThrow();
  });
});
