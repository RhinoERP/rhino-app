import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BuyerAnalysis } from "@/modules/reports/dashboard";
import { BuyersPanel } from "./buyers-panel";
import { EvolutionChart, MonthlyBreakdownChart } from "./dashboard-parts";
import { DashboardWidget } from "./dashboard-widget";

describe("detalle del tablero", () => {
  it("muestra títulos legibles y conserva el detalle de clientes por mes", () => {
    const buyers: BuyerAnalysis = {
      months: ["2026-09", "2026-10", "2026-11", "2026-12"],
      counts: {
        dejo_de_comprar: 1,
        no_compro_mes: 0,
        en_baja: 0,
        nuevo: 0,
        en_alza: 0,
      },
      volumetric: 0,
      customers: [
        {
          id: "customer-1",
          name: "El Pumita",
          seller: "Ana",
          status: "dejo_de_comprar",
          monthly: [3, 0, 0, 0],
          delta: 0,
          volumetric: false,
          lastBuys: [],
        },
      ],
      topUp: [],
      topDown: [],
    };
    const html = renderToStaticMarkup(
      <BuyersPanel buyers={buyers} onOpenCustomer={vi.fn()} />
    );
    expect(html).toContain("Dejó de comprar");
    expect(html).toContain("Volumétricos");
    expect(html).toContain("bg-destructive text-destructive-foreground");
    expect(html).toContain("bg-primary");
    expect(html).toContain("Detalle de clientes por mes");
    expect(html).toContain("El Pumita");
    expect(html).toContain("sep 26");
  });

  it("oculta bloques fuera del modo edición y permite recuperarlos atenuados", () => {
    const normal = renderToStaticMarkup(
      <DashboardWidget
        editing={false}
        hidden
        id="buyer_volumetricos"
        label="Volumétricos"
      >
        <p>Contenido de prueba</p>
      </DashboardWidget>
    );
    const editing = renderToStaticMarkup(
      <DashboardWidget
        editing
        hidden
        id="buyer_volumetricos"
        label="Volumétricos"
      >
        <p>Contenido de prueba</p>
      </DashboardWidget>
    );
    expect(normal).toBe("");
    expect(editing).toContain("Contenido de prueba");
    expect(editing).toContain("opacity-30");
    expect(editing).toContain("Mostrar Volumétricos");
  });

  it("ocultar volumétricos no quita sus clientes del detalle", () => {
    const buyers: BuyerAnalysis = {
      months: ["2026-12"],
      counts: {
        dejo_de_comprar: 0,
        no_compro_mes: 0,
        en_baja: 0,
        nuevo: 0,
        en_alza: 0,
      },
      volumetric: 1,
      customers: [
        {
          id: "vol-1",
          name: "Cliente volumen",
          seller: "Ana",
          status: "en_alza",
          monthly: [10],
          delta: 0,
          volumetric: true,
          lastBuys: [],
        },
      ],
      topUp: [],
      topDown: [],
    };
    const html = renderToStaticMarkup(
      <BuyersPanel
        buyers={buyers}
        hiddenWidgets={["buyer_volumetricos"]}
        onOpenCustomer={vi.fn()}
      />
    );
    expect(html).not.toContain('data-dashboard-widget="buyer_volumetricos"');
    expect(html).toContain("Cliente volumen");
  });

  it("presenta cada mes aunque el actual tenga cero ventas", () => {
    const html = renderToStaticMarkup(
      <MonthlyBreakdownChart
        measure="units"
        months={[
          {
            month: "2026-11",
            label: "nov 26",
            units: 2,
            revenue: 100,
            outlets: 1,
          },
          {
            month: "2026-12",
            label: "dic 26",
            units: 0,
            revenue: 0,
            outlets: 0,
          },
        ]}
        rows={[
          {
            key: "p1",
            name: "Botella",
            months: [
              { units: 2, revenue: 100, outlets: 1 },
              { units: 0, revenue: 0, outlets: 0 },
            ],
          },
        ]}
      />
    );
    expect(html).toContain("nov 26");
    expect(html).toContain("dic 26");
    expect(html).toContain("Botella");
    expect(html).toContain("PDV");
    expect(html).toContain("netos");
  });

  it("estira el gráfico de evolución al alto del panel", () => {
    const html = renderToStaticMarkup(
      <EvolutionChart
        fillHeight
        measure="units"
        points={[
          {
            month: "2026-11",
            label: "nov 26",
            units: 10,
            revenue: 100,
            outlets: 2,
          },
        ]}
      />
    );
    expect(html).toContain("h-full min-h-72 flex-1");
    expect(html).toContain("nov 26");
    expect(html).toContain("noviembre de 2026: Unidades vendidas: 10");
  });

  it("identifica el mes y la métrica al pasar o enfocarse en cada barra", () => {
    const points = [
      {
        month: "2026-12",
        label: "dic 26",
        units: 0,
        revenue: 1250.5,
        outlets: 2,
      },
    ];
    const outlets = renderToStaticMarkup(
      <EvolutionChart measure="outlets" points={points} />
    );
    const revenue = renderToStaticMarkup(
      <EvolutionChart measure="revenue" points={points} />
    );
    expect(outlets).toContain(
      "diciembre de 2026: Puntos de venta con compra: 2. Mes en curso."
    );
    expect(revenue).toContain("diciembre de 2026: Facturación neta:");
    expect(revenue).toContain("1.250,50");
    expect(outlets).toContain('type="button"');
  });

  it("deja explorar más productos sin saturar el panel", () => {
    const rows = Array.from({ length: 11 }, (_, index) => ({
      key: `p${index}`,
      name: `Producto ${index}`,
      months: [{ units: index, revenue: index * 100, outlets: 1 }],
    }));
    const html = renderToStaticMarkup(
      <MonthlyBreakdownChart
        measure="revenue"
        months={[
          {
            month: "2026-12",
            label: "dic 26",
            units: 10,
            revenue: 1000,
            outlets: 1,
          },
        ]}
        rows={rows}
      />
    );
    expect(html).toContain("Buscar en el desglose");
    expect(html).toContain("Ver los 1 restantes");
  });
});
