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
const DISABLED_BRAND_TOGGLE =
  /disabled=""[^>]*aria-label="Ocultar Venta x marca"/;

const preview: SellerProgressRow = {
  sellerId: "seller-1",
  sellerName: "Ana",
  actual: { ...emptyKpis(), billing: 100, buyingCustomers: 2 },
  targets: emptyKpis(),
  brands: { Sol: 50 },
  brandUnits: { Sol: 2 },
  brandMeasures: { Sol: { units: 2, kilos: 0, billing: 50 } },
  brandGoals: {},
  supplierMeasures: {},
  supplierGoals: {},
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
      onAddSupplier={vi.fn()}
      onBrandMeasure={vi.fn()}
      onCancel={vi.fn()}
      onRemoveBrand={vi.fn()}
      onRemoveSupplier={vi.fn()}
      onSave={vi.fn()}
      onSupplierMeasure={vi.fn()}
      onToggle={vi.fn()}
      onToggleSuppliers={vi.fn()}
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
    expect(html).toContain('aria-label="Ocultar Venta x marca"');
    expect(html).toContain('aria-label="Quitar marca Sol"');
    expect(html).toContain('aria-label="Agregar marca Río"');
    expect(html).not.toContain('aria-label="Agregar marca Sol"');
    expect(html).toContain('aria-label="Marcas disponibles"');
    expect(html).not.toContain("Guardar objetivos");
  });

  it("explica la ausencia de marcas y evita guardar un diseño sin cambios o con marcas obsoletas", () => {
    const unchanged = renderEditor({ brands: [], brandOptions: [] });
    expect(unchanged).toContain("Marcas a mostrar (0)");
    expect(unchanged).toContain("Todavía no hay marcas seleccionadas.");
    expect(unchanged).toContain("Elegí marcas para activar");
    expect(unchanged).toMatch(DISABLED_BRAND_TOGGLE);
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
    expect(html).toContain('aria-label="Agregar marca Marca 6"');
    expect(html).not.toContain('aria-label="Agregar marca Marca 7"');
    expect(html).toContain("<th");
    expect(html).toContain("Acción");
    expect(html).toContain("Siguiente");
    expect(html).toContain("top-1/2");
    expect(html).toContain("-translate-y-1/2");
  });

  it("ubica proveedores debajo de marcas y permite una medida distinta por entidad", () => {
    const html = renderToStaticMarkup(
      <ProgressLayoutEditor
        brandMeasures={{ Sol: "billing" }}
        brandOptions={["Sol", "Río"]}
        brands={["Sol"]}
        changed
        hidden={[]}
        onAddBrand={vi.fn()}
        onAddSupplier={vi.fn()}
        onBrandMeasure={vi.fn()}
        onCancel={vi.fn()}
        onRemoveBrand={vi.fn()}
        onRemoveSupplier={vi.fn()}
        onSave={vi.fn()}
        onSupplierMeasure={vi.fn()}
        onToggle={vi.fn()}
        onToggleSuppliers={vi.fn()}
        saving={false}
        supplierMeasures={{ "supplier-1": "kilos" }}
        supplierOptions={[
          { id: "supplier-1", name: "Distribuidora Norte" },
          { id: "supplier-2", name: "Distribuidora Sur" },
        ]}
        suppliers={["supplier-1"]}
      />
    );
    expect(html.indexOf("Venta x marca")).toBeLessThan(
      html.indexOf("Venta x proveedor")
    );
    expect(html).toContain("Proveedores a mostrar (1)");
    expect(html).toContain("Medida de marca Sol");
    expect(html).toContain("Medida de proveedor Distribuidora Norte");
    expect(html).toContain('value="billing" selected=""');
    expect(html).toContain('value="kilos" selected=""');
    expect(html).toContain('aria-label="Agregar proveedor Distribuidora Sur"');
    expect(html).toContain('aria-label="Proveedores disponibles"');
    expect(html).not.toContain('data-progress-preview="Venta x marca"');
    expect(html).not.toContain('data-progress-preview="Venta x proveedor"');
    expect(html).toContain('aria-label="Ocultar Venta x marca"');
    expect(html).toContain('aria-label="Ocultar Venta x proveedor"');
    expect(html).toContain("Visible para vendedores");
    expect(html).toContain("md:grid-cols-2");
    expect(html).toContain('aria-label="Marcas disponibles"');
    expect(html).toContain('aria-label="Proveedores disponibles"');
    expect(html).toContain("Acción");
    expect(html).toContain("Medir ventas por");
  });

  it("conserva Mostrar dentro del selector cuando las tarjetas están ocultas", () => {
    const html = renderToStaticMarkup(
      <ProgressLayoutEditor
        brandOptions={["Sol"]}
        brands={["Sol"]}
        changed
        hidden={["brandSales"]}
        onAddBrand={vi.fn()}
        onAddSupplier={vi.fn()}
        onBrandMeasure={vi.fn()}
        onCancel={vi.fn()}
        onRemoveBrand={vi.fn()}
        onRemoveSupplier={vi.fn()}
        onSave={vi.fn()}
        onSupplierMeasure={vi.fn()}
        onToggle={vi.fn()}
        onToggleSuppliers={vi.fn()}
        saving={false}
        supplierOptions={[{ id: "supplier-1", name: "Distribuidora Norte" }]}
        suppliers={["supplier-1"]}
        suppliersHidden
      />
    );
    expect(html).toContain('aria-label="Mostrar Venta x marca"');
    expect(html).toContain('aria-label="Mostrar Venta x proveedor"');
    expect(html).toContain("Oculto para vendedores");
  });
});
