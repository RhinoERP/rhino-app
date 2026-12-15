import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCreditNoteAction } from "./create-credit-note.action";

const mocks = vi.hoisted(() => ({
  ensure: vi.fn(),
  create: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("@/modules/organizations/utils/with-permission-guard", () => ({
  ensure: mocks.ensure,
}));
vi.mock("../service/credit-notes.service", () => ({
  createCreditNote: mocks.create,
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));

const input = {
  orgSlug: "org",
  salesOrderId: "sale-1",
  amount: 100,
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("creación manual de notas de crédito", () => {
  it("exige seleccionar un código de motivo", async () => {
    await expect(createCreditNoteAction(input)).resolves.toEqual({
      success: false,
      error: "Seleccioná un motivo de nota de crédito",
    });
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("envía el motivo elegido al servicio", async () => {
    mocks.create.mockResolvedValue({
      creditNoteId: "credit-1",
      creditNoteNumber: "NC-1",
    });
    await expect(
      createCreditNoteAction({ ...input, reasonCode: 8 })
    ).resolves.toMatchObject({ success: true, creditNoteId: "credit-1" });
    expect(mocks.create).toHaveBeenCalledWith({
      ...input,
      reasonCode: 8,
    });
    expect(mocks.revalidate).toHaveBeenCalledWith("/org/org/notas-de-credito");
  });
});
