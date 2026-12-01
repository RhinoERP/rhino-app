import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PreSaleCreationSnapshot } from "@/modules/sales/service/pre-sale-creation-snapshot.service";
import type { SalesOrderDetail } from "@/modules/sales/service/sales.service";
import { PreSaleCreationComparison } from "./pre-sale-creation-comparison";

const original: PreSaleCreationSnapshot = {
  sale_date: "2026-11-01",
  expiration_date: "2026-11-11",
  credit_days: 10,
  items: [
    {
      id: "item-a",
      productId: "product-a",
      productVariantId: null,
      name: "Producto A",
      quantity: 1,
      unitQuantity: null,
      unitOfMeasure: "UN",
    },
  ],
};

const sale = {
  sale_date: "2026-11-01",
  expiration_date: "2026-12-01",
  credit_days: 30,
  items: [
    { id: "item-a", productId: "product-a", name: "Producto A", quantity: 15 },
  ],
} as SalesOrderDetail;

describe("admin pre-sale comparison", () => {
  it("shows original vs saved due days and per-product quantities", () => {
    const html = renderToStaticMarkup(
      <PreSaleCreationComparison current={sale} original={original} />
    );
    expect(html).toContain("Cambios desde la creación");
    expect(html).toContain("Original: 10 días");
    expect(html).toContain("Actual: 30 días");
    expect(html).toContain("Producto A");
    expect(html).toContain("1 → 15");
  });

  it("explains that confirmed sales show their saved values", () => {
    const html = renderToStaticMarkup(
      <PreSaleCreationComparison
        current={sale}
        isDraft={false}
        original={original}
      />
    );
    expect(html).toContain("valores guardados de la venta");
    expect(html).toContain("10 días");
    expect(html).toContain("30 días");
  });

  it("does not invent an original for legacy pre-sales", () => {
    const html = renderToStaticMarkup(
      <PreSaleCreationComparison current={sale} original={null} />
    );
    expect(html).toContain("Comparación no disponible");
    expect(html).toContain("no es posible recuperar con certeza");
    expect(html).not.toContain("1 → 15");
  });

  it("shows original and current quantities even when nothing changed", () => {
    const html = renderToStaticMarkup(
      <PreSaleCreationComparison
        current={{
          ...sale,
          expiration_date: "2026-11-11",
          credit_days: 10,
          items: [{ ...sale.items[0], quantity: 1 }],
        }}
        original={original}
      />
    );
    expect(html).toContain("Sin cambios desde la creación");
    expect(html).toContain("Producto A");
    expect(html).toContain("1 → 1");
  });
});
