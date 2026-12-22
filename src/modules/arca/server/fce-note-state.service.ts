import "server-only";

import { z } from "zod";
import { isFceInvoiceType } from "@/modules/sales/invoice-type-utils";
import type { ArcaCreditNoteLoadedSale } from "../credit-note-invoice-payload";
import { ArcaValidationError } from "../errors";
import {
  decideFceNoteMode,
  type FceNoteKind,
  type FceNoteMode,
} from "../fce-note-policy";
import type { ResolvedArcaOrganizationCredentials } from "../types";
import { validateCuit } from "../validation";
import {
  consultFceRegistry,
  createFceRegistryService,
} from "./fce-registry.service";

export async function resolveFceNoteMode(params: {
  sale: ArcaCreditNoteLoadedSale;
  kind: FceNoteKind;
  amount: number;
  issuerCuit: string;
  credentials: ResolvedArcaOrganizationCredentials;
}): Promise<FceNoteMode | undefined> {
  if (!isFceInvoiceType(params.sale.invoiceType)) {
    return;
  }
  const voucherType =
    params.sale.invoiceType === "FACTURA_CREDITO_MIPYME_A" ? 201 : 206;
  if (params.sale.arcaVoucherTypeCode !== voucherType) {
    throw new ArcaValidationError(
      "La factura original no coincide con el comprobante FCE autorizado."
    );
  }
  const originalRequest = z
    .object({
      wsfeRequest: z.object({
        CbteFch: z.coerce.number().int().min(20_000_101).max(99_991_231),
        CbteTipo: z.number().int(),
        PtoVta: z.number().int(),
      }),
    })
    .safeParse(params.sale.arcaRequestJson);
  if (
    !originalRequest.success ||
    originalRequest.data.wsfeRequest.CbteTipo !== voucherType ||
    originalRequest.data.wsfeRequest.PtoVta !== params.sale.arcaPointOfSale
  ) {
    throw new ArcaValidationError(
      "Faltan los datos fiscales originales de la FCE para consultar el Registro."
    );
  }
  const compactDate = String(originalRequest.data.wsfeRequest.CbteFch);
  const registry = await consultFceRegistry(
    createFceRegistryService({
      issuerCuit: params.issuerCuit,
      cert: params.credentials.cert,
      key: params.credentials.key,
      environment: params.credentials.environment,
    }),
    {
      issuerCuit: params.issuerCuit,
      receiverCuit: validateCuit(
        params.sale.customer.cuit,
        "CUIT del receptor"
      ),
      voucherType,
      pointOfSale: params.sale.arcaPointOfSale,
      voucherNumber: params.sale.arcaVoucherNumber,
      issueDate: `${compactDate.slice(0, 4)}-${compactDate.slice(4, 6)}-${compactDate.slice(6, 8)}`,
    }
  );
  return decideFceNoteMode({
    kind: params.kind,
    registryStatus: registry.status,
    invoiceStatus: registry.invoiceStatus,
    statusAt: registry.statusAt,
    amount: params.amount,
    originalAmount: params.sale.totalAmount,
    balance: registry.balance,
  });
}
