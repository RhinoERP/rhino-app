import { describe, expect, it, vi } from "vitest";
import type { ReceivableAccount } from "@/modules/collections/types";
import { buildCollectionsExport } from "./collections-export-button";

vi.mock(
  "@/modules/collections/actions/get-collections-export.action",
  () => ({})
);

const item = {
  productId: "1",
  productName: "Queso",
  supplierName: "Proveedor",
  supplierId: "2",
  units: 1,
  kilograms: 5,
  subtotal: 100,
  subtotalCrudo: 100,
};

const account = {
  customer: { business_name: "Cliente" },
  sale: { sale_date: "2026-11-30", dispatched_at: "2026-12-01T13:00:00Z" },
  items: [item, item],
} as ReceivableAccount;

describe("Exportación de cobranzas", () => {
  it("conserva las columnas y agrega la fecha de venta por artículo", () => {
    const { headers, rows } = buildCollectionsExport(
      [{ id: "dispatched_at", label: "Despacho" }],
      [account],
      "receivable"
    );
    expect(headers).toEqual([
      "Despacho",
      "Proveedor",
      "Artículo",
      "Unidades",
      "Kg",
      "Subtotal",
      "Fecha de venta",
    ]);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row[0]).toBe("01/12/2026");
      expect(row.at(-1)).toBe("30/11/2026");
    }
  });

  it("no reemplaza la venta por la emisión de una factura manual", () => {
    const { rows } = buildCollectionsExport(
      [],
      [
        { ...account, items: [], manual_fiscal_invoice_id: "manual" },
        { ...account, items: [], sale: null },
      ],
      "receivable"
    );
    expect(rows.map((row) => row.at(-1))).toEqual(["—", "—"]);
  });

  it("mantiene la exportación de cuentas por pagar", () => {
    expect(buildCollectionsExport([], [], "payable").headers).not.toContain(
      "Fecha de venta"
    );
  });
});
