import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ArcaCreditNoteLoadedSale } from "../credit-note-invoice-payload";
import type { ResolvedArcaOrganizationCredentials } from "../types";

const mocks = vi.hoisted(() => ({
  createRegistry: vi.fn(),
  consultRegistry: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("./fce-registry.service", () => ({
  createFceRegistryService: mocks.createRegistry,
  consultFceRegistry: mocks.consultRegistry,
}));

import { resolveFceNoteMode } from "./fce-note-state.service";

const sale = {
  id: "sale-1",
  invoiceType: "FACTURA_CREDITO_MIPYME_B",
  totalAmount: 500,
  arcaPointOfSale: 3,
  arcaVoucherNumber: 42,
  arcaVoucherTypeCode: 206,
  arcaRequestJson: {
    wsfeRequest: { CbteFch: 20_261_221, CbteTipo: 206, PtoVta: 3 },
  },
  customer: { cuit: "30-54139510-1", taxCondition: "EXENTO" },
} as ArcaCreditNoteLoadedSale;
const credentials = {
  environment: "dev",
  cert: "cert",
  key: "key",
} as ResolvedArcaOrganizationCredentials;
const params = {
  sale,
  kind: "debit" as const,
  amount: 100,
  issuerCuit: "30123456789",
  credentials,
};

describe("consulta previa a emitir una nota FCE", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createRegistry.mockReturnValue({ id: "registry" });
    mocks.consultRegistry.mockResolvedValue({
      status: "Modificable",
      invoiceStatus: "Recepcionado",
      statusAt: "2026-12-21T09:00:00-03:00",
      balance: 500,
    });
  });

  it("consulta wsfecred con identidad de la FCE fiscal autorizada", async () => {
    await expect(resolveFceNoteMode(params)).resolves.toBe("adjustment");
    expect(mocks.createRegistry).toHaveBeenCalledWith({
      issuerCuit: params.issuerCuit,
      cert: credentials.cert,
      key: credentials.key,
      environment: "dev",
    });
    expect(mocks.consultRegistry).toHaveBeenCalledWith(
      { id: "registry" },
      {
        issuerCuit: params.issuerCuit,
        receiverCuit: "30541395101",
        voucherType: 206,
        pointOfSale: 3,
        voucherNumber: 42,
        issueDate: "2026-12-21",
      }
    );
  });

  it("no consulta el Registro en notas de facturas comunes", async () => {
    await expect(
      resolveFceNoteMode({
        ...params,
        sale: { ...sale, invoiceType: "FACTURA_B" },
      })
    ).resolves.toBeUndefined();
    expect(mocks.createRegistry).not.toHaveBeenCalled();
  });

  it("bloquea datos fiscales originales incompletos antes de acceder a ARCA", async () => {
    await expect(
      resolveFceNoteMode({
        ...params,
        sale: { ...sale, arcaRequestJson: null },
      })
    ).rejects.toThrow("Faltan los datos fiscales");
    expect(mocks.createRegistry).not.toHaveBeenCalled();
  });
});
