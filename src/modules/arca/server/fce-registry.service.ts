import "server-only";

import { z } from "zod";
import { ArcaValidationError } from "../errors";
import { createArcaClientFromCredentials } from "./client-factory";

const WSDL = "https://serviciosjava.afip.gob.ar/wsfecred/FECredService?wsdl";
const WSDL_TEST = "https://fwshomo.afip.gov.ar/wsfecred/FECredService?wsdl";
const URL = "https://serviciosjava.afip.gob.ar/wsfecred/FECredService";
const URL_TEST = "https://fwshomo.afip.gov.ar/wsfecred/FECredService";
const MAX_PAGES = 20;
const CUIT_REGEX = /^\d{11}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const invoiceSchema = z.object({
  cuitEmisor: z.coerce.number().int(),
  cuitReceptor: z.coerce.number().int(),
  codTipoCmp: z.coerce.number().int(),
  ptovta: z.coerce.number().int(),
  nroCmp: z.coerce.number().int(),
  fechaEmision: z.string().regex(ISO_DATE_REGEX),
  codCtaCte: z.coerce.number().int().positive(),
  estado: z.object({ estado: z.string() }),
});

const accountSchema = z.object({
  codCtaCte: z.coerce.number().int().positive(),
  estadoCtaCte: z.object({
    estado: z.enum([
      "Modificable",
      "Aceptada",
      "Rechazada",
      "CanceladaTotal",
      "InformadaAgDpto",
    ]),
    fechaHoraEstado: z.string().datetime({ offset: true }),
  }),
  saldo: z.coerce.number().finite(),
  factura: invoiceSchema,
});

export type FceRegistryState = {
  status: z.infer<typeof accountSchema>["estadoCtaCte"]["estado"];
  balance: number;
  invoiceStatus: string;
  statusAt: string;
};

type FceRegistryWebService = {
  getTokenAuthorization: () => Promise<unknown>;
  executeRequest: (
    method: string,
    params: Record<string, unknown>
  ) => Promise<unknown>;
};

type FceInvoiceIdentity = {
  issuerCuit: string;
  receiverCuit: string;
  voucherType: 201 | 206;
  pointOfSale: number;
  voucherNumber: number;
  issueDate: string;
};

function unwrapResponse(
  raw: unknown,
  responseKey: string,
  returnKey: string
): Record<string, unknown> {
  const object = z.record(z.string(), z.unknown()).safeParse(raw);
  const envelope = object.success ? object.data : null;
  const response = envelope?.[responseKey] ?? envelope?.[returnKey] ?? raw;
  const body = z.record(z.string(), z.unknown()).safeParse(response);
  const value = body.success ? (body.data[returnKey] ?? body.data) : null;
  const parsed = z.record(z.string(), z.unknown()).safeParse(value);
  if (
    !parsed.success ||
    parsed.data.arrayErrores ||
    parsed.data.arrayErroresFormato
  ) {
    throw new ArcaValidationError(
      "El Registro FCE no devolvió un estado verificable. No se emitirá la nota."
    );
  }
  return parsed.data;
}

function isMatchingInvoice(
  invoice: z.infer<typeof invoiceSchema>,
  expected: FceInvoiceIdentity
): boolean {
  return (
    String(invoice.cuitEmisor) === expected.issuerCuit &&
    String(invoice.cuitReceptor) === expected.receiverCuit &&
    invoice.codTipoCmp === expected.voucherType &&
    invoice.ptovta === expected.pointOfSale &&
    invoice.nroCmp === expected.voucherNumber &&
    invoice.fechaEmision === expected.issueDate
  );
}

function readInvoiceList(value: unknown): unknown[] {
  const container = z
    .object({
      arrayComprobantes: z.object({ comprobante: z.unknown() }).optional(),
    })
    .parse(value);
  const invoices = container.arrayComprobantes?.comprobante;
  if (invoices === undefined) {
    return [];
  }
  return Array.isArray(invoices) ? invoices : [invoices];
}

/**
 * Reads the exact FCE and its current account before authorizing a note.
 * Unknown or incomplete replies are rejected; the invoice's local ARCA status
 * cannot substitute for its dynamic status in the FCE Registry.
 */
export async function consultFceRegistry(
  service: FceRegistryWebService,
  expected: FceInvoiceIdentity
): Promise<FceRegistryState> {
  if (
    !(
      CUIT_REGEX.test(expected.issuerCuit) &&
      CUIT_REGEX.test(expected.receiverCuit) &&
      ISO_DATE_REGEX.test(expected.issueDate)
    )
  ) {
    throw new ArcaValidationError(
      "La FCE original no tiene CUIT y fecha fiscal válidos para consultar el Registro."
    );
  }
  const auth = z
    .object({ token: z.string().min(1), sign: z.string().min(1) })
    .parse(await service.getTokenAuthorization());
  const authRequest = {
    token: auth.token,
    sign: auth.sign,
    cuitRepresentada: Number(expected.issuerCuit),
  };
  for (let page = 1; page <= MAX_PAGES; page++) {
    const raw = await service.executeRequest("consultarComprobantes", {
      authRequest,
      rolCUITRepresentada: "Emisor",
      CUITContraparte: Number(expected.receiverCuit),
      codTipoCmp: expected.voucherType,
      fecha: {
        tipo: "Emision",
        desde: expected.issueDate,
        hasta: expected.issueDate,
      },
      nroPagina: page,
    });
    const response = unwrapResponse(
      raw,
      "consultarComprobantesResponse",
      "consultarCmpReturn"
    );
    const matches = readInvoiceList(response)
      .map((value) => invoiceSchema.safeParse(value))
      .filter((parsed) => parsed.success)
      .map((parsed) => parsed.data)
      .filter((invoice) => isMatchingInvoice(invoice, expected));
    if (matches.length !== 0) {
      if (matches.length !== 1) {
        break;
      }
      const invoice = matches[0];
      const account = unwrapResponse(
        await service.executeRequest("consultarCtaCte", {
          authRequest,
          idCtaCte: invoice.codCtaCte,
        }),
        "consultarCtaCteResponse",
        "consultarCtaCteReturn"
      );
      const parsed = accountSchema.safeParse(account.ctaCte);
      if (
        !parsed.success ||
        parsed.data.codCtaCte !== invoice.codCtaCte ||
        !isMatchingInvoice(parsed.data.factura, expected) ||
        parsed.data.factura.estado.estado !== invoice.estado.estado
      ) {
        break;
      }
      return {
        status: parsed.data.estadoCtaCte.estado,
        balance: parsed.data.saldo,
        invoiceStatus: invoice.estado.estado,
        statusAt: parsed.data.estadoCtaCte.fechaHoraEstado,
      };
    }
    if (response.hayMas !== "S") {
      break;
    }
  }
  throw new ArcaValidationError(
    "No se pudo verificar la FCE original y su cuenta corriente en el Registro. No se emitirá la nota."
  );
}

export function createFceRegistryService(params: {
  issuerCuit: string;
  cert: string;
  key: string;
  environment: "dev" | "prod";
}): FceRegistryWebService {
  const client = createArcaClientFromCredentials({
    cuit: params.issuerCuit,
    cert: params.cert,
    key: params.key,
    environment: params.environment,
  });
  const service = client.WebService("wsfecred", {
    WSDL,
    WSDL_TEST,
    URL,
    URL_TEST,
    soapV1_2: false,
  });
  return {
    getTokenAuthorization: () => service.getTokenAuthorization(),
    executeRequest: (method, request) =>
      service.executeRequest(method, request),
  };
}
