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

type Lot = {
  id: string;
  name: string;
  quantity: number;
  purchaseOrderId: string | null;
  confirmedAt: string | null;
  snapshotId: string | null;
};

const parseMoney = (value: string) => Number(value.trim().replace(",", "."));

export function KardexInvoiceDialog({
  orgSlug,
  lot,
  onClose,
  onSaved,
}: {
  orgSlug: string;
  lot: Lot;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [options, setOptions] = useState<InvoiceOptions | null>(null);
  const [error, setError] = useState("");
  const [purchaseOrderId, setPurchaseOrderId] = useState(
    lot.purchaseOrderId ?? ""
  );
  const [invoiceId, setInvoiceId] = useState("");
  const [receivedQuantity, setReceivedQuantity] = useState("");
  const [invoiceLine, setInvoiceLine] = useState("");
  const [net, setNet] = useState("");
  const [vat, setVat] = useState("");
  const [internalTax, setInternalTax] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    getKardexInvoiceOptionsAction(orgSlug, lot.id).then((result) => {
      if (!active) {
        return;
      }
      if (result.success) {
        setOptions(result);
      } else {
        setError(result.error);
      }
    });
    return () => {
      active = false;
    };
  }, [orgSlug, lot.id]);

  const purchase = options?.orders.find(
    (order) => order.id === purchaseOrderId
  );
  const save = async () => {
    setError("");
    setSaving(true);
    const result = await confirmKardexLotCostAction(orgSlug, {
      lotId: lot.id,
      purchaseOrderId,
      invoiceId,
      receivedQuantity: Number(receivedQuantity.replace(",", ".")),
      net: parseMoney(net),
      vat: parseMoney(vat),
      internalTax: parseMoney(internalTax),
      invoiceLine,
      correctionReason,
      expectedConfirmedAt: lot.confirmedAt,
    });
    setSaving(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    toast.success("Costo facturado conciliado; el Kardex se recalculó");
    onSaved();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <section
        aria-labelledby="kardex-invoice-title"
        aria-modal="true"
        className="max-h-[90dvh] w-full max-w-xl space-y-4 overflow-y-auto rounded-lg bg-background p-5 shadow-lg"
        role="dialog"
      >
        <h2 className="font-semibold text-lg" id="kardex-invoice-title">
          {lot.confirmedAt
            ? "Corregir costo de factura"
            : "Conciliar costo del lote"}{" "}
          · {lot.name}
        </h2>
        <p className="text-muted-foreground text-sm">
          Cargá los importes confirmados para este lote (no un escenario del
          simulador). El Kardex toma neto más impuestos internos; el IVA queda
          separado.
        </p>
        {options ? (
          <>
            <label className="block space-y-1 text-sm">
              Compra del producto
              <select
                className="h-10 w-full rounded-md border bg-background px-2"
                onChange={(event) => {
                  setPurchaseOrderId(event.target.value);
                  setInvoiceId("");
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
                onChange={(event) => setInvoiceId(event.target.value)}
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
              {[
                {
                  label: "Cantidad original del ingreso",
                  value: receivedQuantity,
                  set: setReceivedQuantity,
                },
                {
                  label: "Renglón de la factura (Consolidado)",
                  value: invoiceLine,
                  set: setInvoiceLine,
                },
                { label: "Neto facturado", value: net, set: setNet },
                { label: "IVA", value: vat, set: setVat },
                {
                  label: "Impuestos internos",
                  value: internalTax,
                  set: setInternalTax,
                },
                {
                  label: "Motivo de corrección",
                  value: correctionReason,
                  set: setCorrectionReason,
                },
              ].map((field) => (
                <label className="space-y-1 text-sm" key={field.label}>
                  {field.label}
                  <input
                    className="h-10 w-full rounded-md border bg-background px-3"
                    onChange={(event) => field.set(event.target.value)}
                    value={field.value}
                  />
                </label>
              ))}
            </div>
            <p className="text-muted-foreground text-xs">
              Stock actual: {lot.quantity}. Para el costo usá la cantidad
              original atribuible a este lote, incluso si parte ya se vendió.
            </p>
          </>
        ) : (
          <p className="text-sm">Consultando compras y facturas…</p>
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
            disabled={!(options && purchaseOrderId && invoiceId) || saving}
            onClick={save}
          >
            {saving ? "Guardando…" : "Confirmar costo"}
          </Button>
        </div>
      </section>
    </div>
  );
}
