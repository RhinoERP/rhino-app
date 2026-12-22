"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  confirmKardexLotCostAction,
  getKardexInvoiceOptionsAction,
} from "@/modules/inventory/kardex/kardex.actions";

type InvoiceOptions = Extract<
  Awaited<ReturnType<typeof getKardexInvoiceOptionsAction>>,
  { success: true }
>;

export type KardexCostSourceSelection = {
  type: "OPENING" | "RECEIPT";
  receiptItemId: string | null;
  quantity: number;
  purchaseOrderId: string | null;
  snapshotId: string | null;
  confirmedAt: string | null;
  allocations: Array<{
    invoiceId: string;
    invoiceLine: string;
    confirmedAt: string;
  }>;
};

const parseMoney = (value: string) => Number(value.trim().replace(",", "."));

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: source-specific form state and validation are intentionally kept together.
export function KardexInvoiceDialog({
  orgSlug,
  lot,
  source,
  onClose,
  onSaved,
}: {
  orgSlug: string;
  lot: { id: string; name: string; quantity: number };
  source: KardexCostSourceSelection;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [options, setOptions] = useState<InvoiceOptions | null>(null);
  const [error, setError] = useState("");
  const [purchaseOrderId, setPurchaseOrderId] = useState(
    source.purchaseOrderId ?? ""
  );
  const [invoiceId, setInvoiceId] = useState(
    source.allocations[0]?.invoiceId ?? ""
  );
  const [invoiceLine, setInvoiceLine] = useState(
    source.allocations[0]?.invoiceLine ?? ""
  );
  const [net, setNet] = useState("");
  const [vat, setVat] = useState("");
  const [internalTax, setInternalTax] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    getKardexInvoiceOptionsAction(orgSlug, lot.id, {
      type: source.type,
      ...(source.receiptItemId ? { receiptItemId: source.receiptItemId } : {}),
    })
      .then((result) => {
        if (!active) {
          return;
        }
        if (result.success) {
          setOptions(result);
          setPurchaseOrderId(
            (current) => current || result.orders[0]?.id || ""
          );
          const existing = result.source.allocations[0];
          if (existing) {
            setInvoiceId(existing.invoiceId);
            setInvoiceLine(existing.invoiceLine);
          }
        } else {
          setError(result.error);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "No se pudieron cargar las facturas"
          );
        }
      });
    return () => {
      active = false;
    };
  }, [orgSlug, lot.id, source.type, source.receiptItemId]);

  const purchase = options?.orders.find(
    (order) => order.id === purchaseOrderId
  );
  const existingAllocation = options?.source.allocations.find(
    (allocation) =>
      allocation.invoiceId === invoiceId &&
      allocation.invoiceLine === invoiceLine
  );
  const legacyInvoiceLine = invoiceLine.startsWith("MIGRADO-LOTE-");
  const save = async () => {
    setError("");
    setSaving(true);
    try {
      const result = await confirmKardexLotCostAction(orgSlug, {
        lotId: lot.id,
        sourceType: source.type,
        receiptItemId: source.receiptItemId,
        purchaseOrderId,
        invoiceId,
        net: parseMoney(net),
        vat: parseMoney(vat),
        internalTax: parseMoney(internalTax),
        invoiceLine,
        correctionReason,
        expectedConfirmedAt:
          existingAllocation?.confirmedAt ??
          (source.type === "OPENING" ? options?.source.confirmedAt : null),
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      toast.success("Costo facturado conciliado; el Kardex se recalculó");
      onSaved();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo guardar la conciliación"
      );
    } finally {
      setSaving(false);
    }
  };

  const isCorrection =
    Boolean(existingAllocation) ||
    Boolean(source.type === "OPENING" && options?.source.confirmedAt);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <section
        aria-labelledby="kardex-invoice-title"
        aria-modal="true"
        className="max-h-[90dvh] w-full max-w-xl space-y-4 overflow-y-auto rounded-lg bg-background p-5 shadow-lg"
        role="dialog"
      >
        <h2 className="font-semibold text-lg" id="kardex-invoice-title">
          {isCorrection ? "Corregir costo de factura" : "Conciliar costo"} ·{" "}
          {lot.name}
        </h2>
        <p className="text-muted-foreground text-sm">
          {source.type === "OPENING"
            ? "Asignación manual al saldo existente al activar Kardex. Verificá que la factura corresponda a ese inventario."
            : "La factura se asocia al renglón de esta recepción; el costo se comparte entre los lotes y variantes recibidos en ese renglón."}{" "}
          Se toma neto más impuestos internos; el IVA queda separado.
        </p>
        {options ? (
          <>
            <label className="block space-y-1 text-sm">
              Compra vinculada
              <select
                className="h-10 w-full rounded-md border bg-background px-2"
                onChange={(event) => {
                  setPurchaseOrderId(event.target.value);
                  setInvoiceId("");
                  setInvoiceLine("");
                }}
                value={purchaseOrderId}
              >
                <option value="">Seleccioná la compra</option>
                {options.orders.map((order) => (
                  <option key={order.id} value={order.id}>
                    {order.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-sm">
              Factura registrada y vinculada a la compra
              <select
                className="h-10 w-full rounded-md border bg-background px-2"
                onChange={(event) => {
                  setInvoiceId(event.target.value);
                  const match = options.source.allocations.find(
                    (allocation) => allocation.invoiceId === event.target.value
                  );
                  setInvoiceLine(match?.invoiceLine ?? "");
                }}
                value={invoiceId}
              >
                <option value="">Seleccioná una factura</option>
                {purchase?.invoices.map((invoice) => (
                  <option key={invoice.id} value={invoice.id}>
                    {invoice.label}
                  </option>
                ))}
              </select>
            </label>
            {purchase?.invoices.length ? null : (
              <p className="text-muted-foreground text-sm">
                Primero registrá y vinculá la factura en{" "}
                <Link
                  className="underline"
                  href={`/org/${orgSlug}/compras/facturas-proveedor`}
                >
                  Facturas de proveedor
                </Link>
                .
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {source.type === "RECEIPT" || options.source.snapshotId ? (
                <label className="space-y-1 text-sm">
                  Renglón de factura
                  <input
                    className="h-10 w-full rounded-md border bg-background px-3"
                    disabled={legacyInvoiceLine}
                    onChange={(event) => setInvoiceLine(event.target.value)}
                    value={invoiceLine}
                  />
                  {legacyInvoiceLine ? (
                    <span className="block text-muted-foreground text-xs">
                      Se conserva la referencia histórica; la conciliación
                      anterior no guardó el renglón original.
                    </span>
                  ) : null}
                </label>
              ) : null}
              {[
                { label: "Neto facturado", value: net, set: setNet },
                { label: "IVA", value: vat, set: setVat },
                {
                  label: "Impuestos internos",
                  value: internalTax,
                  set: setInternalTax,
                },
                ...(isCorrection
                  ? [
                      {
                        label: "Motivo de corrección",
                        value: correctionReason,
                        set: setCorrectionReason,
                        isReason: true,
                      },
                    ]
                  : []),
              ].map((field) => (
                <label className="space-y-1 text-sm" key={field.label}>
                  {field.label}
                  <input
                    className="h-10 w-full rounded-md border bg-background px-3"
                    inputMode={
                      "isReason" in field && field.isReason ? "text" : "decimal"
                    }
                    onChange={(event) => field.set(event.target.value)}
                    value={field.value}
                  />
                </label>
              ))}
            </div>
            <p className="text-muted-foreground text-xs">
              {source.type === "OPENING"
                ? "La conciliación se aplica al saldo completo de apertura; si no corresponde a esta factura, dejalo sin conciliar."
                : `Cantidad original recibida: ${options.lot.quantity}. El dato no se reduce por ventas posteriores.`}
            </p>
          </>
        ) : (
          <p className="text-sm">Consultando recepción y facturas…</p>
        )}
        {error ? (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="outline">
            Cerrar
          </Button>
          <Button
            disabled={
              !(options && purchaseOrderId && invoiceId) ||
              ((source.type === "RECEIPT" || options.source.snapshotId) &&
                !invoiceLine.trim()) ||
              (isCorrection && !correctionReason.trim()) ||
              saving
            }
            onClick={save}
          >
            {saving ? "Guardando…" : "Confirmar costo"}
          </Button>
        </div>
      </section>
    </div>
  );
}
