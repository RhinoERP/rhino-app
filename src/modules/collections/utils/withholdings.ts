import { z } from "zod";
import { truncateMoney } from "@/lib/decimal";

export const WITHHOLDING_TYPES = [
  { value: "ganancias", label: "Ganancias" },
  { value: "iva", label: "IVA" },
  { value: "iibb", label: "Ingresos Brutos" },
  { value: "seguridad_social", label: "Seguridad Social" },
] as const;

const optionalText = z.string().trim().max(500).optional();
export const withholdingSchema = z.object({
  id: z.string().uuid().optional(),
  type: z.enum(["ganancias", "iva", "iibb", "seguridad_social"]),
  amount: z
    .number()
    .finite()
    .positive()
    .max(999_999_999_999.99)
    .transform(truncateMoney)
    .refine((value) => value > 0, "Importe inválido"),
  certificateNumber: optionalText,
  certificateAmount: z.number().finite().positive().optional(),
  certificateGroupId: z.string().uuid().optional(),
  certificateDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  jurisdiction: optionalText,
  regime: optionalText,
  taxBase: z.number().finite().nonnegative().optional(),
  rate: z.number().finite().nonnegative().max(100).optional(),
  notes: optionalText,
  certificateReference: optionalText,
  certificateStoragePath: optionalText,
  certificateFileName: optionalText,
});
export const withholdingsSchema = z.array(withholdingSchema).max(100);
export type Withholding = z.infer<typeof withholdingSchema>;

export function withholdingLabel(type: Withholding["type"]): string {
  return WITHHOLDING_TYPES.find((item) => item.value === type)?.label ?? type;
}

export function withholdingTotal(withholdings: Withholding[] = []): number {
  return truncateMoney(
    withholdings.reduce((sum, item) => sum + item.amount, 0)
  );
}

export function readWithholdings(value: unknown): Withholding[] {
  if (!Array.isArray(value)) {
    return [];
  }
  // Historical metadata can be incomplete. Preserve valid tax amounts even
  // when an optional certificate field has an unexpected representation.
  return value.flatMap((item) => {
    const parsed = withholdingSchema.safeParse(item);
    if (parsed.success) {
      return [parsed.data];
    }
    const core = withholdingSchema
      .pick({ type: true, amount: true })
      .safeParse(item);
    return core.success ? [core.data] : [];
  });
}

export function withholdingAmountForType(
  items: Withholding[],
  type: Withholding["type"],
  rate = 1
): number {
  return truncateMoney(
    items
      .filter((item) => item.type === type)
      .reduce((sum, item) => sum + item.amount, 0) * rate
  );
}

// Bulk collections distribute received money first and then retentions across
// the same FIFO allocations, keeping a shared identity for split certificates.
export function allocateBulkWithholdings(
  distributions: Array<{
    accountId: string;
    appliedAmount: number;
    pendingBalance: number;
  }>,
  received: number,
  withholdings: Withholding[]
) {
  let cashRemaining = Math.round(received * 100);
  const certificates = withholdings.map((item) => ({
    item: {
      ...item,
      certificateAmount: item.certificateAmount ?? item.amount,
      certificateGroupId: item.certificateGroupId ?? crypto.randomUUID(),
    },
    remaining: Math.round(item.amount * 100),
  }));
  return distributions.map((distribution) => {
    let remaining = Math.round(distribution.appliedAmount * 100);
    const cash = Math.min(remaining, cashRemaining);
    remaining -= cash;
    cashRemaining -= cash;
    const items: Withholding[] = [];
    for (const certificate of certificates) {
      const allocated = Math.min(remaining, certificate.remaining);
      if (allocated > 0) {
        items.push({ ...certificate.item, amount: allocated / 100 });
        certificate.remaining -= allocated;
        remaining -= allocated;
      }
    }
    if (remaining !== 0) {
      throw new Error("Distribución de retenciones incompleta");
    }
    return {
      accountId: distribution.accountId,
      pendingBalance: distribution.pendingBalance,
      cash: cash / 100,
      withholdings: items,
    };
  });
}
