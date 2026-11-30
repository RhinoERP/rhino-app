// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { PurchaseDetailItems } from "./purchase-detail-items";

const SPACE = /\s/g;

vi.mock("@/components/ui/command", () => {
  const Container = ({ children }: { children: React.ReactNode }) => children;
  return {
    Command: Container,
    CommandList: Container,
    CommandGroup: Container,
    CommandItem: Container,
    CommandEmpty: Container,
    CommandInput: () => null,
  };
});
vi.mock("@/components/ui/popover", () => {
  const Container = ({ children }: { children: React.ReactNode }) => children;
  return {
    Popover: Container,
    PopoverTrigger: Container,
    PopoverContent: Container,
  };
});
vi.mock("../shared/purchase-item-tax-picker", () => ({
  PurchaseItemTaxPicker: () => null,
}));

it("conserva la misma base y costo operativo entre lectura y edición sin impuestos", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const props = {
    items: [
      {
        id: "line",
        product_id: "product",
        product_name: "Producto",
        quantity: 1,
        unit_quantity: 1,
        unit_cost: 100.01,
        subtotal: 100.01,
        unit_of_measure: "UN",
        list_unit_cost: 100.01,
        persistedTaxes: [],
      },
    ],
    products: [],
    supplierId: "supplier",
    currency: "ARS",
    discountsEnabled: true,
    hasItemTaxSnapshots: true,
    onItemsChange: vi.fn(),
    onError: vi.fn(),
    taxes: [],
    productTaxes: new Map(),
    fallbackTaxes: [],
    globalDiscountPercent: 10,
    receivedProgress: {},
    variantMetaMap: {},
  };
  try {
    await act(() =>
      root.render(<PurchaseDetailItems {...props} isEditingDetails={false} />)
    );
    expect(container.textContent?.replace(SPACE, "")).toContain(
      "sinimpuestos:$90,01"
    );
    await act(() =>
      root.render(<PurchaseDetailItems {...props} isEditingDetails />)
    );
    expect(container.textContent?.replace(SPACE, "")).toContain(
      "sinimpuestos:$90,01"
    );
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it.each([true, false])("conserva el adicional (%s)", async (enabled) => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const item = {
    id: "line",
    product_id: "product",
    product_name: "Producto",
    quantity: 1,
    unit_quantity: 1,
    unit_cost: 720,
    subtotal: 648,
    unit_of_measure: "UN",
    list_unit_cost: 1000,
    habitual_discount_method: "sequential" as const,
    discount_1_percentage: 10,
    discount_2_percentage: 20,
    discount_percent: 10,
  };
  const onItemsChange = vi.fn();
  try {
    await act(() =>
      root.render(
        <PurchaseDetailItems
          currency="ARS"
          discountsEnabled={enabled}
          fallbackTaxes={[]}
          globalDiscountPercent={0}
          hasItemTaxSnapshots={false}
          isEditingDetails
          items={[item]}
          onError={vi.fn()}
          onItemsChange={onItemsChange}
          products={[]}
          productTaxes={new Map()}
          receivedProgress={{}}
          supplierId="supplier"
          taxes={[]}
          variantMetaMap={{}}
        />
      )
    );
    expect(container.textContent?.replace(SPACE, "")).toContain(
      "Descuentoadicional10%"
    );
    expect(container.querySelector('input[value="720"]')).toBeNull();
    expect(container.querySelector('input[value="1000"]')).toBeNull();
    expect(container.querySelector('input[value="10"]')).toBeNull();
    const quantity =
      container.querySelector<HTMLInputElement>('input[value="1"]');
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set;
    if (!(quantity && setter)) {
      throw new Error("Falta el editor de cantidad");
    }
    await act(() => {
      setter.call(quantity, "2");
      quantity.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onItemsChange).toHaveBeenCalledTimes(1);
    expect(onItemsChange.mock.calls[0][0]).toEqual([
      expect.objectContaining({
        quantity: 2,
        subtotal: 1296,
        unit_cost: 720,
        list_unit_cost: 1000,
        discount_percent: 10,
        discount_1_percentage: 10,
        discount_2_percentage: 20,
        habitual_discount_method: "sequential",
      }),
    ]);
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
