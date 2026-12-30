import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  reader: vi.fn(),
  createReader: vi.fn(),
  settings: { current: {} as Record<string, unknown> },
}));

vi.mock("@/lib/supabase/admin-client", () => ({
  createAdminClient: mocks.admin,
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("./loaders", () => ({
  createDatasetReader: mocks.createReader,
  MAX_ROWS: 100_000,
}));
vi.mock("./run-report", () => ({
  availableDatasets: () => [{ id: "ventas_productos" }],
  ReportError: class ReportError extends Error {},
}));

import { loadDashboard } from "./dashboard.service";

const access = {
  orgSlug: "demo",
  organizationId: "org-1",
  userId: "seller-1",
  userName: "Ana",
  isManager: false,
  permissions: ["sales.read"],
  sellerReportsEnabled: true,
};

describe("Tablero comercial acotado al vendedor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
    mocks.createReader.mockReturnValue(mocks.reader);
    mocks.settings.current = {};
    mocks.reader.mockResolvedValue({
      rows: [
        {
          fecha: "2026-12-02",
          cliente_id: "customer-1",
          cliente: "Almacén",
          vendedor_id: "seller-1",
          vendedor: "Ana",
          producto: "Gaseosa",
          unidad_medida: "UN",
          proveedor: "Distribuidora",
          marca: "Marca",
          categoria: "Bebidas",
          unidades: 5,
          importe: 500,
        },
      ],
      truncated: false,
      notes: [],
    });
    mocks.admin.mockReturnValue({
      from: (table: string) => {
        const goals = [
          {
            seller_id: "seller-1",
            kind: "unidades",
            supplier: "",
            ref: "",
            target: 10,
          },
          {
            seller_id: "seller-2",
            kind: "unidades",
            supplier: "",
            ref: "",
            target: 100,
          },
        ];
        const amounts = [
          {
            seller_id: "seller-1",
            target_amount: 1000,
            metric_targets: { sellingSites: 1 },
          },
          {
            seller_id: "seller-2",
            target_amount: 9000,
            metric_targets: { sellingSites: 1 },
          },
        ];
        let data: Record<string, unknown>[] = [];
        if (table === "report_dashboard_kpi_goals") {
          data = goals;
        } else if (table === "seller_progress_goals") {
          data = amounts;
        }
        const query = {
          select: () => query,
          eq: () => query,
          maybeSingle: async () => ({
            data:
              table === "organization_settings"
                ? { settings: mocks.settings.current }
                : null,
            error: null,
          }),
          // biome-ignore lint/suspicious/noThenProperty: Supabase query builders are PromiseLike
          then: (resolve: (value: unknown) => void) => {
            resolve({ data, error: null });
          },
        };
        return query;
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("aplica el despacho también al tablero sin sesión", async () => {
    mocks.settings.current = { report_sales_by_dispatch: true };
    const data = await loadDashboard(access, { withoutSession: true });
    expect(data.salesByDispatch).toBe(true);
    expect(mocks.createReader).toHaveBeenCalledWith(
      expect.objectContaining({
        salesByDispatch: true,
        restrictToUserId: "seller-1",
      })
    );
  });

  it("filtra la lectura de ventas y no devuelve objetivos ajenos", async () => {
    const data = await loadDashboard(access, { withoutSession: true });
    expect(mocks.createReader).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: "org-1",
        salesByDispatch: false,
        restrictToUserId: "seller-1",
      })
    );
    expect(data.units.actual).toBe(5);
    expect(data.units.target).toBe(10);
    expect(data.revenueGoals).toEqual({ "seller-1": 1000 });
    expect(data.goals).toHaveLength(1);
    expect(data.zones).toBeNull();
    expect(data.sellers).toEqual([{ id: "seller-1", name: "Ana" }]);
  });

  it("filtra el tablero por proveedor sin perder las opciones para cambiarlo", async () => {
    mocks.reader.mockResolvedValue({
      rows: [
        {
          fecha: "2026-12-02",
          cliente_id: "customer-1",
          vendedor_id: "seller-1",
          unidad_medida: "UN",
          proveedor: "Distribuidora",
          categoria: "Bebidas",
          producto: "Gaseosa",
          unidades: 5,
          importe: 500,
        },
        {
          fecha: "2026-12-03",
          cliente_id: "customer-2",
          vendedor_id: "seller-1",
          unidad_medida: "UN",
          proveedor: "Roberto LV",
          categoria: "Lácteos",
          producto: "Leche",
          unidades: 200,
          importe: 20_000,
        },
      ],
      truncated: false,
      notes: [],
    });
    const data = await loadDashboard(access, {
      withoutSession: true,
      supplier: "Distribuidora",
    });
    expect(data.units.actual).toBe(5);
    expect(data.units.target).toBeNull();
    expect(data.revenue.actual).toBe(500);
    expect(data.breakdown.categoria.map((row) => row.name)).toEqual([
      "Bebidas",
    ]);
    expect(data.breakdown.proveedor.map((row) => row.name)).toEqual([
      "Distribuidora",
    ]);
    expect(data.options.suppliers).toEqual(["Distribuidora", "Roberto LV"]);
    expect(data.hasGoals).toBe(false);
  });

  it("muestra kilos y cajas únicamente de las ventas alcanzadas del vendedor", async () => {
    mocks.reader.mockResolvedValue({
      rows: [
        {
          fecha: "2026-12-02",
          vendedor_id: "seller-1",
          cliente_id: "customer-1",
          unidad_medida: "KG",
          unidades: 2,
          kilos_kg: 7.5,
          cajas: 0,
          importe: 100,
        },
        {
          fecha: "2026-12-03",
          vendedor_id: "seller-1",
          cliente_id: "customer-1",
          unidad_medida: "CAJA",
          unidades: 12,
          kilos_kg: 0,
          cajas: 2,
          importe: 200,
        },
      ],
      truncated: false,
      notes: [],
    });
    const data = await loadDashboard(access, { withoutSession: true });
    expect(data.kilos.actual).toBe(7.5);
    expect(data.boxes.actual).toBe(2);
    expect(data.units.actual).toBe(12);
    expect(mocks.createReader).toHaveBeenCalledWith(
      expect.objectContaining({ restrictToUserId: "seller-1" })
    );
  });

  it("no entrega objetivos ni zonas ajenas aunque un vendedor conserve permiso admin", async () => {
    const data = await loadDashboard(
      { ...access, isManager: true, isSeller: true },
      { withoutSession: true, sellerId: "seller-2" }
    );
    expect(mocks.createReader).toHaveBeenCalledWith(
      expect.objectContaining({ restrictToUserId: "seller-1" })
    );
    expect(data.isManager).toBe(false);
    expect(data.sellerId).toBe("seller-1");
    expect(data.sellers).toEqual([{ id: "seller-1", name: "Ana" }]);
    expect(data.goals).toHaveLength(1);
    expect(data.revenueGoals).toEqual({ "seller-1": 1000 });
    expect(data.zones).toBeNull();
  });

  it("excluye clientes y objetivos de zonas del total del tablero", async () => {
    mocks.settings.current = {
      report_excluded_customer_ids: ["11111111-1111-4111-8111-111111111111"],
      report_excluded_seller_ids: ["22222222-2222-4222-8222-222222222222"],
    };
    mocks.reader.mockResolvedValue({
      rows: [
        {
          fecha: "2026-12-02",
          cliente_id: "11111111-1111-4111-8111-111111111111",
          vendedor_id: "seller-1",
          unidad_medida: "UN",
          unidades: 5,
          importe: 500,
        },
        {
          fecha: "2026-12-03",
          cliente_id: "customer-2",
          vendedor_id: "seller-1",
          unidad_medida: "UN",
          unidades: 3,
          importe: 300,
        },
      ],
      truncated: false,
      notes: [],
    });
    const data = await loadDashboard(access, { withoutSession: true });
    expect(data.units.actual).toBe(3);
    expect(data.revenue.actual).toBe(300);
    expect(data.buyers.customers.map((c) => c.id)).toEqual(["customer-2"]);
  });
});
