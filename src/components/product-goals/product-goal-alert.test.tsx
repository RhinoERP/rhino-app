import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ProductGoalAlert } from "./product-goal-alert";

vi.mock("@/modules/product-goals/goals.actions", () => ({
  getActiveProductGoalsAction: vi.fn(),
}));

describe("presentación de la alerta", () => {
  it("muestra los productos coincidentes, una X accesible y ningún temporizador", () => {
    const html = renderToStaticMarkup(
      <ProductGoalAlert
        destination="purchase"
        goals={[
          {
            source: "category",
            goal: {
              id: "one",
              productId: "product-1",
              productName: "Harina",
              supplierId: "supplier-1",
              categoryId: "category-1",
              quantity: 10,
              unit: "KG",
              startsOn: "2026-12-01",
              endsOn: "2026-12-31",
              alertOnSale: false,
              alertOnPurchase: true,
            },
          },
        ]}
        onClose={vi.fn()}
      />
    );
    expect(html).toContain("misma categoría contiene esta meta asignada");
    expect(html).toContain("El producto es (Harina) de la meta");
    expect(html).toContain("Recuerda comprar 10 KG antes de 31/12/2026");
    expect(html).toContain("Cerrar alerta de metas");
    expect(html).toContain('role="alert"');
  });
});
