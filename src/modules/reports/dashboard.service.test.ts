import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  reader: vi.fn(),
  createReader: vi.fn(),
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

  it("filtra la lectura de ventas y no devuelve objetivos ajenos", async () => {
    const data = await loadDashboard(access, { withoutSession: true });
    expect(mocks.createReader).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: "org-1",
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
});
