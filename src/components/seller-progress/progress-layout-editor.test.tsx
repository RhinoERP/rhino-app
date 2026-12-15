import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { emptyKpis } from "@/modules/seller-progress/progress";
import type { SellerProgressRow } from "@/modules/seller-progress/progress.service";
import {
  hasProgressLayoutChanges,
  ProgressLayoutEditor,
  paginateBrandOptions,
} from "./progress-layout-editor";

const DISABLED_SAVE = /disabled=""[^>]*>Guardar diseño/;

const preview: SellerProgressRow = {
  sellerId: "seller-1",
  sellerName: "Ana",
  actual: { ...emptyKpis(), billing: 100, buyingCustomers: 2 },
  targets: emptyKpis(),
  brands: { Sol: 50 },
  brandUnits: { Sol: 2 },
  brandTargets: { Sol: 100 },
};

function renderEditor({
  hidden = [],
  brands = ["Sol"],
  brandOptions = ["Sol", "Río"],
  changed = false,
}: {
  hidden?: Array<"billing" | "brandSales">;
  brands?: string[];
  brandOptions?: string[];
  changed?: boolean;
} = {}) {
  return renderToStaticMarkup(
    <ProgressLayoutEditor
      brandOptions={brandOptions}
      brands={brands}
      changed={changed}
      hidden={hidden}
      onAddBrand={vi.fn()}
      onCancel={vi.fn()}
      onRemoveBrand={vi.fn()}
      onSave={vi.fn()}
      onToggle={vi.fn()}
      preview={preview}
      saving={false}
    />
  );
}

describe("edición de KPI de progreso", () => {
  it("distingue los cambios reales de visibilidad y marcas sin depender del orden", () => {
    expect(
      hasProgressLayoutChanges(
        ["billing", "brandSales"],
        ["Sol", "Río"],
        ["brandSales", "billing"],
        ["Río", "Sol"]
      )
    ).toBe(false);
    expect(hasProgressLayoutChanges(["billing"], ["Sol"], [], ["Sol"])).toBe(
      true
    );
    expect(hasProgressLayoutChanges([], ["Sol"], [], ["Río"])).toBe(true);
  });

  it("muestra una vista previa identificada, estados visibles y acciones sin guardar cambios automáticamente", () => {
    const html = renderEditor({
      hidden: ["billing"],
      changed: true,
    });
    expect(html).toContain("Valores de ejemplo: Ana");
    expect(html).toContain("Oculto para vendedores");
    expect(html).toContain("Visible para vendedores");
    expect(html).toContain('aria-label="Mostrar Facturación neta sin IVA ($)"');
    expect(html).toContain('aria-label="Ocultar Ventas x cliente"');
    expect(html).toContain("Cambios sin guardar");
    expect(html).toContain("Guardar diseño");
    expect(html).toContain('aria-label="Quitar marca Sol"');
    expect(html).toContain("+ Agregar Río");
    expect(html).not.toContain("+ Agregar Sol");
    expect(html).not.toContain("Guardar objetivos");
  });

  it("explica la ausencia de marcas y evita guardar un diseño sin cambios o con marcas obsoletas", () => {
    const unchanged = renderEditor({ brands: [], brandOptions: [] });
    expect(unchanged).toContain("Sin marcas");
    expect(unchanged).toContain("Elegí marcas para activar");
    expect(unchanged).toContain("No hay marcas cargadas en productos.");
    expect(unchanged).toContain("Sin cambios");
    expect(unchanged).toMatch(DISABLED_SAVE);

    const obsolete = renderEditor({
      brands: ["Antigua"],
      brandOptions: ["Sol"],
      changed: true,
    });
    expect(obsolete).toContain("Quitalas antes de guardar");
    expect(obsolete).toMatch(DISABLED_SAVE);
  });

  it("limita la lista de marcas a seis por página sin perder la búsqueda ni las seleccionadas", () => {
    const options = Array.from(
      { length: 14 },
      (_, index) => `Marca ${index + 1}`
    );
    expect(paginateBrandOptions(options, [], "", 0)).toMatchObject({
      brands: options.slice(0, 6),
      currentPage: 0,
      totalPages: 3,
      total: 14,
    });
    expect(paginateBrandOptions(options, [], "", 2)).toMatchObject({
      brands: options.slice(12),
      currentPage: 2,
    });
    expect(paginateBrandOptions(options, [], "", 99).currentPage).toBe(2);
    expect(
      paginateBrandOptions(options, ["Marca 1"], "marca 1", 2)
    ).toMatchObject({
      brands: ["Marca 10", "Marca 11", "Marca 12", "Marca 13", "Marca 14"],
      currentPage: 0,
      totalPages: 1,
      total: 5,
    });
  });

  it("muestra paginación cuando hay muchas marcas y centra la lupa en el buscador", () => {
    const options = Array.from(
      { length: 14 },
      (_, index) => `Marca ${index + 1}`
    );
    const html = renderEditor({ brands: [], brandOptions: options });
    expect(html).toContain("Página 1 de 3");
    expect(html).toContain("14 marcas disponibles");
    expect(html).toContain("+ Agregar Marca 6");
    expect(html).not.toContain("+ Agregar Marca 7");
    expect(html).toContain("Siguiente");
    expect(html).toContain("top-1/2");
    expect(html).toContain("-translate-y-1/2");
  });
});
