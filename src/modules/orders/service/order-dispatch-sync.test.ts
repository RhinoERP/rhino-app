import { beforeEach, describe, expect, it, vi } from "vitest";
import { recalcParentOrderStatus } from "./orders.service";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  updateParent: vi.fn(),
  confirmSale: vi.fn(),
  dispatchSale: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ from: mocks.from })),
}));
vi.mock("../hooks/update-parent-order-status", () => ({
  updateParentOrderStatus: mocks.updateParent,
}));
vi.mock("@/modules/sales/service/sales.service", () => ({
  confirmIncompleteSaleWithStockDeduction: mocks.confirmSale,
  dispatchSaleFromOrders: mocks.dispatchSale,
}));
vi.mock("@/modules/quotes/service/quotes.service", () => ({}));
vi.mock(
  "@/modules/purchases/service/create-purchase-draft.service",
  () => ({})
);
vi.mock("server-only", () => ({}));

function setupOrder(
  parentStatus: string,
  childStatuses: string[],
  unassignedItems = 0
) {
  const parent = {
    status: parentStatus,
    quote_id: "quote",
    sales_order_id: "sale",
  };
  mocks.from.mockImplementation((table: string) => {
    let isChildren = false;
    const query = {
      select: () => query,
      eq: (column: string) => {
        if (table === "orders" && column === "parent_order_id") {
          isChildren = true;
        }
        if (column === "organization_id" && isChildren) {
          return Promise.resolve({
            data: childStatuses.map((status, index) => ({
              id: `child-${index}`,
              status,
            })),
            error: null,
          });
        }
        return query;
      },
      single: async () => ({ data: parent }),
      maybeSingle: async () => ({ data: { status: "INCOMPLETE" } }),
      is: async () => ({ count: unassignedItems, error: null }),
    };
    return query;
  });
}

const shipment = { deferSaleSyncUntilShipped: true };

describe("sincronización de venta al despachar subpedidos", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    "PURCHASING",
    "PREPARING",
    "IN_PRODUCTION",
  ])("actualiza el estado agregado sin confirmar la venta mientras hay un subpedido en %s", async (pendingStatus) => {
    setupOrder("PREPARING", ["DISPATCHED", pendingStatus, "CANCELLED"]);

    await recalcParentOrderStatus("parent", "org", shipment);

    expect(mocks.updateParent).toHaveBeenCalledWith(
      pendingStatus,
      "parent",
      "org"
    );
    expect(mocks.from).not.toHaveBeenCalledWith("sales_orders");
  });

  it("no sincroniza la venta si todavía hay ítems por asignar", async () => {
    setupOrder("PREPARING", ["DISPATCHED"], 1);

    await recalcParentOrderStatus("parent", "org", shipment);

    expect(mocks.from).not.toHaveBeenCalledWith("sales_orders");
  });

  it("mantiene el cierre habitual de la venta después del último envío", async () => {
    setupOrder("PREPARING", ["DELIVERED", "DISPATCHED", "CANCELLED"]);

    await recalcParentOrderStatus("parent", "org", shipment);

    expect(mocks.updateParent).toHaveBeenCalledWith(
      "DISPATCHED",
      "parent",
      "org"
    );
    expect(mocks.confirmSale).toHaveBeenCalledWith(
      expect.anything(),
      "org",
      "sale"
    );
    expect(mocks.dispatchSale).toHaveBeenCalledWith(
      expect.anything(),
      "org",
      "sale"
    );
  });

  it("mantiene el cierre de un pedido despachado sin subpedidos", async () => {
    setupOrder("DISPATCHED", [], 1);

    await recalcParentOrderStatus("parent", "org");

    expect(mocks.dispatchSale).toHaveBeenCalledWith(
      expect.anything(),
      "org",
      "sale"
    );
  });
});
