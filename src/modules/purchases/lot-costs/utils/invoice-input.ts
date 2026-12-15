import { z } from "zod";
import { truncateMoney } from "@/lib/decimal";

const decimalPattern = /^\d+(?:[.,]\d+)?$/;

export function parseNonnegativeDecimal(value: string): number | null {
  const trimmed = value.trim();
  if (!decimalPattern.test(trimmed)) {
    return null;
  }
  const result = Number(trimmed.replace(",", "."));
  return Number.isFinite(result) && result <= Number.MAX_SAFE_INTEGER / 100
    ? result
    : null;
}

const amount = z
  .string()
  .trim()
  .refine((value) => {
    const number = parseNonnegativeDecimal(value);
    return number !== null && truncateMoney(number) === number;
  }, "Ingresá un importe no negativo con hasta dos decimales, sin separador de miles.");

export const invoiceCostFieldsSchema = z.object({
  invoiceId: z.uuid("Seleccioná una factura."),
  lineReference: z
    .string()
    .trim()
    .min(1, "Indicá el renglón de la factura.")
    .max(100),
  net: amount,
  vat: amount,
  internalTax: amount,
  reviewed: z
    .boolean()
    .refine(
      (value) => value,
      "Confirmá que revisaste los importes contra la factura."
    ),
  reason: z.string().trim().max(500),
});

export const invoiceCostInputSchema = invoiceCostFieldsSchema.extend({
  orgSlug: z.string().trim().min(1),
  lotId: z.uuid(),
  expectedConfirmedAt: z.iso.datetime({ offset: true }).optional(),
});
