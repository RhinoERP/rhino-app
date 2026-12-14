import { isArcaSupportedInvoiceType } from "@/modules/sales/invoice-type-utils";
import { isArcaInvoiceEligibleSaleStatus } from "@/modules/sales/preventa-invoicing";
import type { RouteSheetSale } from "./types";

export type RouteSheetInvoiceState =
  | "authorized"
  | "recorded"
  | "not_required"
  | "pending"
  | "blocked"
  | "ready"
  | "retry";

export function getRouteSheetInvoiceState(sale: RouteSheetSale): {
  state: RouteSheetInvoiceState;
  label: string;
} {
  if (sale.arca_status === "authorized") {
    return { state: "authorized", label: "Autorizada" };
  }
  if (sale.invoice_number?.trim()) {
    return { state: "recorded", label: "Factura ya registrada" };
  }
  if (sale.status === "CANCELLED" || sale.invoice_type === "NOTA_DE_VENTA") {
    return { state: "not_required", label: "Sin emisión fiscal" };
  }
  if (sale.arca_status === "pending") {
    return { state: "pending", label: "Emisión en curso o por conciliar" };
  }
  if (!isArcaSupportedInvoiceType(sale.invoice_type)) {
    return { state: "blocked", label: "Tipo de comprobante no soportado" };
  }
  if (!sale.customer_has_fiscal_data) {
    return { state: "blocked", label: "Revisar CUIT y condición fiscal" };
  }
  if (!isArcaInvoiceEligibleSaleStatus(sale.status, false)) {
    return { state: "blocked", label: "Revisar estado de la venta" };
  }
  if (sale.arca_status === "error") {
    return { state: "retry", label: "Rechazada · disponible para reintentar" };
  }
  return { state: "ready", label: "Lista para facturar" };
}

export function needsRouteSheetInvoice(sale: RouteSheetSale): boolean {
  const { state } = getRouteSheetInvoiceState(sale);
  return (
    state !== "authorized" && state !== "recorded" && state !== "not_required"
  );
}
