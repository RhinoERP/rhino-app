import { describe, expect, it, vi } from "vitest";
import type { ReceivableAccount } from "@/modules/collections/types";
import { createReceivableColumns } from "./collection-columns";

vi.mock("./collection-actions-menu", () => ({
  CollectionActionsMenu: () => null,
}));

const documentColumn = createReceivableColumns("org").find(
  (column) => column.id === "invoice"
);

function documentFor(
  sale: ReceivableAccount["sale"],
  collectionLabel?: string
): unknown {
  if (!(documentColumn && "accessorFn" in documentColumn)) {
    throw new Error("Falta la columna Documento");
  }
  return documentColumn.accessorFn(
    {
      sale,
      collection_label: collectionLabel,
      sales_order_id: "venta-123",
    } as ReceivableAccount,
    0
  );
}

describe("Documento en Por cobrar", () => {
  it("prioriza el número de factura", () => {
    expect(
      documentFor(
        { invoice_number: "F-123", remittance_number: "R-456" },
        "Anticipo de venta #7"
      )
    ).toBe("N° de factura F-123");
  });

  it("muestra el remito si no hay factura", () => {
    expect(
      documentFor({ invoice_number: null, remittance_number: "R-456" })
    ).toBe("N° de remito R-456");
  });

  it("no reemplaza documentos ausentes por el número de venta", () => {
    expect(documentFor({ sale_number: 7 })).toBe("—");
    expect(documentFor(null)).toBe("—");
  });
});
