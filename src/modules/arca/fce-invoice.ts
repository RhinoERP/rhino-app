import { isFceInvoiceType } from "@/modules/sales/invoice-type-utils";
import type { Database } from "@/types/supabase";
import { ArcaValidationError } from "./errors";

type InvoiceType = Database["public"]["Enums"]["invoice_type"];
const CBU_REGEX = /^\d{22}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function buildFceInvoiceFields(params: {
  invoiceType: InvoiceType;
  enabled: boolean;
  cbu: string | null;
  transferOption: string | null;
  receiverDocumentType: number;
  expirationDate: string | null;
  issueDate: number;
}): {
  FchVtoPago: number;
  Opcionales: Array<{ Id: number; Valor: string }>;
} | null {
  if (!isFceInvoiceType(params.invoiceType)) {
    return null;
  }

  if (!params.enabled) {
    throw new ArcaValidationError(
      "La emisión de FCE MiPyME no está habilitada en la configuración ARCA de esta organización."
    );
  }
  if (params.receiverDocumentType !== 80) {
    throw new ArcaValidationError(
      "La Factura de Crédito MiPyME exige identificar al receptor con CUIT."
    );
  }
  if (!CBU_REGEX.test(params.cbu ?? "")) {
    throw new ArcaValidationError(
      "Configurá una CBU de 22 dígitos registrada en ARCA para emitir FCE MiPyME."
    );
  }
  if (params.transferOption !== "SCA" && params.transferOption !== "ADC") {
    throw new ArcaValidationError(
      "Configurá la opción de circulación SCA o ADC para emitir FCE MiPyME."
    );
  }

  const date = params.expirationDate;
  if (!(date && ISO_DATE_REGEX.test(date))) {
    throw new ArcaValidationError(
      "La FCE MiPyME requiere una fecha cierta de vencimiento de pago en la venta."
    );
  }
  const parsed = new Date(`${date}T00:00:00Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    throw new ArcaValidationError(
      "La fecha de vencimiento de pago de la FCE MiPyME no es válida."
    );
  }
  const dueDate = Number(date.replaceAll("-", ""));
  if (dueDate < params.issueDate) {
    throw new ArcaValidationError(
      "El vencimiento de la FCE MiPyME no puede ser anterior a su emisión."
    );
  }
  return {
    FchVtoPago: dueDate,
    Opcionales: [
      { Id: 2101, Valor: params.cbu ?? "" },
      { Id: 27, Valor: params.transferOption },
    ],
  };
}
