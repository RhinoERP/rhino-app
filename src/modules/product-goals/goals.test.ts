import { describe, expect, it } from "vitest";
import {
  goalMessage,
  matchingGoals,
  type OrganizationProductGoal,
  visibleGoalsForSelection,
} from "./goals";

const goals: OrganizationProductGoal[] = [
  {
    id: "one",
    productId: "product-1",
    productName: "Harina",
    supplierId: "supplier-1",
    categoryId: "category-1",
    quantity: 120,
    unit: "KG",
    startsOn: "2026-12-01",
    endsOn: "2026-12-31",
    alertOnSale: true,
    alertOnPurchase: false,
  },
  {
    id: "two",
    productId: "product-2",
    productName: "Aceite",
    supplierId: "supplier-1",
    categoryId: "category-2",
    quantity: 24,
    unit: "UN",
    startsOn: "2026-12-01",
    endsOn: "2026-12-31",
    alertOnSale: true,
    alertOnPurchase: true,
  },
];

describe("alertas de metas generales por organización", () => {
  it("filtra por producto, proveedor o categoría sin mezclar destinos", () => {
    expect(
      matchingGoals(goals, "sale", { productId: "product-1" }, "2026-12-15")
    ).toEqual([goals[0]]);
    expect(
      matchingGoals(goals, "sale", { supplierId: "supplier-1" }, "2026-12-15")
    ).toEqual(goals);
    expect(
      matchingGoals(
        goals,
        "purchase",
        { supplierId: "supplier-1" },
        "2026-12-15"
      )
    ).toEqual([goals[1]]);
    expect(
      matchingGoals(goals, "sale", { categoryId: "category-2" }, "2026-12-15")
    ).toEqual([goals[1]]);
    expect(matchingGoals(goals, "sale", {}, "2026-12-15")).toEqual([]);
    expect(
      matchingGoals(goals, "sale", { productId: "no-existe" }, "2026-12-15")
    ).toEqual([]);
  });

  it("incluye ambos extremos del rango pero no metas futuras o vencidas", () => {
    const selection = { productId: "product-1" };
    expect(matchingGoals(goals, "sale", selection, "2026-11-30")).toEqual([]);
    expect(matchingGoals(goals, "sale", selection, "2026-12-01")).toHaveLength(
      1
    );
    expect(matchingGoals(goals, "sale", selection, "2026-12-31")).toHaveLength(
      1
    );
    expect(matchingGoals(goals, "sale", selection, "2027-01-01")).toEqual([]);
  });

  it("usa vender en venta y comprar en compra con meta y fecha final", () => {
    expect(goalMessage(goals[0], "sale")).toBe(
      "Los artículos seleccionados contienen metas asignadas. Recuerda vender 120 KG antes de 31/12/2026 para completarla."
    );
    expect(goalMessage(goals[1], "purchase")).toBe(
      "Los artículos seleccionados contienen metas asignadas. Recuerda comprar 24 UN antes de 31/12/2026 para completarla."
    );
  });

  it("menciona al proveedor y al producto al seleccionar proveedor", () => {
    expect(goalMessage(goals[0], "sale", "supplier")).toBe(
      "El proveedor tiene un producto con una meta asignada. El producto es (Harina) de la meta. Recuerda vender 120 KG antes de 31/12/2026 para completarla."
    );
    expect(goalMessage(goals[1], "purchase", "supplier")).toContain(
      "El producto es (Aceite) de la meta. Recuerda comprar 24 UN"
    );
  });

  it("menciona la categoría y el producto al seleccionar categoría", () => {
    expect(goalMessage(goals[0], "sale", "category")).toBe(
      "Un producto de la misma categoría contiene esta meta asignada. El producto es (Harina) de la meta. Recuerda vender 120 KG antes de 31/12/2026 para completarla."
    );
    expect(goalMessage(goals[1], "purchase", "category")).toContain(
      "El producto es (Aceite) de la meta. Recuerda comprar 24 UN"
    );
  });

  it("reemplaza las metas anteriores con las de la selección actual", () => {
    expect(visibleGoalsForSelection(goals, "supplier")).toEqual([
      { goal: goals[0], source: "supplier" },
      { goal: goals[1], source: "supplier" },
    ]);
    expect(visibleGoalsForSelection([goals[0]], "category")).toEqual([
      { goal: goals[0], source: "category" },
    ]);
    expect(visibleGoalsForSelection([], "supplier")).toEqual([]);
    expect(
      visibleGoalsForSelection([goals[0], goals[0]], "product")
    ).toHaveLength(1);
  });
});
