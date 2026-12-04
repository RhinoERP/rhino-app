import { z } from "zod";
import {
  type PurchaseSettlement,
  purchaseAppliedAmount,
  purchaseSettlementStatusSchema,
} from "@/modules/purchases/historical/purchase-settlement";

export const historyKindSchema = z.enum(["sales", "purchases"]);
export type HistoryKind = z.infer<typeof historyKindSchema>;
export const historyGroupFiltersSchema = z.object({
  search: z.string().trim().max(100).optional(),
  documentCode: z.string().max(16).optional(),
  dateFrom: z.iso.date().optional(),
  dateTo: z.iso.date().optional(),
  settlementStatus: purchaseSettlementStatusSchema.optional(),
});
export type HistoryGroupFilters = z.infer<typeof historyGroupFiltersSchema>;
export type HistoryPartyGroup = {
  party_key: string;
  party_name: string;
  document_count: number;
};
export type HistoryGroupPage = {
  data: HistoryPartyGroup[];
  totalCount: number;
  documentCount: number;
};
export type HistoryGroupDocument = PurchaseSettlement & {
  id: string;
  party_key: string;
  party_name: string;
  printed_number: string;
  document_code: string;
  document_name: string;
  document_date: string;
  classification: string;
  currency: string;
  total_amount: number;
  signed_amount: number;
  purchase_amount: number | null;
  settlement_label: string;
  payment_references: string[];
};
export type HistoryGroupDocumentPage = {
  data: HistoryGroupDocument[];
  totalCount: number;
};

export function historyGroupDate(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("es-AR", {
    timeZone: "UTC",
  });
}

export function historyGroupAmount(value: number, currency: string) {
  return new Intl.NumberFormat("es-AR", { style: "currency", currency }).format(
    Number(value)
  );
}

export function historyPartyExportFileName(
  kind: HistoryKind,
  partyKey: string,
  date = new Date()
) {
  const code = partyKey.startsWith("code:") ? partyKey.slice(5) : "sin-cliente";
  const safeCode =
    code
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "sin-codigo";
  return `${kind === "sales" ? "ventas" : "compras"}-historicas-${safeCode}-${date.toISOString().slice(0, 10)}`;
}

export function groupedExportContent(
  kind: HistoryKind,
  documents: HistoryGroupDocument[]
) {
  const headers = [
    "Fecha",
    "Comprobante",
    "Tipo",
    kind === "sales" ? "Cliente" : "Proveedor",
    "Clasificación",
    "Moneda",
    "Total original",
    "Importe con signo",
    "Estado de cuenta",
  ];
  if (kind === "purchases") {
    headers.push(
      "Compras netas",
      "Órdenes de pago (referencias)",
      "Importe aplicado",
      "Diferencia por conciliar",
      "Importe emitido sin cancelar"
    );
  }
  const rows = documents.map((doc) => {
    const values: (string | number | null)[] = [
      historyGroupDate(doc.document_date),
      doc.printed_number,
      doc.document_name,
      doc.party_name,
      doc.classification,
      doc.currency,
      Number(doc.total_amount),
      Number(doc.signed_amount),
      doc.settlement_label,
    ];
    if (kind === "purchases") {
      values.push(
        Number(doc.purchase_amount),
        doc.payment_references.join("; "),
        purchaseAppliedAmount(doc),
        doc.unexplained_amount ?? null,
        doc.issued_amount ?? null
      );
    }
    return values;
  });
  return { headers, rows };
}

export async function collectGroupedExport(
  fetchPage: (offset: number) => Promise<HistoryGroupDocumentPage>
) {
  const documents: HistoryGroupDocument[] = [];
  let expected: number | undefined;
  for (;;) {
    const batch = await fetchPage(documents.length);
    expected ??= batch.totalCount;
    if (
      expected !== batch.totalCount ||
      (batch.data.length === 0 && documents.length < expected)
    ) {
      throw new Error(
        "La exportación quedó incompleta o cambió el historial. Intentá nuevamente."
      );
    }
    documents.push(...batch.data);
    if (documents.length === expected) {
      return documents;
    }
    if (documents.length > expected) {
      throw new Error("La cantidad a exportar no coincide con el historial");
    }
  }
}
