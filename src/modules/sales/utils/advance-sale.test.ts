import { expect, it, vi } from "vitest";
import { advanceConfirmedSale, allowsDirectDispatch } from "./advance-sale";

it("respeta el remito fiscal y la aprobación comercial", () => {
  const review = {
    remittance_fiscal_enabled: false,
    commercial_sale_review_enabled: true,
  };
  expect(allowsDirectDispatch(review)).toBe(false);
  expect(allowsDirectDispatch(review, "2026-01-01")).toBe(true);
  expect(
    allowsDirectDispatch(
      { ...review, remittance_fiscal_enabled: true },
      "2026-01-01"
    )
  ).toBe(false);
});

it("despacha antes de registrar la entrega", async () => {
  const steps: string[] = [];
  const step = (name: string) => () => {
    steps.push(name);
    return Promise.resolve({ success: true });
  };
  expect(
    (await advanceConfirmedSale(step("despacho"), step("entrega"))).success
  ).toBe(true);
  expect(steps).toEqual(["despacho", "entrega"]);
});

it("detiene el avance si falla el despacho", async () => {
  const deliver = vi.fn();
  const result = await advanceConfirmedSale(
    async () => ({ success: false, error: "Remito inválido." }),
    deliver
  );
  expect(result).toEqual({
    success: false,
    message: "Venta confirmada. Remito inválido.",
  });
  expect(deliver).not.toHaveBeenCalled();
});

it("informa el despacho completado si falla la entrega", async () => {
  const result = await advanceConfirmedSale(
    async () => ({ success: true }),
    () => Promise.reject(new Error("Error de entrega."))
  );
  expect(result).toEqual({
    success: false,
    message: "Venta despachada. Error de entrega.",
  });
});
