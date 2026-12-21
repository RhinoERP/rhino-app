import { describe, expect, it, vi } from "vitest";
import { decideFceNoteMode } from "./fce-note-policy";

const original = {
  kind: "credit" as const,
  registryStatus: "Modificable" as const,
  invoiceStatus: "Recepcionado",
  statusAt: "2026-12-21T12:00:00-03:00",
  amount: 100,
  originalAmount: 1210,
  balance: 1210,
};

describe("política de notas FCE", () => {
  it("permite ajustes de crédito y débito con estado consistente", () => {
    expect(decideFceNoteMode(original)).toBe("adjustment");
    expect(decideFceNoteMode({ ...original, kind: "debit" })).toBe(
      "adjustment"
    );
    expect(
      decideFceNoteMode({
        ...original,
        registryStatus: "Aceptada",
        invoiceStatus: "Aceptado",
      })
    ).toBe("adjustment");
  });

  it("anula sólo con NC total si el Registro informa rechazo durante el mes", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-22T12:00:00-03:00"));
      const rejected = {
        ...original,
        registryStatus: "Rechazada" as const,
        invoiceStatus: "Rechazado",
        amount: 1210,
      };
      expect(decideFceNoteMode(rejected)).toBe("cancellation");
      expect(() => decideFceNoteMode({ ...rejected, kind: "debit" })).toThrow(
        "solo admite una nota de crédito"
      );
      expect(() => decideFceNoteMode({ ...rejected, amount: 100 })).toThrow(
        "importe total"
      );
      expect(() =>
        decideFceNoteMode({
          ...rejected,
          statusAt: "2026-11-30T23:59:59-03:00",
        })
      ).toThrow("mes del rechazo");
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["CanceladaTotal", "Aceptado"],
    ["InformadaAgDpto", "Aceptado"],
    ["Aceptada", "Recepcionado"],
  ] as const)("bloquea estado %s y factura %s", (registryStatus, invoiceStatus) => {
    expect(() =>
      decideFceNoteMode({ ...original, registryStatus, invoiceStatus })
    ).toThrow();
  });

  it("bloquea NC de ajuste que consume el saldo del Registro", () => {
    expect(() => decideFceNoteMode({ ...original, amount: 1210 })).toThrow(
      "debe ser menor"
    );
  });
});
