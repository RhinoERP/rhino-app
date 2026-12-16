import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  org: vi.fn(),
  admin: vi.fn(),
  client: vi.fn(),
}));

vi.mock("@/modules/sales/service/sales.service", () => ({
  getSalesAccessContext: mocks.access,
}));
vi.mock("@/modules/organizations/service/organizations.service", () => ({
  getOrganizationBySlug: mocks.org,
}));
vi.mock("@/lib/supabase/admin-client", () => ({
  createAdminClient: mocks.admin,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.client,
}));

import { emptyKpis } from "./progress";
import {
  getCurrentSellerBillingProgress,
  getCurrentSellerPrimaryProgress,
  getSellerProgress,
  saveSellerProgressGoal,
  saveSellerProgressLayout,
} from "./progress.service";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

function setup(
  isAdmin = false,
  goalError: { message: string; code: string } | null = null
) {
  const filters: Array<{ table: string; column: string; value: unknown }> = [];
  const upserts: Array<{ table: string; values: Record<string, unknown> }> = [];
  const rows: Record<string, Record<string, unknown>[]> = {
    sales_orders: [
      {
        id: "sale-ana",
        organization_id: "org",
        sales_channel: "WHOLESALE",
        user_id: USER,
        customer_id: "c",
        sale_date: "2026-11-02",
        total_amount: 100,
        total_tax_amount: 21,
        sub_total: 100,
        global_discount_amount: 0,
        currency: "ARS",
        status: "CONFIRMED",
        document_type: "STANDARD",
        invoice_type: "FACTURA_B",
        invoice_number: "0001-0001",
      },
      {
        id: "sale-beto",
        organization_id: "org",
        sales_channel: "WHOLESALE",
        user_id: OTHER,
        customer_id: "c",
        sale_date: "2026-11-03",
        total_amount: 999,
        total_tax_amount: 189,
        currency: "ARS",
        status: "CONFIRMED",
        document_type: "STANDARD",
        invoice_type: "FACTURA_B",
        invoice_number: "0002-0001",
      },
    ],
    sales_order_items: [
      {
        id: "item-ana",
        organization_id: "org",
        sales_order_id: "sale-ana",
        product_id: "box",
        quantity: 8,
        unit_quantity: null,
        is_adjustment: false,
      },
      {
        id: "item-beto",
        organization_id: "org",
        sales_order_id: "sale-beto",
        product_id: "box",
        quantity: 12,
        unit_quantity: null,
        is_adjustment: false,
      },
      {
        id: "item-kg",
        organization_id: "org",
        sales_order_id: "sale-ana",
        product_id: "weight",
        quantity: 5,
        unit_quantity: 12.5,
        is_adjustment: false,
      },
    ],
    products: [
      {
        id: "box",
        organization_id: "org",
        unit_of_measure: "CAJA",
        units_per_box: 6,
      },
      { id: "weight", organization_id: "org", unit_of_measure: "KG" },
    ],
    sales_quote_requests: [
      {
        organization_id: "org",
        created_by: USER,
        status: "APPROVED",
        sales_order_id: "order-1",
      },
      {
        organization_id: "org",
        created_by: OTHER,
        status: "PENDING_APPROVAL",
        sales_order_id: null,
      },
    ],
    commercial_visits: [
      {
        id: "visit-ana",
        organization_id: "org",
        seller_id: USER,
        customer_id: "c",
        site_id: "site-a",
        visit_date: "2026-11-02",
        checked_in_at: "2026-11-02",
        review_status: "confirmed",
      },
      {
        id: "visit-beto",
        organization_id: "org",
        seller_id: OTHER,
        customer_id: "c",
        site_id: "site-b",
        visit_date: "2026-11-03",
        checked_in_at: null,
        review_status: "not_visited",
      },
    ],
    commercial_visit_documents: [
      {
        id: "link-1",
        organization_id: "org",
        visit_id: "visit-ana",
        sales_order_id: "sale-ana",
      },
      {
        id: "link-2",
        organization_id: "org",
        visit_id: "visit-beto",
        sales_order_id: "sale-beto",
      },
    ],
    seller_progress_goals: [],
    organization_members: [
      { user_id: USER, organization_id: "org", is_active: true },
      { user_id: OTHER, organization_id: "org", is_active: true },
    ],
  };
  const from = (table: string) => {
    const conditions: Array<(row: Record<string, unknown>) => boolean> = [];
    const query = {
      select: () => query,
      eq: (column: string, value: unknown) => {
        filters.push({ table, column, value });
        conditions.push(
          (row: Record<string, unknown>) => row[column] === value
        );
        return query;
      },
      gte: (column: string, value: string) => {
        conditions.push((row) => String(row[column]) >= value);
        return query;
      },
      lt: (column: string, value: string) => {
        conditions.push((row) => String(row[column]) < value);
        return query;
      },
      or: (expression: string) => {
        filters.push({ table, column: "or", value: expression });
        return query;
      },
      in: (column: string, values: unknown[]) => {
        conditions.push((row: Record<string, unknown>) =>
          values.includes(row[column])
        );
        return query;
      },
      not: (column: string, _operator: string, value: unknown) => {
        conditions.push(
          (row: Record<string, unknown>) => row[column] !== value
        );
        return query;
      },
      is: () => query,
      order: () => query,
      range: async () => ({
        data: (rows[table] ?? []).filter((row) =>
          conditions.every((condition) => condition(row))
        ),
        error: table === "seller_progress_goals" ? goalError : null,
      }),
      maybeSingle: () => {
        let data: Record<string, unknown> | null = { user_id: USER };
        if (table === "organization_settings") {
          data = rows.organization_settings?.[0] ?? null;
        } else if (table === "seller_progress_goals") {
          data = rows.seller_progress_goals[0] ?? null;
        }
        return { data, error: null };
      },
      upsert: (values: Record<string, unknown>) => {
        upserts.push({ table, values });
        return { error: null };
      },
    };
    return query;
  };
  mocks.access.mockResolvedValue({
    userId: USER,
    currentUser: { name: "Ana" },
    canRead: true,
    canManage: true,
    isOrganizationAdmin: isAdmin,
  });
  mocks.org.mockResolvedValue({ id: "org" });
  mocks.client.mockResolvedValue({ from });
  mocks.admin.mockReturnValue({
    from,
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: {
            user: {
              user_metadata: { full_name: id === USER ? "Ana" : "Beto" },
            },
          },
          error: null,
        }),
      },
    },
  });
  return { filters, upserts, rows };
}

describe("acceso al progreso", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-15T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("rechaza antes de consultar datos si no tiene permiso", async () => {
    mocks.access.mockResolvedValue({
      userId: USER,
      canRead: false,
      canManage: false,
      isOrganizationAdmin: false,
    });
    await expect(getSellerProgress("org")).rejects.toThrow("Sin permiso");
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it("filtra ventas, visitas, documentos y metas al usuario autenticado", async () => {
    const { filters } = setup();
    const result = await getSellerProgress("org", "2026-11-01");
    expect(result.goalsAvailable).toBe(true);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].actual).toMatchObject({
      billing: 79,
      units: 8,
      sellingSites: 1,
      kilos: 12.5,
      boxes: 1,
      newCustomers: 1,
      buyingCustomers: 1,
      products: 2,
      visitedCustomers: 1,
    });
    for (const [table, column] of [
      ["sales_orders", "user_id"],
      ["commercial_visits", "seller_id"],
      ["seller_progress_goals", "seller_id"],
    ]) {
      expect(filters).toContainEqual({ table, column, value: USER });
    }
  });

  it("ignora el rango de URL para vendedores y no expone el equipo", async () => {
    setup();
    const result = await getSellerProgress("org", "2026-11-01", {
      from: "2026-11-03",
      to: "2026-11-03",
    });
    expect(result.range).toBeUndefined();
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].actual.billing).toBe(79);
  });

  it("respeta el diseño de la organización y no mezcla objetivos de marcas ajenas", async () => {
    const { rows, filters } = setup();
    rows.organization_settings = [
      {
        organization_id: "org",
        settings: {
          seller_progress_hidden_kpis: ["billing", "brandSales"],
          seller_progress_brands: ["Sol"],
        },
      },
    ];
    rows.products[0].brand = "Sol";
    rows.sales_order_items[0].subtotal = 60;
    rows.seller_progress_goals.push({
      id: "goal-ana",
      organization_id: "org",
      seller_id: USER,
      period_month: "2026-11-01",
      metric_targets: {
        ...emptyKpis(),
        brandSales: { Sol: 100, "Marca ajena": 900 },
      },
    });
    const progress = await getSellerProgress("org");
    expect(progress.hiddenKpis).toEqual(["billing", "brandSales"]);
    expect(progress.brands).toEqual([]);
    expect(progress.rows[0].brands).toEqual({});
    expect(progress.rows[0].brandTargets).toEqual({});
    expect(progress.rows[0].actual.billing).toBe(0);
    expect(progress.brandOptions).toEqual([]);
    expect(filters).toContainEqual({
      table: "organization_settings",
      column: "organization_id",
      value: "org",
    });
  });

  it("el administrador conserva los valores y objetivos ocultos para reactivarlos", async () => {
    const { rows } = setup(true);
    rows.organization_settings = [
      {
        organization_id: "org",
        settings: {
          seller_progress_hidden_kpis: ["brandSales"],
          seller_progress_brands: ["Sol"],
        },
      },
    ];
    rows.products[0].brand = "Sol";
    rows.sales_order_items[0].subtotal = 60;
    rows.seller_progress_goals.push({
      id: "goal-ana",
      organization_id: "org",
      seller_id: USER,
      period_month: "2026-11-01",
      metric_targets: {
        ...emptyKpis(),
        brandSales: { Sol: 100, "Marca ajena": 900 },
      },
    });
    const progress = await getSellerProgress("org");
    expect(progress.brands).toEqual(["Sol"]);
    expect(progress.rows[0].brands).toEqual({ Sol: 60 });
    expect(progress.rows[0].brandTargets).toEqual({ Sol: 100 });
  });

  it("solo el administrador activo puede modificar visibilidad y marcas de su organización", async () => {
    setup();
    await expect(
      saveSellerProgressLayout({
        orgSlug: "org",
        hiddenKpis: ["billing"],
        brands: [],
      })
    ).rejects.toThrow("Solo el administrador");

    const { rows, upserts } = setup(true);
    rows.products[0].brand = "Sol";
    await expect(
      saveSellerProgressLayout({
        orgSlug: "org",
        hiddenKpis: ["billing"],
        brands: ["Marca ajena"],
      })
    ).rejects.toThrow("no pertenece");
    await saveSellerProgressLayout({
      orgSlug: "org",
      hiddenKpis: ["billing"],
      brands: ["Sol"],
    });
    expect(upserts).toContainEqual({
      table: "organization_settings",
      values: expect.objectContaining({
        organization_id: "org",
        settings: expect.objectContaining({
          seller_progress_hidden_kpis: ["billing"],
          seller_progress_brands: ["Sol"],
        }),
      }),
    });
  });

  it("guarda una medida independiente por marca y proveedor y su visibilidad", async () => {
    const { rows, upserts } = setup(true);
    rows.products[0].brand = "Sol";
    rows.suppliers = [
      {
        id: OTHER,
        name: "Distribuidora",
        organization_id: "org",
      },
    ];
    await saveSellerProgressLayout({
      orgSlug: "org",
      hiddenKpis: [],
      brands: ["Sol"],
      suppliers: [OTHER],
      suppliersHidden: true,
      brandMeasures: { Sol: "billing" },
      supplierMeasures: { [OTHER]: "kilos" },
    });
    expect(upserts).toContainEqual({
      table: "organization_settings",
      values: expect.objectContaining({
        settings: expect.objectContaining({
          seller_progress_suppliers: [OTHER],
          seller_progress_suppliers_hidden: true,
          seller_progress_brand_measures: { Sol: "billing" },
          seller_progress_supplier_measures: { [OTHER]: "kilos" },
        }),
      }),
    });
    await expect(
      saveSellerProgressLayout({
        orgSlug: "org",
        hiddenKpis: [],
        brands: ["Sol"],
        brandMeasures: { "Marca ajena": "billing" },
      })
    ).rejects.toThrow("medidas");
    for (const kind of ["brand", "supplier"] as const) {
      await expect(
        saveSellerProgressLayout({
          orgSlug: "org",
          hiddenKpis: [],
          brands: ["Sol"],
          suppliers: [OTHER],
          primary: {
            kind,
            ref: kind === "brand" ? "Sol" : OTHER,
            measure: "billing",
          },
        })
      ).rejects.toThrow("indicador general");
    }
  });

  it("reemplaza una meta principal antigua de marca por facturación general", async () => {
    const { rows } = setup();
    rows.organization_settings = [
      {
        organization_id: "org",
        settings: {
          seller_progress_primary: {
            kind: "brand",
            ref: "Sol",
            measure: "units",
          },
        },
      },
    ];
    expect((await getSellerProgress("org")).primary).toEqual({
      kind: "kpi",
      ref: "",
      measure: "billing",
    });
    expect(await getCurrentSellerPrimaryProgress("org")).toMatchObject({
      measure: "billing",
      label: "Facturación neta sin IVA",
    });
  });

  it("conserva metas por marca aunque el indicador esté oculto y rechaza marcas ajenas", async () => {
    const { rows, upserts } = setup(true);
    rows.organization_settings = [
      {
        organization_id: "org",
        settings: {
          seller_progress_hidden_kpis: ["brandSales"],
          seller_progress_brands: ["Sol"],
        },
      },
    ];
    rows.seller_progress_goals.push({
      id: "existing",
      organization_id: "org",
      seller_id: USER,
      period_month: "2026-11-01",
      metric_targets: { ...emptyKpis(), brandSales: { Antigua: 20 } },
    });
    const input = {
      orgSlug: "org",
      month: "2026-11-01",
      sellerId: USER,
      targets: { ...emptyKpis(), billing: 150 },
      brandTargets: { Sol: 40 },
    };
    await saveSellerProgressGoal(input);
    expect(upserts).toContainEqual({
      table: "seller_progress_goals",
      values: expect.objectContaining({
        metric_targets: expect.objectContaining({
          brandSales: { Antigua: 20, Sol: 40 },
        }),
      }),
    });
    await expect(
      saveSellerProgressGoal({
        ...input,
        brandTargets: { "Marca ajena": 100 },
      })
    ).rejects.toThrow("marcas configuradas");
  });

  it("el inicio móvil consulta solo la facturación y meta propia, incluso para administradores", async () => {
    const { filters, rows } = setup(true);
    rows.seller_progress_goals.push({
      id: "goal-ana",
      organization_id: "org",
      seller_id: USER,
      period_month: "2026-11-01",
      metric_targets: { billing: 200, units: 0, sellingSites: 0 },
    });
    rows.seller_progress_goals.push({
      id: "goal-beto",
      organization_id: "org",
      seller_id: OTHER,
      period_month: "2026-11-01",
      metric_targets: { billing: 999, units: 0, sellingSites: 0 },
    });
    const result = await getCurrentSellerBillingProgress("org");
    expect(result).toMatchObject({
      month: "2026-11-01",
      actual: 79,
      target: 200,
      goalsAvailable: true,
    });
    expect(filters).toContainEqual({
      table: "sales_orders",
      column: "user_id",
      value: USER,
    });
    expect(filters).toContainEqual({
      table: "seller_progress_goals",
      column: "seller_id",
      value: USER,
    });
    expect(filters.some((filter) => filter.table === "commercial_visits")).toBe(
      false
    );
  });

  it("mantiene la facturación visible si aún no hay metas disponibles", async () => {
    setup(false, { code: "PGRST205", message: "missing goals" });
    expect(await getCurrentSellerBillingProgress("org")).toMatchObject({
      actual: 79,
      target: 0,
      goalsAvailable: false,
    });
  });

  it("excluye la facturación y unidades de Mercado Libre del progreso mayorista", async () => {
    const { rows } = setup(true);
    rows.organization_settings = [
      {
        organization_id: "org",
        settings: { seller_progress_brands: ["Sol"] },
      },
    ];
    rows.products[0].brand = "Sol";
    rows.sales_order_items[0].subtotal = 60;
    rows.sales_orders.push({
      ...rows.sales_orders[0],
      id: "sale-meli",
      sales_channel: "MERCADO_LIBRE",
      status: "DELIVERED",
      arca_status: "authorized",
      arca_authorized_at: "2026-11-03T13:00:00Z",
    });
    rows.sales_order_items.push({
      ...rows.sales_order_items[0],
      id: "item-meli",
      sales_order_id: "sale-meli",
      quantity: 24,
    });

    const progress = await getSellerProgress("org");
    expect(progress.rows[0].actual).toMatchObject({
      billing: 79,
      units: 8,
      boxes: 1,
      buyingCustomers: 1,
      newCustomers: 1,
    });
    expect(progress.rows[0].brands).toEqual({ Sol: 60 });
    expect(await getCurrentSellerBillingProgress("org")).toMatchObject({
      actual: 79,
    });
  });

  it("solo un administrador puede guardar metas", async () => {
    setup();
    await expect(
      saveSellerProgressGoal({
        orgSlug: "org",
        month: "2026-11-01",
        sellerId: OTHER,
        targets: {
          ...emptyKpis(),
          billing: 1,
          units: 0,
          sellingSites: 0,
        },
      })
    ).rejects.toThrow("Solo el administrador");
  });

  it("el administrador ve el equipo completo", async () => {
    const { filters } = setup(true);
    const result = await getSellerProgress("org", "2026-11-01");
    expect(result.rows.map((row) => row.sellerName)).toEqual(["Ana", "Beto"]);
    expect(result.rows.map((row) => row.actual.billing)).toEqual([79, 810]);
    expect(
      filters.some(
        (filter) =>
          filter.table === "sales_orders" && filter.column === "user_id"
      )
    ).toBe(false);
  });

  it("filtra el avance del equipo por fechas inclusivas y conserva metas mensuales", async () => {
    const { rows } = setup(true);
    rows.products[0].brand = "Sol";
    rows.sales_order_items[0].subtotal = 60;
    rows.organization_settings = [
      {
        organization_id: "org",
        settings: { seller_progress_brands: ["Sol"] },
      },
    ];
    rows.seller_progress_goals.push({
      id: "goal-ana",
      organization_id: "org",
      seller_id: USER,
      period_month: "2026-11-01",
      metric_targets: {
        ...emptyKpis(),
        billing: 500,
        brandSales: { Sol: 100 },
      },
    });
    const progress = await getSellerProgress("org", "2026-11-01", {
      from: "2026-11-02",
      to: "2026-11-02",
    });
    expect(progress.range).toEqual({ from: "2026-11-02", to: "2026-11-02" });
    expect(progress.rows[0].actual).toMatchObject({
      billing: 79,
      units: 8,
      visitedCustomers: 1,
    });
    expect(progress.rows[1].actual).toMatchObject({ billing: 0, units: 0 });
    expect(progress.rows[0].brandUnits).toEqual({ Sol: 8 });
    expect(progress.rows[0].targets.billing).toBe(500);
    await expect(
      getSellerProgress("org", "2026-11-01", {
        from: "2026-11-04",
        to: "2026-11-02",
      })
    ).rejects.toThrow("Rango");
    await expect(
      getSellerProgress("org", "2026-11-01", {
        from: "2026-10-31",
        to: "2026-11-02",
      })
    ).rejects.toThrow("Rango");
  });

  it("mantiene el avance si falta la migración de objetivos", async () => {
    setup(true, {
      code: "PGRST205",
      message:
        "Could not find the table 'public.seller_progress_goals' in the schema cache",
    });
    const result = await getSellerProgress("org");
    expect(result.goalsAvailable).toBe(false);
    expect(result.rows.map((row) => row.actual.billing)).toEqual([79, 810]);
    expect(result.rows.every((row) => row.targets.billing === 0)).toBe(true);
  });

  it("no oculta otros errores al consultar las metas", async () => {
    setup(true, { code: "42501", message: "permission denied" });
    await expect(getSellerProgress("org")).rejects.toThrow("permission denied");
  });

  it("sigue mostrando KPI si falta la nueva columna de objetivos", async () => {
    setup(true, {
      code: "42703",
      message: "column metric_targets does not exist",
    });
    const result = await getSellerProgress("org");
    expect(result.goalsAvailable).toBe(false);
    expect(result.rows[0].actual.sellingSites).toBe(1);
  });

  it("no reinterpreta metas de facturación bruta y unidades sueltas como los nuevos KPI", async () => {
    const { rows } = setup(true);
    rows.seller_progress_goals.push({
      id: "old-goal",
      organization_id: "org",
      seller_id: USER,
      period_month: "2026-11-01",
      metric_targets: {
        billing: 121,
        units: 2,
        boxes: 1,
        visits: 3,
      },
    });
    const result = await getSellerProgress("org");
    expect(result.rows[0].targets).toMatchObject({
      billing: 0,
      units: 0,
      sellingSites: 0,
    });
  });

  it("guarda por vendedor y mes con la sesión del administrador", async () => {
    const { upserts } = setup(true);
    await saveSellerProgressGoal({
      orgSlug: "org",
      month: "2026-11-01",
      sellerId: OTHER,
      targets: {
        ...emptyKpis(),
        billing: 100,
        units: 20,
        sellingSites: 2,
      },
    });
    expect(mocks.admin).not.toHaveBeenCalled();
    expect(upserts).toEqual([
      {
        table: "seller_progress_goals",
        values: expect.objectContaining({
          organization_id: "org",
          seller_id: OTHER,
          period_month: "2026-11-01",
          target_amount: 100,
          metric_targets: expect.objectContaining({
            billing: 100,
            units: 20,
            sellingSites: 2,
          }),
        }),
      },
    ]);
  });

  it("no duplica un punto por varias ventas ni visitas y calcula neto con descuentos en USD", async () => {
    const { rows } = setup(true);
    rows.sales_orders.push(
      {
        id: "sale-ana-2",
        organization_id: "org",
        sales_channel: "WHOLESALE",
        user_id: USER,
        customer_id: "c",
        sale_date: "2026-11-04",
        total_amount: 121,
        total_tax_amount: 21,
        currency: "USD",
        exchange_rate: 1000,
        status: "CONFIRMED",
        document_type: "STANDARD",
        invoice_type: "FACTURA_B",
        invoice_number: "0001-0002",
      },
      {
        id: "sale-ana-3",
        organization_id: "org",
        sales_channel: "WHOLESALE",
        user_id: USER,
        customer_id: "c",
        sale_date: "2026-11-05",
        total_amount: 95,
        total_tax_amount: null,
        sub_total: 100,
        global_discount_amount: 5,
        currency: "ARS",
        status: "CONFIRMED",
        document_type: "STANDARD",
        invoice_type: "FACTURA_B",
        invoice_number: "0001-0003",
      }
    );
    rows.commercial_visits.push({
      id: "visit-ana-again",
      organization_id: "org",
      seller_id: USER,
      customer_id: "c",
      site_id: "site-a",
      checked_in_at: "2026-11-05",
    });
    rows.commercial_visit_documents.push(
      {
        id: "link-3",
        organization_id: "org",
        visit_id: "visit-ana",
        sales_order_id: "sale-ana-2",
      },
      {
        id: "link-4",
        organization_id: "org",
        visit_id: "visit-ana-again",
        sales_order_id: "sale-ana-3",
      }
    );
    const result = await getSellerProgress("org");
    expect(result.rows[0].actual).toMatchObject({
      billing: 100_174,
      sellingSites: 1,
      units: 8,
    });
  });
});
