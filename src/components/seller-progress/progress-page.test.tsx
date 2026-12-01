import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { emptyKpis } from "@/modules/seller-progress/progress";
import type { SellerProgressSnapshot } from "@/modules/seller-progress/progress.service";
import { ProgressPage } from "./progress-page";

vi.mock("@/modules/seller-progress/progress.actions", () => ({
  saveProgressGoalAction: vi.fn(),
}));

const snapshot: SellerProgressSnapshot = {
  month: "2026-11-01",
  currentMonth: "2026-11-01",
  isAdmin: true,
  goalsAvailable: true,
  rows: [
    {
      sellerId: "seller-1",
      sellerName: "Ana",
      actual: {
        ...emptyKpis(),
        billing: 2500,
        units: 2,
        sellingSites: 3,
      },
      targets: emptyKpis(),
    },
  ],
};

describe("KPI de progreso", () => {
  it("muestra solo los tres KPI y objetivos editables para el administrador", () => {
    const html = renderToStaticMarkup(
      <ProgressPage orgSlug="acme" snapshot={snapshot} />
    );
    for (const label of [
      "Facturación neta sin IVA ($)",
      "Unidades vendidas",
      "Puntos de venta con venta",
    ]) {
      expect(html).toContain(label);
    }
    expect(html.match(/type="number"/g)).toHaveLength(3);
    for (const removed of [
      "Kilogramos",
      "Litros",
      "Bultos",
      "Metros",
      "Clientes nuevos",
      "Visitas realizadas",
      "Cantidad de ventas",
    ]) {
      expect(html).not.toContain(removed);
    }
  });

  it("oculta la edición de objetivos al vendedor", () => {
    const html = renderToStaticMarkup(
      <ProgressPage orgSlug="acme" snapshot={{ ...snapshot, isAdmin: false }} />
    );
    expect(html).toContain("Mi progreso");
    expect(html).not.toContain('type="number"');
    expect(html).not.toContain("Guardar objetivos");
  });
});
