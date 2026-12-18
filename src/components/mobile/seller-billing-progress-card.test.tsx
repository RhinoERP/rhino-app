import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SellerBillingProgressCard } from "./seller-billing-progress-card";

const progress = {
  month: "2026-12-01",
  actual: 350,
  target: 1000,
  goalsAvailable: true,
};

describe("tarjeta de facturación móvil", () => {
  it("muestra la barra accesible con el porcentaje y la meta del mes", () => {
    const html = renderToStaticMarkup(
      <SellerBillingProgressCard progress={progress} />
    );
    expect(html).toContain("Cómo venís");
    expect(html).toContain("Facturación neta sin IVA");
    expect(html).toContain('aria-label="35% de la meta de facturación"');
    expect(html).toContain('style="width:35%"');
    expect(html).toContain("bg-amber-400");
    expect(html).toContain("Ver mi progreso comercial");
  });

  it("no muestra un porcentaje ficticio cuando no hay meta", () => {
    const html = renderToStaticMarkup(
      <SellerBillingProgressCard progress={{ ...progress, target: 0 }} />
    );
    expect(html).toContain("Todavía no tenés una meta");
    expect(html).not.toContain('role="progressbar"');
  });

  it("muestra el KPI general elegido sin formatearlo como dinero", () => {
    const html = renderToStaticMarkup(
      <SellerBillingProgressCard
        progress={{
          ...progress,
          measure: "sellingSites",
          label: "Puntos de venta con venta",
          actual: 4,
          target: 8,
        }}
      />
    );
    expect(html).toContain("Puntos de venta con venta");
    expect(html).toContain('aria-label="50% de la meta');
    expect(html).not.toContain("ARS");
  });
});
