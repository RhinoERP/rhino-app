import { z } from "zod";

export const purchaseSettlementStatusSchema = z.enum([
  "SETTLED",
  "PARTIAL",
  "UNVERIFIED",
  "ZERO_TOTAL",
  "CREDIT_APPLIED",
  "CREDIT_PARTIAL",
  "CREDIT_UNVERIFIED",
  "OVERAPPLIED",
  "REVIEW",
]);
export type PurchaseSettlementStatus = z.infer<
  typeof purchaseSettlementStatusSchema
>;
export const PURCHASE_SETTLEMENT_LABELS: Record<
  PurchaseSettlementStatus,
  string
> = {
  SETTLED: "Cancelado",
  PARTIAL: "Cancelación parcial",
  UNVERIFIED: "Sin evidencia de cancelación",
  ZERO_TOTAL: "Total cero",
  CREDIT_APPLIED: "Crédito aplicado",
  CREDIT_PARTIAL: "Crédito parcialmente aplicado",
  CREDIT_UNVERIFIED: "Crédito sin aplicación verificada",
  OVERAPPLIED: "Sobreaplicado: revisar",
  REVIEW: "Requiere revisión",
};
export type PurchaseSettlement = {
  settlement_status?: PurchaseSettlementStatus;
  settled_amount?: number | null;
  issued_amount?: number | null;
  unexplained_amount?: number | null;
};
export function purchaseSettlementLabel(status?: PurchaseSettlementStatus) {
  return PURCHASE_SETTLEMENT_LABELS[status ?? "UNVERIFIED"];
}
export function purchaseAppliedAmount(doc: PurchaseSettlement) {
  return doc.settlement_status &&
    !["UNVERIFIED", "CREDIT_UNVERIFIED", "REVIEW"].includes(
      doc.settlement_status
    )
    ? (doc.settled_amount ?? null)
    : null;
}

export const PAYMENT_MATCH_LABELS = {
  ADVANCE: "Anticipo histórico",
  NO_DOCUMENT: "Sin comprobante en el histórico",
  EXCLUDED: "Comprobante excluido de la carga",
  AMBIGUOUS: "Referencia ambigua",
  INVALID_KEY: "Referencia incompleta",
  MATCHED: "Aplicación vinculada",
} as const;
export const paymentMovementFiltersSchema = z.object({
  supplierCode: z.string().trim().max(50).optional(),
  documentId: z.uuid().optional(),
  matchStatus: z
    .enum([
      "all",
      "ADVANCE",
      "NO_DOCUMENT",
      "EXCLUDED",
      "AMBIGUOUS",
      "INVALID_KEY",
      "MATCHED",
    ])
    .default("ADVANCE"),
});
export type PaymentMovementFilters = z.input<
  typeof paymentMovementFiltersSchema
>;
export type PurchasePaymentMovement = {
  id: string;
  historical_document_id: string | null;
  document_code: string;
  document_letter: string;
  document_series: string;
  document_number: string;
  delivery_amount: number;
  match_status: keyof typeof PAYMENT_MATCH_LABELS;
  supplier_chess_code: string;
  supplier_name: string;
  order_number: string;
  issue_date: string;
  source_status: "CANCELADA" | "EMITIDO";
  currency: string;
  source_file: string;
  source_row: number;
};
