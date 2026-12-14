import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BuyerAnalysis } from "@/modules/reports/dashboard";
import { BuyersPanel, CustomerTable, VolumetricTable } from "./buyers-panel";
import { EvolutionChart, MonthlyBreakdownChart } from "./dashboard-parts";
import { DashboardWidget } from "./dashboard-widget";

describe("detalle del tablero", () => {
  it("cambia el switch visual antes de mover la fila regular y lo mantiene bloqueado durante el guardado", () => {
    const row = {
      id: "c1",
      name: "Cliente regular",
      seller: "Ana",
      status: "nuevo" as const,
      monthly: [4],
      delta: 4,
      volumetric: false,
      lastBuys: [],
    };
    const props = {
      rows: [row],
      months: ["2026-12"],
      onOpen: vi.fn(),
      onVolumetric: vi.fn(),
    };
    const pending = renderToStaticMarkup(
      <CustomerTable
        {...props}
        volumetricChange={{ id: row.id, checked: true }}
        volumetricPending
      />
    );
    expect(pending).toContain("Cliente regular");
    expect(pending).toContain('aria-checked="true"');
    expect(pending).toContain("disabled:opacity-100");
    expect(pending).toContain("disabled");
    const failed = renderToStaticMarkup(<CustomerTable {...props} />);
    expect(failed).toContain("Cliente regular");
    expect(failed).toContain('aria-checked="false"');
  });

  it("muestra gris el switch volumétrico antes de retirarlo del listado al confirmar", () => {
    const row = {
      id: "v1",
      name: "Cliente volumétrico",
      seller: "Ana",
      status: "en_alza" as const,
      monthly: [8],
      delta: 0,
      volumetric: true,
      lastBuys: [],
    };
    const props = {
      rows: [row],
      onOpen: vi.fn(),
      onVolumetric: vi.fn(),
    };
    const pending = renderToStaticMarkup(
      <VolumetricTable
        {...props}
        volumetricChange={{ id: row.id, checked: false }}
        volumetricPending
      />
    );
    expect(pending).toContain("Cliente volumétrico");
    expect(pending).toContain('aria-checked="false"');
    expect(pending).toContain("disabled:opacity-100");
    expect(pending).toContain("disabled");
    expect(renderToStaticMarkup(<VolumetricTable {...props} />)).toContain(
      'aria-checked="true"'
    );
  });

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

  it("mantiene los volumétricos separados del detalle regular", () => {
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
    expect(html).toContain("Detalle de clientes por mes · 0");
  });

  it.each([
    { count: 0, pages: 1, visible: 0 },
    { count: 5, pages: 1, visible: 5 },
    { count: 6, pages: 2, visible: 5 },
    { count: 20, pages: 4, visible: 5 },
  ])("muestra $visible de $count clientes en la primera página", ({
    count,
    pages,
    visible,
  }) => {
    const buyers: BuyerAnalysis = {
      months: ["2026-12"],
      counts: {
        dejo_de_comprar: 0,
        no_compro_mes: 0,
        en_baja: 0,
        nuevo: count,
        en_alza: 0,
      },
      volumetric: 0,
      customers: Array.from({ length: count }, (_, i) => ({
        id: `c${i}`,
        name: `Cliente ${i}`,
        seller: "Ana",
        status: "nuevo" as const,
        monthly: [1],
        delta: 1,
        volumetric: false,
        lastBuys: [],
      })),
      topUp: [],
      topDown: [],
    };
    const html = renderToStaticMarkup(
      <BuyersPanel buyers={buyers} onOpenCustomer={vi.fn()} />
    );
    expect(html).toContain(`Detalle de clientes por mes · ${count}`);
    expect(html.match(/Cliente \d+<\/button>/g) ?? []).toHaveLength(visible);
    if (count > 5) {
      expect(html).toContain(`Página 1 de ${pages}`);
      expect(html).toContain('aria-label="Páginas de clientes"');
      expect(html).not.toContain("Cliente 5</button>");
    } else {
      expect(html).not.toContain('aria-label="Páginas de clientes"');
    }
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
