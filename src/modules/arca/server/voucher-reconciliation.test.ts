import { describe, expect, it, vi } from "vitest";
import {
  claimNextFiscalVoucher,
  FiscalReservationConflictError,
} from "./voucher-reconciliation";

vi.mock("server-only", () => ({}));

describe("reserving ARCA voucher numbers", () => {
  it("reads the series again when another operator claims the proposed number", async () => {
    const getLastVoucher = vi
      .fn()
      .mockResolvedValueOnce(77)
      .mockResolvedValueOnce(78);
    const claim = vi
      .fn()
      .mockRejectedValueOnce(
        new FiscalReservationConflictError("Otra emisión en curso")
      )
      .mockImplementation(async (numbered) => numbered);

    const request = await claimNextFiscalVoucher(
      { ElectronicBilling: { getLastVoucher, getVoucherInfo: vi.fn() } },
      { PtoVta: 1, CbteTipo: 1 },
      claim
    );

    expect(claim).toHaveBeenNthCalledWith(1, {
      PtoVta: 1,
      CbteTipo: 1,
      CbteDesde: 78,
      CbteHasta: 78,
    });
    expect(request).toMatchObject({ CbteDesde: 79, CbteHasta: 79 });
  });

  it("does not renew or skip a reservation when its result requires reconciliation", async () => {
    const getLastVoucher = vi.fn().mockResolvedValue(77);
    const claim = vi
      .fn()
      .mockRejectedValue(
        new Error("Conciliá ese intento antes de emitir otro")
      );

    await expect(
      claimNextFiscalVoucher(
        { ElectronicBilling: { getLastVoucher, getVoucherInfo: vi.fn() } },
        { PtoVta: 1, CbteTipo: 1 },
        claim
      )
    ).rejects.toThrow("Conciliá");
    expect(claim).toHaveBeenCalledTimes(1);
  });

  it("never assumes number one when ARCA does not return the current number", async () => {
    const claim = vi.fn();
    await expect(
      claimNextFiscalVoucher(
        {
          ElectronicBilling: {
            getLastVoucher: vi.fn().mockResolvedValue(null),
            getVoucherInfo: vi.fn(),
          },
        },
        { PtoVta: 1, CbteTipo: 1 },
        claim
      )
    ).rejects.toThrow("último número");
    expect(claim).not.toHaveBeenCalled();
  });
});
