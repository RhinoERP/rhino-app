import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { emptyKpis } from "@/modules/seller-progress/progress";
import type { SellerProgressSnapshot } from "@/modules/seller-progress/progress.service";
import { ProgressPage } from "./progress-page";

vi.mock("@/modules/seller-progress/progress.actions", () => ({
  saveProgressGoalAction: vi.fn(),
  saveProgressLayoutAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const snapshot: SellerProgressSnapshot = {
  month: "2026-11-01",
  currentMonth: "2026-11-01",
  isAdmin: true,
  goalsAvailable: true,
  hiddenKpis: [],
  brands: ["Sol"],
  brandOptions: ["Sol"],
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
      brands: { Sol: 100 },
      brandTargets: { Sol: 150 },
    },
  ],
};

describe("KPI de progreso", () => {
  it("muestra al administrador el selector sin abrir todas las fichas de objetivos", () => {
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
    expect(html).toContain("Clientes nuevos");
    expect(html).toContain("Venta x marca · Sol");
    expect(html).toContain("Elegí a quién cargar objetivos");
    expect(html).toContain("Seleccionar persona");
    expect(html).not.toContain('type="number"');
    expect(html).not.toContain("Guardar objetivos");
    expect(html).toContain("Editar progreso");
  });

  it("oculta la edición de objetivos al vendedor", () => {
    const html = renderToStaticMarkup(
      <ProgressPage orgSlug="acme" snapshot={{ ...snapshot, isAdmin: false }} />
    );
    expect(html).toContain("Mi progreso");
    expect(html).not.toContain('type="number"');
    expect(html).not.toContain("Guardar objetivos");
    expect(html).not.toContain("Editar progreso");
    expect(html).not.toContain("Seleccionar persona");
    expect(html).toContain("Ana");
  });

  it("no ofrece seleccionar vendedores cuando no hay miembros activos", () => {
    const html = renderToStaticMarkup(
      <ProgressPage orgSlug="acme" snapshot={{ ...snapshot, rows: [] }} />
    );
    expect(html).toContain("No hay vendedores activos.");
    expect(html).not.toContain("Seleccionar persona");
  });

  it("no presenta al vendedor los indicadores ocultos ni las marcas ocultas", () => {
    const html = renderToStaticMarkup(
      <ProgressPage
        orgSlug="acme"
        snapshot={{
          ...snapshot,
          isAdmin: false,
          hiddenKpis: ["billing", "newCustomers", "brandSales"],
        }}
      />
    );
    expect(html).not.toContain("Facturación neta sin IVA ($)");
    expect(html).not.toContain("Clientes nuevos");
    expect(html).not.toContain("Venta x marca · Sol");
    expect(html).not.toContain("meta de facturación");
  });
});
