import { describe, expect, it } from "vitest";
import {
  groupedExportContent,
  type HistoryGroupDocument,
} from "@/modules/history/grouped-history";
import {
  type PurchaseHistoryDocument,
  purchaseHistoryExportRows,
  purchaseHistoryFiltersSchema,
} from "./chess-history";
import {
  purchaseAppliedAmount,
  purchaseSettlementLabel,
} from "./purchase-settlement";

describe("purchase reconciliation presentation", () => {
  it("keeps unknown amounts blank rather than showing zero or paid", () => {
    expect(
      purchaseAppliedAmount({
        settlement_status: "UNVERIFIED",
        settled_amount: 0,
      })
    ).toBeNull();
    expect(
      purchaseAppliedAmount({
        settlement_status: "CREDIT_UNVERIFIED",
        settled_amount: 0,
      })
    ).toBeNull();
    expect(purchaseSettlementLabel("UNVERIFIED")).toBe(
      "Sin evidencia de cancelación"
    );
    expect(
      purchaseAppliedAmount({
        settlement_status: "ZERO_TOTAL",
        settled_amount: 0,
      })
    ).toBe(0);
  });

  it("exports the same applied amounts and differences in list and grouped views", () => {
    const common = {
      settlement_status: "PARTIAL" as const,
      settled_amount: 75,
      issued_amount: 0,
      unexplained_amount: 25,
    };
    const doc = {
      ...common,
      document_date: "2026-01-01",
      document_code: "FC",
      total_amount: 100,
      debt_sign: 1,
      purchase_sign: 1,
      payment_order_references: [],
    } as unknown as PurchaseHistoryDocument;
    const [listRow] = purchaseHistoryExportRows([doc]);
    const { rows, headers } = groupedExportContent("purchases", [
      {
        ...common,
        document_date: doc.document_date,
        payment_references: [],
      } as unknown as HistoryGroupDocument,
    ]);
    expect(listRow.slice(-3)).toEqual([75, 25, 0]);
    expect(rows[0].slice(-3)).toEqual(listRow.slice(-3));
    expect(rows[0]).toHaveLength(headers.length);
    expect(listRow[11]).toBe("Cancelación parcial");
  });

  it("validates settlement filters instead of accepting arbitrary database fields", () => {
    expect(
      purchaseHistoryFiltersSchema.safeParse({ settlementStatus: "SETTLED" })
        .success
    ).toBe(true);
    expect(
      purchaseHistoryFiltersSchema.safeParse({ settlementStatus: "PAID" })
        .success
    ).toBe(false);
    expect(purchaseSettlementLabel("CREDIT_APPLIED")).toBe("Crédito aplicado");
  });
});
