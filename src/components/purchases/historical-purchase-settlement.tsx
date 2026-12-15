import Link from "next/link";
import {
  historyAmount,
  historyDate,
  historyOptionalAmount,
  type PurchaseHistoryDocument,
} from "@/modules/purchases/historical/chess-history";
import {
  type PurchasePaymentMovement,
  purchaseAppliedAmount,
  purchaseSettlementLabel,
} from "@/modules/purchases/historical/purchase-settlement";

export function HistoricalPurchaseSettlement({
  document,
  applications,
  applicationCount,
  orgSlug,
}: {
  document: PurchaseHistoryDocument;
  applications: PurchasePaymentMovement[];
  applicationCount: number;
  orgSlug: string;
}) {
  return (
    <section className="space-y-4 rounded-lg border bg-card p-4">
      <h2 className="font-semibold">
        Conciliación histórica ·{" "}
        {purchaseSettlementLabel(document.settlement_status)}
      </h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <p className="text-muted-foreground text-xs">Importe aplicado</p>
          <p>
            {historyOptionalAmount(
              purchaseAppliedAmount(document),
              document.currency
            )}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground text-xs">
            Diferencia por conciliar
          </p>
          <p>
            {historyOptionalAmount(
              document.unexplained_amount,
              document.currency
            )}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Emitido sin cancelar</p>
          <p>
            {historyOptionalAmount(document.issued_amount, document.currency)}
          </p>
        </div>
      </div>
      <p className="text-muted-foreground text-sm">
        Los importes aplicados pueden incluir compensaciones con créditos, no
        solo efectivo. La diferencia no es deuda confirmada. Un guion indica
        falta de evidencia; los anticipos AN no se asignan automáticamente a
        facturas.
      </p>
      {applications.length > 0 ? (
        <div className="max-h-[60dvh] overflow-auto rounded-md border">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="sticky top-0 bg-muted">
              <tr>
                {[
                  "Orden de pago",
                  "Fecha OP",
                  "Estado OP",
                  "Importe aplicado",
                  "Origen",
                ].map((label) => (
                  <th className="px-3 py-2 font-medium" key={label}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {applications.map((payment) => (
                <tr className="border-t" key={payment.id}>
                  <td className="px-3 py-2">{payment.order_number}</td>
                  <td className="px-3 py-2">
                    {historyDate(payment.issue_date)}
                  </td>
                  <td className="px-3 py-2">
                    {payment.source_status === "CANCELADA"
                      ? "Pagada / completada"
                      : "Emitida sin pagar"}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {historyAmount(payment.delivery_amount, payment.currency)}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {payment.source_file} · fila {payment.source_row}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">
          No hay aplicaciones vinculadas a este comprobante. Las referencias
          textuales, por sí solas, no confirman un pago.
        </p>
      )}
      <Link
        className="text-primary text-sm hover:underline"
        href={`/org/${orgSlug}/compras/historicas/movimientos?clase=all&comprobante=${encodeURIComponent(document.id)}`}
      >
        Ver aplicaciones ({applicationCount})
      </Link>
      <span className="mx-2 text-muted-foreground">·</span>
      <Link
        className="text-primary text-sm hover:underline"
        href={`/org/${orgSlug}/compras/historicas/movimientos?proveedor=${encodeURIComponent(document.supplier_chess_code)}`}
      >
        Anticipos y movimientos del proveedor
      </Link>
    </section>
  );
}
