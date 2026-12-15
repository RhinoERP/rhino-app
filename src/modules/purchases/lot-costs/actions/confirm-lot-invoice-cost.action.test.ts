import { beforeEach, describe, expect, it, vi } from "vitest";
import { confirmLotInvoiceCostAction } from "./confirm-lot-invoice-cost.action";

const mocks = vi.hoisted(() => ({
  ensure: vi.fn(),
  getLot: vi.fn(),
  getContext: vi.fn(),
  revalidate: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/modules/organizations/utils/with-permission-guard", () => ({
  ensure: mocks.ensure,
}));
vi.mock("../service/lot-costs.service", () => ({
  getCostLot: mocks.getLot,
  getLotCostContext: mocks.getContext,
}));

const context = { organizationId: "org-id", client: { rpc: mocks.rpc } };
const input = {
  orgSlug: "org",
  lotId: "00000000-0000-4000-8000-000000000001",
  invoiceId: "00000000-0000-4000-8000-000000000002",
  lineReference: " 2 ",
  net: "1000,50",
  vat: "210,10",
  internalTax: "0",
  reviewed: true,
  reason: "",
};

describe("confirmar costo facturado por ingreso", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getContext.mockResolvedValue(context);
    mocks.getLot.mockResolvedValue({ cost: { id: "snapshot-id" } });
    mocks.rpc.mockResolvedValue({ error: null });
  });

  it("usa el ingreso del lote consultado y confirma los montos explícitos", async () => {
    await expect(confirmLotInvoiceCostAction(input)).resolves.toEqual({
      success: true,
    });
    expect(mocks.getLot).toHaveBeenCalledWith(context, input.lotId);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "confirm_lot_purchase_invoice_cost",
      {
        p_snapshot_id: "snapshot-id",
        p_supplier_invoice_id: input.invoiceId,
        p_invoice_line_reference: "2",
        p_net_amount: 1000.5,
        p_vat_amount: 210.1,
        p_internal_tax_amount: 0,
        p_reason: undefined,
        p_expected_confirmed_at: undefined,
      }
    );
    expect(mocks.revalidate).toHaveBeenCalledWith(
      "/org/org/precios/consolidado-costos"
    );
  });

  it("conserva la versión que vio el operador al enviar una corrección", async () => {
    const expectedConfirmedAt = "2026-12-02T17:00:00.123456+00:00";
    await expect(
      confirmLotInvoiceCostAction({
        ...input,
        expectedConfirmedAt,
        reason: " IVA corregido ",
      })
    ).resolves.toMatchObject({ success: true });
    expect(mocks.rpc).toHaveBeenCalledWith(
      "confirm_lot_purchase_invoice_cost",
      expect.objectContaining({
        p_reason: "IVA corregido",
        p_expected_confirmed_at: expectedConfirmedAt,
      })
    );
  });

  it("no confirma si el lote no es visible para el usuario", async () => {
    mocks.getLot.mockResolvedValue(null);
    await expect(confirmLotInvoiceCostAction(input)).resolves.toMatchObject({
      success: false,
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("muestra el rechazo del RPC sin indicar que se guardó el costo", async () => {
    const error =
      "Los costos asignados superan el neto o los impuestos de la factura";
    mocks.rpc.mockResolvedValue({ error: { message: error } });
    await expect(confirmLotInvoiceCostAction(input)).resolves.toEqual({
      success: false,
      error,
    });
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
});
