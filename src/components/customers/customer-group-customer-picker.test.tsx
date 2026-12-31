// @vitest-environment jsdom
import { act, type ReactNode, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GroupPickerCustomer } from "@/modules/customers/utils/customer-group-customer-filters";
import { CustomerGroupCustomerPicker } from "./customer-group-customer-picker";

vi.mock("@/modules/organizations/hooks/use-org-sellers", () => ({
  useOrgSellers: () => ({
    data: [
      { id: "vendedor-1", name: "Ana" },
      { id: "vendedor-2", name: "Beto" },
    ],
  }),
}));

vi.mock("@/components/ui/select", () => ({
  Select: ({
    children,
    value,
    onValueChange,
  }: {
    children: ReactNode;
    value: string;
    onValueChange: (value: string) => void;
  }) => (
    <select
      onChange={(event) => onValueChange(event.target.value)}
      value={value}
    >
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => children,
  SelectItem: ({ children, value }: { children: ReactNode; value: string }) => (
    <option value={value}>{children}</option>
  ),
}));

const customers: GroupPickerCustomer[] = [
  {
    id: "1",
    name: "Cliente uno",
    fantasyName: null,
    clientNumber: "1",
    cuit: null,
    sellerId: "vendedor-1",
    city: "Rosario",
    province: "Santa Fe",
    isActive: true,
  },
  {
    id: "2",
    name: "Cliente dos",
    fantasyName: null,
    clientNumber: "2",
    cuit: null,
    sellerId: "vendedor-2",
    city: "Córdoba",
    province: "Córdoba",
    isActive: false,
  },
  {
    id: "3",
    name: "Cliente tres",
    fantasyName: null,
    clientNumber: "3",
    cuit: null,
    sellerId: "vendedor-2",
    city: "Córdoba",
    province: "Córdoba",
    isActive: true,
  },
  {
    id: "4",
    name: "Cliente sin vendedor",
    fantasyName: null,
    clientNumber: "4",
    cuit: null,
    sellerId: null,
    city: "Rosario",
    province: "Santa Fe",
    isActive: true,
  },
];

function Fixture() {
  const [selection, setSelection] = useState<string[]>([]);
  return (
    <CustomerGroupCustomerPicker
      canFilterBySeller={true}
      customers={customers}
      mode="create"
      onSelectionChange={setSelection}
      orgSlug="empresa"
      selection={selection}
    />
  );
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function choose(index: number, value: string) {
  const select = container.querySelectorAll("select")[index];
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

describe("selector de clientes del grupo", () => {
  it("conserva la selección al combinar y limpiar filtros", () => {
    act(() => root.render(<Fixture />));
    const checkbox = container.querySelector<HTMLInputElement>(
      'input[type="checkbox"]'
    );
    act(() => checkbox?.click());
    expect(container.textContent).toContain("1 seleccionado");

    choose(0, "vendedor-2");
    choose(1, "Córdoba");
    choose(2, "Córdoba");
    expect(container.querySelectorAll("select")).toHaveLength(3);
    expect(container.textContent).toContain("Cliente tres");
    expect(container.textContent).not.toContain("Cliente dos");
    expect(container.textContent).not.toContain("Cliente uno");
    expect(container.textContent).toContain("1 seleccionado");

    act(() => {
      [...container.querySelectorAll("button")]
        .find((button) => button.textContent === "Limpiar filtros")
        ?.click();
    });
    expect(container.textContent).toContain("Cliente uno");
    expect(container.textContent).not.toContain("Cliente dos");
    expect(
      container.querySelector<HTMLInputElement>('input[type="checkbox"]')
        ?.checked
    ).toBe(true);
  });

  it("actualiza localidades al cambiar provincia", () => {
    act(() => root.render(<Fixture />));
    choose(1, "Santa Fe");
    expect(container.querySelectorAll("select")[2].textContent).toContain(
      "Rosario"
    );
    expect(container.querySelectorAll("select")[2].textContent).not.toContain(
      "Córdoba"
    );
    choose(2, "Rosario");
    choose(1, "Córdoba");
    expect(container.querySelectorAll("select")[2].value).toBe("__all__");
  });

  it("agrega solo el cliente visible y bloquea la acción mientras guarda", () => {
    const onAdd = vi.fn();
    act(() =>
      root.render(
        <CustomerGroupCustomerPicker
          canFilterBySeller={true}
          customers={customers}
          mode="add"
          onAdd={onAdd}
          orgSlug="empresa"
          pending={false}
        />
      )
    );
    choose(0, "vendedor-2");
    expect(container.textContent).not.toContain("Cliente dos");
    const add = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Agregar"
    );
    expect(add?.textContent).toBe("Agregar");
    act(() => add?.click());
    expect(onAdd).toHaveBeenCalledWith("3");

    act(() =>
      root.render(
        <CustomerGroupCustomerPicker
          canFilterBySeller={true}
          customers={customers}
          mode="add"
          onAdd={onAdd}
          orgSlug="empresa"
          pending={true}
        />
      )
    );
    expect(
      [...container.querySelectorAll("button")].find(
        (button) => button.textContent === "Agregar"
      )?.disabled
    ).toBe(true);
  });

  it("oculta el selector de vendedores en la cartera del vendedor", () => {
    const eligible = customers.filter(
      (customer) => !customer.sellerId || customer.sellerId === "vendedor-1"
    );
    act(() =>
      root.render(
        <CustomerGroupCustomerPicker
          canFilterBySeller={false}
          customers={eligible}
          mode="add"
          onAdd={vi.fn()}
          orgSlug="empresa"
          pending={false}
        />
      )
    );
    expect(container.querySelectorAll("select")).toHaveLength(2);
    expect(container.textContent).toContain("Cliente uno");
    expect(container.textContent).toContain("Cliente sin vendedor");
    expect(container.textContent).not.toContain("Cliente tres");
    expect(container.textContent).not.toContain("Cliente dos");
  });
});
