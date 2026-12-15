// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type {
  InvoiceCost,
  LotCostSnapshot,
} from "@/modules/purchases/lot-costs/types";
import { exportLotCostScenarios } from "./export-lot-cost-scenarios";
import { LotCostSimulator } from "./lot-cost-simulator";
import { LotInvoiceCostDialog } from "./lot-invoice-cost-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock(
  "@/modules/purchases/lot-costs/actions/confirm-lot-invoice-cost.action",
  () => ({ confirmLotInvoiceCostAction: vi.fn() })
);
vi.mock("./export-lot-cost-scenarios", () => ({
  exportLotCostScenarios: vi.fn(),
}));

const cost: LotCostSnapshot & { invoice: InvoiceCost } = {
  id: "snapshot",
  goods_discount_percentage: 0,
  list_reference: null,
  post_invoice_discounts_include_taxes: false,
  prompt_payment_discount_percentage: 0,
  quantity: 1,
  receipt: null,
  receipt_currency: "ARS",
  receipt_unit_cost: 100,
  received_at: "2026-12-01T12:00:00Z",
  stock_unit: "UN",
  units_per_box: null,
  volume_discount_percentage: 10,
  invoice: {
    supplier_invoice_id: "invoice-1",
    confirmed_at: "2026-12-01T12:00:00Z",
    currency: "ARS",
    invoice_date: "2026-12-01",
    invoice_line_reference: "3",
    invoice_reference: "A-1-1",
    net_amount: 100,
    vat_amount: 21,
    internal_tax_amount: 0,
  },
};

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function control<T extends HTMLElement>(selector: string) {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Falta el control ${selector}`);
  }
  return element;
}

async function clickButton(label: string) {
  const button = [...document.querySelectorAll("button")].find(
    (element) => element.textContent?.trim() === label
  );
  if (!button) {
    throw new Error(`Falta el botón ${label}`);
  }
  await act(() => button.click());
}

async function setInput(id: string, value: string) {
  const input = control<HTMLInputElement>(`#${id}`);
  await act(() => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function select(id: string, value: string) {
  const input = control<HTMLSelectElement>(`#${id}`);
  await act(() => {
    input.value = value;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

it("actualiza el precio, las ganancias y el Excel al cambiar de escenario hasta que se edita el precio", async () => {
  await act(() =>
    root.render(
      <LotCostSimulator
        comparableLots={[]}
        cost={cost}
        lot={{ id: "lot", number: "L1" }}
        productName="Producto"
        sku="P1"
        unit="un"
      />
    )
  );
  await select("lot-cost-basis", "net");
  await select("lot-cost-reference", "base");
  await setInput("lot-cost-markup", "30");
  await clickButton("Usar precio sugerido");
  const price = control<HTMLInputElement>("#lot-cost-price");
  expect(price.value).toBe("130.00");
  expect(container.querySelector("tbody tr")?.textContent).toContain("23.07%");

  await select("lot-cost-reference", "volume");
  expect(price.value).toBe("117.00");
  expect(container.querySelector("tbody tr")?.textContent).toContain("14.52%");
  await clickButton("Exportar escenarios a Excel");
  expect(exportLotCostScenarios).toHaveBeenCalledWith(
    expect.objectContaining({
      rows: expect.arrayContaining([
        expect.objectContaining({ id: "base", price: 117, profit: 17 }),
        expect.objectContaining({ id: "volume", price: 117, profit: 27 }),
      ]),
    })
  );

  await setInput("lot-cost-price", "150");
  await select("lot-cost-reference", "base");
  expect(price.value).toBe("150");
  expect(container.querySelector("tbody tr")?.textContent).toContain("33.33%");
});

it("abre la corrección con el costo confirmado y limpia sus importes al cambiar de factura", async () => {
  const invoices = ["invoice-1", "invoice-2"].map((id, index) => ({
    id,
    invoice_type: "A",
    invoice_date: "2026-12-01",
    point_of_sale: "1",
    invoice_number: String(index + 1),
    currency: "ARS",
  }));
  await act(() =>
    root.render(
      <LotInvoiceCostDialog
        cost={cost}
        invoices={invoices}
        lotId="lot"
        orgSlug="org"
      />
    )
  );
  expect(document.querySelector("#lot-invoice-net")).toBeNull();
  await clickButton("Corregir costo facturado");
  expect(control<HTMLSelectElement>("#lot-supplier-invoice").value).toBe(
    "invoice-1"
  );
  expect(control<HTMLInputElement>("#lot-invoice-line").value).toBe("3");
  expect(control<HTMLInputElement>("#lot-invoice-net").value).toBe("100.00");
  expect(control<HTMLInputElement>("#lot-invoice-vat").value).toBe("21.00");
  const reviewed = control<HTMLInputElement>("#lot-invoice-reviewed");
  await act(() => reviewed.click());
  await select("lot-supplier-invoice", "invoice-2");
  for (const field of ["line", "net", "vat", "internalTax"]) {
    expect(control<HTMLInputElement>(`#lot-invoice-${field}`).value).toBe("");
  }
  expect(reviewed.checked).toBe(false);
});
