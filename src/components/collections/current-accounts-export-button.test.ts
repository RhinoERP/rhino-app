import { describe, expect, it } from "vitest";
import type { CustomerGroup } from "./current-accounts";
import { buildReceivableRows } from "./current-accounts-export-button";

describe("exportación de cuenta corriente de clientes", () => {
  it("distingue NC aplicadas del crédito libre sin descontar dos veces", () => {
    const groups = [
      {
        id: "cliente-1",
        name: "Cliente",
        items: [
          {
            label: "Factura 1",
            salesOrderId: "venta-1",
            sellerName: null,
            dueDate: "2026-12-21",
            total: 100,
            pending: 65,
            currency: "ARS",
          },
        ],
      },
    ] as CustomerGroup[];
    const rows = buildReceivableRows(
      groups,
      [{ customerId: "cliente-1", currency: "ARS", amount: 10 }],
      [
        {
          salesOrderId: "venta-1",
          number: "12",
          issueDate: "2026-12-21",
          amount: 45,
          appliedAmount: 35,
          isReturn: false,
        },
      ]
    );

    expect(rows[2]).toEqual([
      "Factura 1",
      "",
      expect.any(String),
      100,
      65,
      "ARS",
      "",
      "",
      "",
    ]);
    expect(rows[3]?.[0]).toBe("NC 12");
    expect(rows[3]?.[8]).toBe(35);
    expect(rows[4]).toEqual([
      "Saldo cliente",
      "",
      "",
      "",
      65,
      "ARS",
      10,
      55,
      "",
    ]);
  });

  it("mantiene saldos separados por moneda", () => {
    const groups = [
      {
        id: "cliente-1",
        name: "Cliente",
        items: [
          {
            label: "Factura 1",
            salesOrderId: "venta-1",
            dueDate: "2026-12-21",
            total: 100,
            pending: 100,
            currency: "ARS",
          },
          {
            label: "Factura 2",
            salesOrderId: "venta-2",
            dueDate: "2026-12-21",
            total: 20,
            pending: 20,
            currency: "USD",
          },
        ],
      },
    ] as CustomerGroup[];
    const rows = buildReceivableRows(groups, [
      { customerId: "cliente-1", currency: "ARS", amount: 120 },
    ]);

    expect(rows.filter((row) => row[0] === "Saldo cliente")).toEqual([
      ["Saldo cliente", "", "", "", 100, "ARS", 120, -20, ""],
      ["Saldo cliente", "", "", "", 20, "USD", 0, 20, ""],
    ]);
  });

  it("deja la factura íntegra si la NC se eligió como crédito disponible", () => {
    const groups = [
      {
        id: "cliente-1",
        name: "Cliente",
        items: [
          {
            label: "Factura 1",
            salesOrderId: "venta-1",
            dueDate: "2026-12-21",
            total: 100,
            pending: 100,
            currency: "ARS",
          },
        ],
      },
    ] as CustomerGroup[];
    const rows = buildReceivableRows(
      groups,
      [{ customerId: "cliente-1", currency: "ARS", amount: 30 }],
      [
        {
          salesOrderId: "venta-1",
          number: "13",
          issueDate: "2026-12-21",
          amount: 30,
          appliedAmount: 0,
          isReturn: false,
        },
      ]
    );

    expect(rows[2]?.[4]).toBe(100);
    expect(rows[3]?.[8]).toBe(0);
    expect(rows[4]?.slice(4, 8)).toEqual([100, "ARS", 30, 70]);
  });
});
