import { describe, expect, it, vi } from "vitest";
import {
  claimNextFiscalVoucher,
  FiscalReservationConflictError,
  verifyReservedFiscalVoucher,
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

describe("reconciling FCE MiPyME", () => {
  const request = {
    Concepto: 1,
    DocTipo: 80,
    DocNro: 30_123_456_789,
    CondicionIVAReceptorId: 1,
    CbteFch: 20_261_221,
    PtoVta: 1,
    CbteTipo: 201,
    CbteDesde: 15,
    CbteHasta: 15,
    ImpTotal: 121,
    ImpNeto: 100,
    ImpIVA: 21,
    ImpTrib: 0,
    ImpOpEx: 0,
    ImpTotConc: 0,
    MonId: "PES",
    MonCotiz: 1,
    FchVtoPago: 20_270_115,
    Opcionales: [
      { Id: 2101, Valor: "1234567890123456789012" },
      { Id: 27, Valor: "SCA" },
    ],
  };
  const info = {
    ...request,
    Opcionales: { Opcional: request.Opcionales },
    Resultado: "A",
    CodAutorizacion: "12345678901234",
    FchVto: 20_270_101,
  };
  const client = (voucherInfo: unknown) => ({
    ElectronicBilling: {
      getLastVoucher: vi.fn(),
      getVoucherInfo: vi.fn().mockResolvedValue(voucherInfo),
    },
  });

  it("accepts matching due date and optional fields", async () => {
    const verified = await verifyReservedFiscalVoucher(client(info), {
      wsfeRequest: request,
    });
    expect(verified.voucherNumber).toBe(15);
  });

  it("fails closed if FCE extras are missing or changed", async () => {
    await expect(
      verifyReservedFiscalVoucher(client({ ...info, Opcionales: undefined }), {
        wsfeRequest: request,
      })
    ).rejects.toThrow("no coincide");
    await expect(
      verifyReservedFiscalVoucher(client({ ...info, FchVtoPago: 20_270_116 }), {
        wsfeRequest: request,
      })
    ).rejects.toThrow("no coincide");
  });
});
