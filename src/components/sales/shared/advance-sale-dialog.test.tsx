// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AdvanceSaleDialog } from "./advance-sale-dialog";

const generate = vi.hoisted(() => vi.fn());
vi.mock(
  "@/modules/organizations/actions/generate-remittance-number.action",
  () => ({ generateRemittanceNumber: generate })
);
vi.mock("@/modules/carriers/hooks/use-carriers", () => ({
  useCarriers: () => ({ data: [], isLoading: false }),
}));

let root: Root;
const confirm = vi.fn();
const close = vi.fn();
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(document.createElement("div"));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function render(
  autoEnabled = false,
  requireCarrier = false,
  validationError?: string
) {
  act(() =>
    root.render(
      <AdvanceSaleDialog
        autoEnabled={autoEnabled}
        initialCarrierId={null}
        initialNumber=""
        onClose={close}
        onConfirm={confirm}
        orgSlug="org"
        requireCarrier={requireCarrier}
        saleLabel="#1"
        validationError={validationError}
      />
    )
  );
  const [dispatch, deliver] =
    document.querySelectorAll<HTMLButtonElement>('[role="checkbox"]');
  const button = (text: string) =>
    Array.from(document.querySelectorAll("button")).find(
      (b) => b.textContent === text
    ) as HTMLButtonElement;
  return {
    dispatch,
    deliver,
    submit: button("Confirmar"),
    skip: button("Continuar con el flujo corriente"),
  };
}

it("muestra el modal con datos faltantes sin permitir confirmar por ninguno de los dos botones", () => {
  const { submit, skip } = render(false, false, "Falta el vendedor.");
  expect(document.querySelector('[role="alert"]')?.textContent).toBe(
    "Falta el vendedor."
  );
  expect(submit.disabled).toBe(true);
  expect(skip.disabled).toBe(true);
});

it("incluye despacho al elegir entrega y exige remito", async () => {
  const { dispatch, deliver, submit, skip } = render();
  expect(submit.disabled).toBe(true);
  await act(async () => deliver.click());
  expect(dispatch.getAttribute("aria-checked")).toBe("true");
  expect(submit.disabled).toBe(true);
  await act(async () => dispatch.click());
  expect(deliver.getAttribute("aria-checked")).toBe("false");
  await act(async () => skip.click());
  expect(confirm).toHaveBeenCalledWith(undefined);
});

it("genera un solo remito al activar despacho y lo envía con la entrega", async () => {
  generate.mockResolvedValue({ success: true, number: "0001-00001234" });
  const { dispatch, deliver, submit } = render(true);
  expect(generate).not.toHaveBeenCalled();
  await act(async () => dispatch.click());
  await act(async () => deliver.click());
  await act(async () => submit.click());
  expect(generate).toHaveBeenCalledTimes(1);
  expect(confirm).toHaveBeenCalledWith({
    deliver: true,
    carrierId: null,
    remittanceNumber: "0001-00001234",
  });
});

it("permite despachar sin entregar desde la tarjeta y continuar sin adelantar", async () => {
  generate.mockResolvedValue({ success: true, number: "123" });
  const { dispatch, submit, skip } = render(true);
  await act(async () => dispatch.labels?.[0].click());
  await act(async () => submit.click());
  expect(confirm).toHaveBeenCalledWith({
    deliver: false,
    carrierId: null,
    remittanceNumber: "123",
  });
  await act(async () => skip.click());
  expect(confirm).toHaveBeenLastCalledWith(undefined);
});

it("bloquea el avance sin transporte obligatorio y permite cerrar sin confirmar", async () => {
  generate.mockResolvedValue({ success: true, number: "123" });
  const { dispatch, submit } = render(true, true);
  await act(async () => dispatch.click());
  expect(submit.disabled).toBe(true);
  act(() => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  });
  expect(close).toHaveBeenCalledOnce();
  expect(confirm).not.toHaveBeenCalled();
});
