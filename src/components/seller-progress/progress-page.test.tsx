import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { formatAmountInput, parseAmountInput } from "@/lib/amounts";
import { emptyKpis } from "@/modules/seller-progress/progress";
import type { SellerProgressSnapshot } from "@/modules/seller-progress/progress.service";
import { ProgressPage, SellerCard, TeamBrandSummary } from "./progress-page";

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
      brandUnits: { Sol: 2 },
      brandTargets: { Sol: 150 },
    },
  ],
};

describe("KPI de progreso", () => {
  it("reutiliza el formato local para objetivos vacíos, miles y decimales", () => {
    expect(formatAmountInput("")).toBe("");
    expect(formatAmountInput("0")).toBe("0");
    expect(formatAmountInput("0001234567,89", { maxDecimals: 2 })).toBe(
      "1.234.567,89"
    );
    expect(parseAmountInput("1.234.567,89", { maxDecimals: 2 })).toBe(
      1_234_567.89
    );
    expect(formatAmountInput("1234567", { maxDecimals: 0 })).toBe("1.234.567");
  });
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
    expect(html).not.toContain("Visualización de venta por marcas");
    expect(html).toContain("Venta x marca · Sol:");
    expect(html).toContain("2 u.");
    expect(html).toContain('type="date"');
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
    expect(html).not.toContain('type="date"');
    expect(html).not.toContain("Visualización de venta por marcas");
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

  it.each([
    true,
    false,
  ])("la tarjeta de marca muestra sólo unidades (admin: %s)", (isAdmin) => {
    const html = renderToStaticMarkup(
      <SellerCard
        brands={["Sol"]}
        configuredBrands={["Sol"]}
        orgSlug="acme"
        row={snapshot.rows[0]}
        snapshot={{ ...snapshot, isAdmin }}
        visible={[]}
      />
    );
    expect(html).toContain("Venta x marca · Sol");
    expect(html).toContain("2 u.");
    for (const hidden of ["100", "150", "ARS", "$", "Meta"]) {
      expect(html).not.toContain(hidden);
    }
    expect(snapshot.rows[0].brandTargets).toEqual({ Sol: 150 });
  });

  it("el total del equipo sólo muestra unidades, sin depender de los importes ni metas almacenados", () => {
    const summary = renderToStaticMarkup(
      <TeamBrandSummary brand="Sol" rows={snapshot.rows} />
    );
    expect(summary).toContain("2 u.");
    for (const hidden of ["ARS", "150", "meta", "$"]) {
      expect(summary).not.toContain(hidden);
    }
    expect(snapshot.rows[0].brands).toEqual({ Sol: 100 });
    expect(snapshot.rows[0].brandTargets).toEqual({ Sol: 150 });
  });
});
