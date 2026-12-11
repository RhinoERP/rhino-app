import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getCreditNoteReasonByCode,
  getCreditNoteReasonOptions,
} from "./credit-note-reasons.service";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
  order: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: mocks.from }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.from.mockReturnValue({ select: mocks.select });
  mocks.select.mockReturnValue({
    order: mocks.order,
    eq: mocks.eq,
  });
  mocks.eq.mockReturnValue({ maybeSingle: mocks.maybeSingle });
});

describe("catálogo de motivos de notas de crédito", () => {
  it("lee los códigos y descripciones ordenados desde la base", async () => {
    mocks.order.mockResolvedValue({
      data: [{ code: 1, description: "SIN DINERO DEVOLUCION TOTAL" }],
      error: null,
    });
    await expect(getCreditNoteReasonOptions()).resolves.toEqual([
      { code: 1, description: "SIN DINERO DEVOLUCION TOTAL" },
    ]);
    expect(mocks.from).toHaveBeenCalledWith("credit_note_reason_codes");
    expect(mocks.order).toHaveBeenCalledWith("code");
  });

  it("rechaza códigos fuera del catálogo antes de consultar", async () => {
    await expect(getCreditNoteReasonByCode(29)).rejects.toThrow(
      "Seleccioná un motivo"
    );
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("rechaza códigos que no existen en la base", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(getCreditNoteReasonByCode(8)).rejects.toThrow(
      "Seleccioná un motivo"
    );
    expect(mocks.eq).toHaveBeenCalledWith("code", 8);
  });
});
