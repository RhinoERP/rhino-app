import { describe, expect, it, vi } from "vitest";

vi.mock("../../db/client", () => ({ db: {} }));

import type { EventoCobro } from "../../schemas/eventos.schema";
import { assertCollectionAccountingAmounts } from "./payment-journal.service";

const event = {
  tipoEvento: "COBRO",
  datos: {
    montoCobrado: "950000",
    montoRetGanancias: "20000",
    montoRetIibb: "30000",
  },
} as EventoCobro;
const payment = {
  amount: "950000",
  amount_ars: "950000",
  currency: "ARS",
  exchange_rate: null,
  withholdings: [
    { type: "ganancias", amount: 20_000 },
    { type: "iibb", amount: 30_000 },
  ],
};
describe("contabilización recuperable de cobranzas", () => {
  it("admite un evento reconstruido con el saldo y certificados vigentes", () => {
    expect(() =>
      assertCollectionAccountingAmounts(event, payment)
    ).not.toThrow();
  });
  it("rechaza una revisión anterior a la edición de una retención", () => {
    expect(() =>
      assertCollectionAccountingAmounts(event, {
        ...payment,
        withholdings: [{ type: "iibb", amount: 30_000 }],
      })
    ).toThrow("Volvé a abrir");
  });
  it("rechaza una revisión previa al rechazo del cheque", () => {
    expect(() =>
      assertCollectionAccountingAmounts(event, {
        ...payment,
        amount: "0",
        amount_ars: "0",
      })
    ).toThrow("Volvé a abrir");
  });
});
