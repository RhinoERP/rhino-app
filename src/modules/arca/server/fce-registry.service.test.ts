import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { consultFceRegistry } from "./fce-registry.service";

const expected = {
  issuerCuit: "30123456789",
  receiverCuit: "30987654321",
  voucherType: 201 as const,
  pointOfSale: 4,
  voucherNumber: 123,
  issueDate: "2026-12-21",
};

const invoice = {
  cuitEmisor: 30_123_456_789,
  cuitReceptor: 30_987_654_321,
  codTipoCmp: 201,
  ptovta: 4,
  nroCmp: 123,
  fechaEmision: "2026-12-21",
  codCtaCte: 777,
  estado: { estado: "Rechazado" },
};
const account = {
  codCtaCte: 777,
  factura: invoice,
  estadoCtaCte: {
    estado: "Rechazada",
    fechaHoraEstado: "2026-12-21T12:00:00-03:00",
  },
  saldo: 1210,
};

function registry(
  listed: unknown = invoice,
  current: unknown = account,
  hasMore = "N"
) {
  const executeRequest = vi.fn(
    async (
      method: string,
      _params: Record<string, unknown>
    ): Promise<unknown> =>
      method === "consultarComprobantes"
        ? {
            consultarComprobantesResponse: {
              consultarCmpReturn: {
                arrayComprobantes: { comprobante: listed },
                hayMas: hasMore,
              },
            },
          }
        : {
            consultarCtaCteResponse: {
              consultarCtaCteReturn: { ctaCte: current },
            },
          }
  );
  return {
    getTokenAuthorization: vi.fn().mockResolvedValue({
      token: "token",
      sign: "sign",
    }),
    executeRequest,
  };
}

describe("Registro FCE de solo lectura", () => {
  it("identifica la factura exacta y consulta su cuenta corriente", async () => {
    const service = registry([{ ...invoice, nroCmp: 122 }, invoice]);
    await expect(consultFceRegistry(service, expected)).resolves.toEqual({
      status: "Rechazada",
      balance: 1210,
      invoiceStatus: "Rechazado",
      statusAt: "2026-12-21T12:00:00-03:00",
    });
    expect(service.executeRequest).toHaveBeenNthCalledWith(
      1,
      "consultarComprobantes",
      {
        authRequest: {
          token: "token",
          sign: "sign",
          cuitRepresentada: 30_123_456_789,
        },
        rolCUITRepresentada: "Emisor",
        CUITContraparte: 30_987_654_321,
        codTipoCmp: 201,
        fecha: {
          tipo: "Emision",
          desde: "2026-12-21",
          hasta: "2026-12-21",
        },
        nroPagina: 1,
      }
    );
    expect(service.executeRequest).toHaveBeenNthCalledWith(
      2,
      "consultarCtaCte",
      {
        authRequest: {
          token: "token",
          sign: "sign",
          cuitRepresentada: 30_123_456_789,
        },
        idCtaCte: 777,
      }
    );
  });

  it("busca páginas adicionales sin usar otra factura", async () => {
    const service = registry({ ...invoice, nroCmp: 122 }, account, "S");
    service.executeRequest.mockImplementation(async (method, params) =>
      method === "consultarCtaCte"
        ? { consultarCtaCteReturn: { ctaCte: account } }
        : {
            consultarCmpReturn: {
              arrayComprobantes: {
                comprobante:
                  (params as { nroPagina: number }).nroPagina === 1
                    ? { ...invoice, nroCmp: 122 }
                    : invoice,
              },
              hayMas: (params.nroPagina as number) === 1 ? "S" : "N",
            },
          }
    );
    await expect(consultFceRegistry(service, expected)).resolves.toHaveProperty(
      "status",
      "Rechazada"
    );
    expect(service.executeRequest).toHaveBeenCalledTimes(3);
  });

  it.each([
    ["another issuer", { ...invoice, cuitEmisor: 30_123_456_780 }, account],
    ["another voucher", { ...invoice, nroCmp: 124 }, account],
    [
      "another fiscal date",
      { ...invoice, fechaEmision: "2026-12-20" },
      account,
    ],
    ["unknown account", invoice, { ...account, codCtaCte: 778 }],
    [
      "changed invoice status",
      invoice,
      {
        ...account,
        factura: { ...invoice, estado: { estado: "Aceptado" } },
      },
    ],
    [
      "unrecognized account status",
      invoice,
      { ...account, estadoCtaCte: { estado: "Otro" } },
    ],
  ])("fails closed for %s", async (_, listed, current) => {
    await expect(
      consultFceRegistry(registry(listed, current), expected)
    ).rejects.toThrow();
  });

  it("never continues after an ARCA functional error", async () => {
    const service = registry();
    service.executeRequest.mockResolvedValueOnce({
      consultarCmpReturn: {
        arrayErrores: { codigoDescripcion: { codigo: 1 } },
      },
    });
    await expect(consultFceRegistry(service, expected)).rejects.toThrow(
      "no devolvió un estado verificable"
    );
    expect(service.executeRequest).toHaveBeenCalledTimes(1);
  });
});
