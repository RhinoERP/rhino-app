import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createDatasetReader } from "./loaders";

describe("Período comercial", () => {
  it.each([
    ["ventas", "sales_orders", ""],
    ["ventas_productos", "sales_order_items", "sales_orders."],
  ])("filtra y agrupa %s por despacho en Argentina", async (dataset, table, prefix) => {
    const requests = new Map<string, URLSearchParams>();
    const sale = {
      id: "sale-1",
      sale_date: "2026-11-30",
      dispatched_at: "2027-01-01T02:59:59.999999Z",
      status: "DELIVERED",
      currency: "ARS",
      total_amount: 100,
    };
    const responses: Record<string, unknown[]> = {
      sales_orders: [sale],
      sales_order_items: [
        { sales_order_id: sale.id, sales_orders: sale, subtotal: 100 },
      ],
      get_organization_members_with_users: [{ user_id: "seller-1" }],
    };
    const db = createClient("https://example.invalid", "test", {
      global: {
        fetch: (url) => {
          const request = new URL(String(url));
          const name = request.pathname.split("/").at(-1) ?? "";
          requests.set(name, request.searchParams);
          return Promise.resolve(Response.json(responses[name] ?? []));
        },
      },
    });
    const ctx = {
      db,
      userDb: db,
      organizationId: "org-1",
      orgSlug: "demo",
      restrictToUserId: "seller-1",
      today: "2026-12-31",
    };
    const range = { from: "2026-12-01", to: "2026-12-31" };
    const read = createDatasetReader({ ...ctx, salesByDispatch: true });
    const result = await read(dataset, range, ["facturacion"]);
    expect(result.rows[0].fecha).toBe("2026-12-31");
    const query = requests.get(table);
    expect(query?.getAll(`${prefix}dispatched_at`)).toEqual([
      "gte.2026-12-01T00:00:00-03:00",
      "lt.2027-01-01T00:00:00-03:00",
    ]);
    expect(query?.has(`${prefix}sale_date`)).toBe(false);
    expect(query?.get(`${prefix}status`)).toBe("in.(DISPATCH,DELIVERED)");
    expect(query?.get(`${prefix}user_id`)).toBe("eq.seller-1");
    expect(query?.get("organization_id")).toBe("eq.org-1");

    const original = await createDatasetReader(ctx)(
      dataset,
      { from: "2026-11-01", to: "2026-11-30" },
      ["facturacion"]
    );
    expect(original.rows[0].fecha).toBe("2026-11-30");
    expect(requests.get(table)?.getAll(`${prefix}sale_date`)).toEqual([
      "gte.2026-11-01",
      "lt.2026-12-01",
    ]);
  });
});

describe("Ventas: unidades y kilos por cliente", () => {
  it("carga las líneas del vendedor sin duplicar comprobantes ni leer líneas ajenas", async () => {
    const filters: { table: string; field: string; value: unknown }[] = [];
    const tables: string[] = [];
    const rows: Record<string, Record<string, unknown>[]> = {
      sales_orders: [
        {
          id: "sale-1",
          user_id: "seller-1",
          customer_id: "customer-1",
          sale_date: "2026-12-01",
          total_amount: 100,
          status: "CONFIRMED",
          currency: "ARS",
        },
        {
          id: "sale-2",
          user_id: "seller-1",
          customer_id: "customer-1",
          sale_date: "2026-12-02",
          total_amount: 50,
          status: "CONFIRMED",
          currency: "ARS",
        },
        {
          id: "sale-foreign",
          user_id: "seller-2",
          customer_id: "customer-2",
          sale_date: "2026-12-01",
          total_amount: 900,
          status: "CONFIRMED",
          currency: "ARS",
        },
      ],
      sales_order_items: [
        {
          id: "item-1",
          sales_order_id: "sale-1",
          product_id: "p-kg",
          quantity: 2,
          unit_quantity: 3.5,
        },
        {
          id: "item-2",
          sales_order_id: "sale-1",
          product_id: "p-un",
          quantity: 4,
        },
        {
          id: "item-foreign",
          sales_order_id: "sale-foreign",
          product_id: "p-kg",
          quantity: 100,
          unit_quantity: 100,
        },
      ],
      products: [
        { id: "p-kg", unit_of_measure: "KG" },
        { id: "p-un", unit_of_measure: "UN" },
      ],
      customers: [
        {
          id: "customer-1",
          assigned_seller_id: "seller-1",
          business_name: "Cliente propio",
        },
      ],
      warehouses: [],
    };
    const db = {
      from: (table: string) => {
        tables.push(table);
        const eqs: { field: string; value: unknown }[] = [];
        const includes: { field: string; values: unknown[] }[] = [];
        const query = {
          select: () => query,
          eq: (field: string, value: unknown) => {
            eqs.push({ field, value });
            filters.push({ table, field, value });
            return query;
          },
          in: (field: string, values: unknown[]) => {
            includes.push({ field, values });
            return query;
          },
          gte: () => query,
          lt: () => query,
          order: () => query,
          range: async () => ({
            data: (rows[table] ?? []).filter((row) => {
              if (
                !eqs.every(({ field, value }) => {
                  if (field === "sales_orders.user_id") {
                    return rows.sales_orders.some(
                      (sale) =>
                        sale.id === row.sales_order_id && sale.user_id === value
                    );
                  }
                  return field === "organization_id" || row[field] === value;
                })
              ) {
                return false;
              }
              return includes.every(({ field, values }) =>
                values.includes(row[field])
              );
            }),
            error: null,
          }),
        };
        return query;
      },
    };
    const read = createDatasetReader({
      db: db as never,
      userDb: {
        rpc: async () => ({
          data: [{ user_id: "seller-1", full_name: "Ana" }],
        }),
      } as never,
      organizationId: "org-1",
      orgSlug: "demo",
      restrictToUserId: "seller-1",
      today: "2026-12-03",
    });
    const range = { from: "2026-12-01", to: "2026-12-03" };
    const result = await read("ventas", range, [
      "facturacion",
      "ventas",
      "unidades",
      "kilos",
    ]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({
      cliente: "Cliente propio",
      total: 100,
      unidades: 6,
      kilos: 3.5,
    });
    expect(result.rows[1]).toMatchObject({
      total: 50,
      unidades: 0,
      kilos: 0,
    });
    expect(filters).toContainEqual({
      table: "sales_orders",
      field: "user_id",
      value: "seller-1",
    });
    expect(filters).toContainEqual({
      table: "sales_order_items",
      field: "sales_orders.user_id",
      value: "seller-1",
    });
    for (const table of ["sales_orders", "sales_order_items", "products"]) {
      expect(filters).toContainEqual({
        table,
        field: "organization_id",
        value: "org-1",
      });
    }

    const itemReads = tables.filter(
      (table) => table === "sales_order_items"
    ).length;
    await read("ventas", range, ["facturacion", "ventas"]);
    expect(
      tables.filter((table) => table === "sales_order_items")
    ).toHaveLength(itemReads);
  });
});
