// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import {
  getKardexAction,
  recordKardexManualAdjustmentCostAction,
  searchKardexProductsAction,
} from "@/modules/inventory/kardex/kardex.actions";
import { KardexView } from "./kardex-view";

vi.mock("@/modules/inventory/kardex/kardex.actions", () => ({
  getKardexAction: vi.fn(),
  recordKardexManualAdjustmentCostAction: vi.fn(),
  searchKardexProductsAction: vi.fn(),
}));
vi.mock("./kardex-invoice-dialog", () => ({ KardexInvoiceDialog: () => null }));

type Result = Awaited<ReturnType<typeof getKardexAction>>;
type Report = Extract<Result, { success: true }>["report"];
const coffee = { id: "coffee", name: "Café", sku: "CAF-001" };
const cheese = { id: "cheese", name: "Queso", sku: "QUE-001" };

function result(
  product: typeof coffee,
  unit: "CAJA" | "KG"
): Extract<Result, { success: true }> {
  const balance = { quantity: 10, value: 100 };
  return {
    success: true,
    report: {
      product: {
        ...product,
        unit,
        unitsPerBox: unit === "CAJA" ? 6 : null,
        category: null,
        supplier: null,
      },
      method: "LOTE",
      canReconcile: false,
      warehouses: [
        { id: "central", name: "Central" },
        { id: "norte", name: "Norte" },
      ],
      lots: [],
      rows: [],
      rowCount: 0,
      opening: balance,
      ending: balance,
      totals: {
        quantityIn: 0,
        quantityOut: 0,
        valueIn: 0,
        valueOut: 0,
        pendingIn: 0,
        pendingOut: 0,
      },
      averageUnitCost: 10,
      historyDiscrepancy: false,
      incomplete: false,
    },
  };
}

async function click(selector: string) {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) {
    throw new Error(`No se encontró ${selector}`);
  }
  await act(() => element.click());
}

async function pick(product: typeof coffee) {
  await click("#kardex-product-picker");
  await act(() => vi.advanceTimersByTimeAsync(300));
  await click(`[cmdk-item][data-value="${product.id}"]`);
  await act(() => vi.advanceTimersByTimeAsync(25));
}

function exportParams(format: "xlsx" | "pdf") {
  const link = document.querySelector<HTMLAnchorElement>(
    `a[href*="format=${format}"]`
  );
  return link ? new URL(link.href).searchParams : null;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function withKardex(
  render: (container: HTMLDivElement) => Promise<void>
) {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    }
  );
  const existingScroll = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = vi.fn();
  vi.useFakeTimers();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(() => root.render(<KardexView orgSlug="acme" />));
    await render(container);
  } finally {
    await act(() => root.unmount());
    container.remove();
    Element.prototype.scrollIntoView = existingScroll;
  }
}

it("retiene los filtros al alternar y exporta solo el producto activo, aunque llegue una respuesta anterior", async () => {
  const load = vi.mocked(getKardexAction);
  load.mockClear();
  let finishCheese!: (value: Result) => void;
  const delayed = new Promise<Result>((resolve) => {
    finishCheese = resolve;
  });
  vi.mocked(searchKardexProductsAction).mockResolvedValue({
    success: true,
    products: [coffee, cheese],
  });
  load.mockImplementation((_org, input) => {
    if (
      input &&
      typeof input === "object" &&
      "productId" in input &&
      input.productId === cheese.id
    ) {
      return delayed;
    }
    return Promise.resolve(result(coffee, "CAJA"));
  });

  await withKardex(async (container) => {
    expect(load).not.toHaveBeenCalled();
    await pick(coffee);
    const warehouse =
      container.querySelector<HTMLSelectElement>("#kardex-warehouse");
    if (!warehouse) {
      throw new Error("No se encontró el filtro de depósito");
    }
    await act(() => {
      warehouse.value = "norte";
      warehouse.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const from = exportParams("xlsx")?.get("from");
    const to = exportParams("xlsx")?.get("to");
    expect(from).toBeTruthy();
    expect(to).toBeTruthy();

    await pick(cheese);
    expect(load).toHaveBeenLastCalledWith("acme", {
      productId: cheese.id,
      warehouseId: "norte",
      from,
      to,
      page: 1,
    });
    expect(container.textContent).toContain("Consultando Kardex…");
    expect(container.textContent).not.toContain("10 CAJA");
    expect(exportParams("xlsx")).toBeNull();

    await click('button[title="Café · CAF-001"]');
    await act(() => finishCheese(result(cheese, "KG")));
    expect(container.textContent).toContain("10 CAJA");
    expect(container.textContent).not.toContain("10 KG");
    expect(Object.fromEntries(exportParams("pdf") ?? [])).toEqual({
      productId: coffee.id,
      from,
      to,
      warehouseId: "norte",
      format: "pdf",
    });

    await click('button[aria-label="Quitar Café · CAF-001"]');
    expect(
      container
        .querySelector('button[title="Queso · QUE-001"]')
        ?.getAttribute("aria-pressed")
    ).toBe("true");
    expect(container.textContent).toContain("10 KG");
    expect(exportParams("xlsx")?.get("productId")).toBe(cheese.id);

    await click('button[aria-label="Quitar Queso · QUE-001"]');
    expect(
      container.querySelector('[aria-label="Productos seleccionados"]')
    ).toBeNull();
    expect(exportParams("xlsx")).toBeNull();
  });
});

const unpricedAdjustment: Report["rows"][number] = {
  id: "adjustment",
  date: "2026-12-10T13:00:00Z",
  productVariantId: null,
  lotId: "lot-001",
  warehouseId: "central",
  kind: "AJUSTE",
  document: null,
  quantityIn: 30,
  quantityOut: 0,
  unitQuantityIn: 0,
  unitQuantityOut: 0,
  unitCost: 0,
  valueIn: 0,
  valueOut: 0,
  balanceQuantity: 30,
  balanceValue: 0,
  balanceUnitQuantity: 0,
  warehouseBalanceQuantity: 30,
  warehouseBalanceValue: 0,
  warehouseBalanceUnitQuantity: 0,
  costSource: "SIN_COSTO",
  estimated: true,
  visibleBalanceValue: null,
  manualAdjustment: { current: null },
};

function fillInput(label: string, value: string) {
  const field = [...document.querySelectorAll("label")].find(
    (item) => item.textContent?.trim() === label
  );
  const input = field?.control;
  if (!(input instanceof HTMLInputElement)) {
    throw new Error(`No se encontró el campo ${label}`);
  }
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value"
  )?.set;
  setValue?.call(input, value);
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

it("muestra solo la acción en Fuente y permite informar el costo por caja", async () => {
  const response = result(coffee, "CAJA");
  response.report.rows = [unpricedAdjustment];
  response.report.rowCount = 1;
  vi.mocked(getKardexAction).mockResolvedValue(response);
  vi.mocked(searchKardexProductsAction).mockResolvedValue({
    success: true,
    products: [coffee],
  });
  const save = vi.mocked(recordKardexManualAdjustmentCostAction);
  save.mockResolvedValue({ success: true });

  await withKardex(async (container) => {
    await pick(coffee);
    const source = container.querySelector("tbody tr td:last-child");
    expect(source?.textContent?.trim()).toBe("Informar costo");
    await click("tbody tr td:last-child button");
    expect(
      document.querySelector<HTMLSelectElement>('[role="dialog"] select')?.value
    ).toBe("box");
    await act(() => {
      fillInput("Costo en ARS por caja", "12000,25");
      fillInput("Motivo o referencia del costo", "Inventario");
    });
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      "2.000,0417"
    );
    await click('[role="dialog"] button[type="submit"]');
    expect(save).toHaveBeenCalledExactlyOnceWith("acme", {
      basis: "box",
      unitCost: 12_000.25,
      reason: "Inventario",
      movementId: "adjustment",
      expectedRevision: null,
    });
  });
});
