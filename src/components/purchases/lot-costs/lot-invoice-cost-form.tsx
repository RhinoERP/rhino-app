"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { truncateMoney } from "@/lib/decimal";
import { formatCurrency, formatDateOnly } from "@/lib/format";
import { confirmLotInvoiceCostAction } from "@/modules/purchases/lot-costs/actions/confirm-lot-invoice-cost.action";
import type {
  LotCostSnapshot,
  SupplierInvoiceOption,
} from "@/modules/purchases/lot-costs/types";
import { invoiceCostFieldsSchema } from "@/modules/purchases/lot-costs/utils/invoice-input";

const amountFields = [
  { name: "net", label: "Neto facturado" },
  { name: "vat", label: "IVA" },
  { name: "internalTax", label: "Impuestos internos" },
] as const;

export function LotInvoiceCostForm({
  cost,
  invoices,
  lotId,
  orgSlug,
}: {
  cost: LotCostSnapshot;
  invoices: SupplierInvoiceOption[];
  lotId: string;
  orgSlug: string;
}) {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof invoiceCostFieldsSchema>>({
    resolver: zodResolver(invoiceCostFieldsSchema),
    defaultValues: {
      invoiceId: invoices.length === 1 ? invoices[0].id : "",
      net: "",
      vat: "",
      internalTax: "",
      reason: "",
      reviewed: false,
    },
  });

  if (!invoices.length) {
    return (
      <p className="text-muted-foreground text-sm">
        Registrá y vinculá una factura a la compra de este ingreso para
        confirmar su costo.
      </p>
    );
  }

  const submit = handleSubmit(async (fields) => {
    if (cost.invoice && !fields.reason) {
      setError("reason", { message: "Indicá el motivo de la corrección." });
      return;
    }
    try {
      const result = await confirmLotInvoiceCostAction({
        ...fields,
        lotId,
        orgSlug,
        expectedConfirmedAt: cost.invoice?.confirmed_at,
      });
      if (!result.success) {
        setError("root", { message: result.error });
        return;
      }
      toast.success(
        cost.invoice
          ? "Costo facturado corregido"
          : "Costo facturado confirmado"
      );
      router.refresh();
    } catch {
      setError("root", {
        message:
          "No se pudo guardar el costo. Actualizá el detalle antes de volver a intentar.",
      });
    }
  });

  const selectedInvoice = invoices.find(({ id }) => id === watch("invoiceId"));
  return (
    <form className="space-y-4" onSubmit={submit}>
      <p className="text-muted-foreground text-sm">
        Cargá los importes del PDF atribuibles a la cantidad original de este
        ingreso. Si el renglón cubre más lotes, ingresá solo la parte de este
        ingreso. Usá la moneda de la factura e indicá 0 si un impuesto no
        aplica.
      </p>
      {selectedInvoice?.currency === cost.receipt_currency && (
        <p className="text-muted-foreground text-sm">
          Neto de referencia según la recepción:{" "}
          {formatCurrency(
            truncateMoney(cost.receipt_unit_cost * cost.quantity),
            cost.receipt_currency
          )}{" "}
          {cost.receipt_currency}. Completá el neto que figure en la factura.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="lot-supplier-invoice">Factura vinculada</Label>
          <select
            className="h-9 w-full rounded-md border bg-background px-3 text-sm"
            id="lot-supplier-invoice"
            {...register("invoiceId")}
          >
            <option value="">Seleccionar factura</option>
            {invoices.map((invoice) => (
              <option key={invoice.id} value={invoice.id}>
                {[
                  invoice.invoice_type,
                  invoice.point_of_sale,
                  invoice.invoice_number,
                ]
                  .filter(Boolean)
                  .join("-")}{" "}
                · {formatDateOnly(invoice.invoice_date)} · {invoice.currency}
              </option>
            ))}
          </select>
          <FieldError message={errors.invoiceId?.message} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="lot-invoice-line">Renglón de la factura</Label>
          <Input
            id="lot-invoice-line"
            maxLength={100}
            placeholder="Ej.: 3 o código del proveedor"
            {...register("lineReference")}
          />
          <FieldError message={errors.lineReference?.message} />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {amountFields.map(({ name, label }) => (
          <div className="space-y-2" key={name}>
            <Label htmlFor={`lot-invoice-${name}`}>{label}</Label>
            <Input
              id={`lot-invoice-${name}`}
              inputMode="decimal"
              {...register(name)}
            />
            <FieldError message={errors[name]?.message} />
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <Label htmlFor="lot-invoice-reason">
          Motivo de corrección o reemplazo
          {cost.invoice ? "" : " (si corresponde)"}
        </Label>
        <Input
          id="lot-invoice-reason"
          maxLength={500}
          {...register("reason")}
        />
        <FieldError message={errors.reason?.message} />
      </div>
      <div className="space-y-2">
        <label
          className="flex items-start gap-2 text-sm"
          htmlFor="lot-invoice-reviewed"
        >
          <input
            className="mt-1"
            id="lot-invoice-reviewed"
            type="checkbox"
            {...register("reviewed")}
          />
          Verifiqué el producto, el renglón y los importes contra la factura.
        </label>
        <FieldError message={errors.reviewed?.message} />
      </div>
      <FieldError message={errors.root?.message} />
      <Button disabled={isSubmitting} type="submit">
        {isSubmitting ? "Guardando…" : "Guardar costo facturado"}
      </Button>
    </form>
  );
}

function FieldError({ message }: { message?: string }) {
  return (
    message && (
      <p className="text-destructive text-sm" role="alert">
        {message}
      </p>
    )
  );
}
