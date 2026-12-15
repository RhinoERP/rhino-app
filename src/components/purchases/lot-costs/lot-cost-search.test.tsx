// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LotCostSearch } from "./lot-cost-search";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  params: new URLSearchParams("page=3"),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/org/acme/precios/consolidado-costos",
  useRouter: () => ({ replace: mocks.replace }),
  useSearchParams: () => mocks.params,
}));

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  mocks.replace.mockReset();
  mocks.params = new URLSearchParams("page=3");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("busca automáticamente por producto, SKU o proveedor y vuelve a página 1", async () => {
  await act(() => root.render(<LotCostSearch initialSearch="" />));
  const input = container.querySelector<HTMLInputElement>("input");
  if (!input) {
    throw new Error("Falta el buscador");
  }
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value"
  )?.set;
  if (!setter) {
    throw new Error("Falta el setter del input");
  }

  await act(async () => {
    setter.call(input, "Bodega Norte");
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
  });

  expect(mocks.replace).toHaveBeenCalledWith(
    "/org/acme/precios/consolidado-costos?search=Bodega+Norte",
    { scroll: false }
  );
});

it("limpiar el campo quita la búsqueda y la página de la URL", async () => {
  mocks.params = new URLSearchParams("page=3&search=Bodega");
  await act(() => root.render(<LotCostSearch initialSearch="Bodega" />));
  const input = container.querySelector<HTMLInputElement>("input");
  if (!input) {
    throw new Error("Falta el buscador");
  }
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value"
  )?.set;
  if (!setter) {
    throw new Error("Falta el setter del input");
  }

  await act(async () => {
    setter.call(input, " ");
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
  });

  expect(mocks.replace).toHaveBeenCalledWith(
    "/org/acme/precios/consolidado-costos",
    { scroll: false }
  );
});
