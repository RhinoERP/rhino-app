"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { CalendarIcon, Loader2Icon } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useTreasuryOperationId } from "@/modules/treasury/hooks/use-treasury-operation-id";
import {
  useChequesRecibidos,
  useCuentasBancarias,
} from "@/modules/treasury/queries/queries.client";
import { treasuryQueryKeys } from "@/modules/treasury/queries/query-keys";
import { BulkSupplierPaymentPreview } from "./bulk-supplier-payment-preview";

type BulkSupplierPaymentDistribution = {
  accountId: string;
  purchaseNumber: number | null;
  invoiceReference?: string;
  dueDate: string;
  totalAmount: number;
  pendingBalance: number;
  appliedAmount: number;
  newBalance: number;
  newStatus: "PENDING" | "PARTIAL" | "PAID";
  exchangeRate: number | null;
};

const formSchema = z.object({
  supplierId: z.string().min(1, "Selecciona un proveedor"),
  totalAmount: z.number().positive("El monto debe ser mayor a cero"),
  currency: z.enum(["ARS", "USD"]),
  exchangeRate: z.string().optional(),
  paymentMethod: z.enum([
    "efectivo",
    "transferencia",
    "cheque",
    "cheque_endosado",
    "e-cheq",
    "tarjeta_de_credito",
    "tarjeta_de_debito",
  ] as const),
  paymentDate: z.date(),
  referenceNumber: z.string().optional(),
  notes: z.string().optional(),
  chequeCuentaBancariaId: z.string().optional(),
  chequeNumero: z.string().optional(),
  chequeFechaEmision: z.string().optional(),
  chequeFechaDebito: z.string().optional(),
  chequeBeneficiario: z.string().optional(),
});

type FormValues = z.infer<typeof formSchema>;

type BulkSupplierPaymentDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  orgId?: string;
  suppliers: Array<{ id: string; name: string }>;
  preselectedSupplierId?: string;
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: this dialog coordinates a multi-step bulk payment flow with rate validation.
export function BulkSupplierPaymentDialog({
  open,
  onOpenChange,
  orgSlug,
  orgId,
  suppliers,
  preselectedSupplierId,
}: BulkSupplierPaymentDialogProps) {
  const [showPreview, setShowPreview] = useState(false);
  const [selectedChecks, setSelectedChecks] = useState<string[]>([]);
  const { getOperationId, resetOperationId } = useTreasuryOperationId();

  const queryClient = useQueryClient();

  const today = new Date().toISOString().split("T")[0] ?? "";

  const { data: cuentasBancarias = [] } = useCuentasBancarias(orgId ?? "", {
    soloActivas: true,
    enabled: open && !!orgId,
  });

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      supplierId: preselectedSupplierId ?? "",
      totalAmount: 0,
      currency: "ARS",
      exchangeRate: "",
      paymentMethod: "efectivo",
      paymentDate: new Date(),
      referenceNumber: "",
      notes: "",
      chequeCuentaBancariaId: "",
      chequeNumero: "",
      chequeFechaEmision: today,
      chequeFechaDebito: today,
      chequeBeneficiario: "",
    },
  });

  const supplierId = form.watch("supplierId");
  const totalAmount = form.watch("totalAmount");
  const paymentMethod = form.watch("paymentMethod");
  const currency = form.watch("currency");
  const showChequeFields =
    paymentMethod === "cheque" || paymentMethod === "e-cheq";

  const isEndorsement = paymentMethod === "cheque_endosado";
  const { data: receivedChecks = [] } = useChequesRecibidos(
    orgId ?? "",
    "EN_CARTERA",
    {
      enabled: open && isEndorsement && !!orgId,
    }
  );
  const selectCheck = (id: string, selected: boolean) => {
    const next = selected
      ? [...selectedChecks, id]
      : selectedChecks.filter((checkId) => checkId !== id);
    setSelectedChecks(next);
    form.setValue(
      "totalAmount",
      receivedChecks
        .filter((check) => next.includes(check.id))
        .reduce((sum, check) => sum + Number(check.importe), 0),
      { shouldValidate: true }
    );
    resetOperationId();
  };

  const selectedSupplierName =
    suppliers.find((s) => s.id === supplierId)?.name ?? "";

  // Reset preselected supplier when dialog opens
  useEffect(() => {
    if (open && preselectedSupplierId) {
      form.setValue("supplierId", preselectedSupplierId);
    }
  }, [open, preselectedSupplierId, form]);

  // Fetch available supplier credit
  const { data: creditBalance } = useQuery<number>({
    queryKey: ["supplier-credit-balance", orgSlug, supplierId],
    queryFn: async () => {
      if (!supplierId) {
        return 0;
      }

      const response = await fetch(
        `/api/purchases/supplier-credit-balance?orgSlug=${orgSlug}&supplierId=${supplierId}`
      );

      if (!response.ok) {
        return 0;
      }

      const data = await response.json();
      return data.balance ?? 0;
    },
    enabled: Boolean(supplierId),
  });

  // Fetch distribution preview
  const { data: preview, isLoading: isLoadingPreview } = useQuery<
    BulkSupplierPaymentDistribution[]
  >({
    queryKey: [
      "bulk-supplier-payment-preview",
      orgSlug,
      supplierId,
      totalAmount,
      currency,
    ],
    queryFn: async () => {
      if (!supplierId || totalAmount <= 0) {
        return [];
      }

      const response = await fetch(
        `/api/purchases/bulk-payment-preview?orgSlug=${orgSlug}&supplierId=${supplierId}&totalAmount=${totalAmount}&currency=${currency}`
      );

      if (!response.ok) {
        throw new Error("Error al calcular distribución");
      }

      return response.json();
    },
    enabled: Boolean(supplierId && totalAmount > 0),
  });

  const usdPreviewRates =
    currency === "USD" && preview
      ? preview.map((item) => item.exchangeRate)
      : [];
  const missingInvoiceRate = usdPreviewRates.some((rate) => rate == null);
  const ratesDiffer = new Set(usdPreviewRates).size > 1;
  const bulkRateBlocked =
    currency === "USD" && (missingInvoiceRate || ratesDiffer);
  const uniformRate =
    currency === "USD" && !bulkRateBlocked && usdPreviewRates.length > 0
      ? (usdPreviewRates[0] ?? null)
      : null;

  useEffect(() => {
    if (currency === "USD" && uniformRate != null) {
      form.setValue("exchangeRate", String(uniformRate));
    }
  }, [currency, uniformRate, form]);

  let rateDescription: string;
  let rateDescriptionWarning = false;
  if (missingInvoiceRate) {
    rateDescription =
      "Hay deudas sin factura de compra registrada con cotización. Registrá la factura antes de pagar o pagá por factura.";
    rateDescriptionWarning = true;
  } else if (ratesDiffer) {
    rateDescription =
      "Las facturas tienen cotizaciones distintas. Pagá por factura.";
    rateDescriptionWarning = true;
  } else {
    rateDescription = "Cotización fijada por las facturas de compra.";
  }

  const mutation = useMutation({
    mutationFn: async (values: FormValues) => {
      const input = {
        orgSlug,
        supplierId: values.supplierId,
        totalAmount: values.totalAmount,
        currency: values.currency,
        exchangeRate:
          values.currency === "USD" ? Number(values.exchangeRate) : null,
        paymentMethod: values.paymentMethod,
        paymentDate: format(values.paymentDate, "yyyy-MM-dd"),
        referenceNumber: values.referenceNumber,
        notes: values.notes,
        operationId: getOperationId(),
        ...(isEndorsement
          ? {
              receivedCheckIds: selectedChecks,
              accounts: (preview ?? []).map((entry) => ({
                accountId: entry.accountId,
                pendingBalance: entry.pendingBalance.toFixed(4),
              })),
            }
          : {}),
      };

      const response = await fetch("/api/purchases/bulk-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message ?? "Error al procesar el pago");
      }

      return response.json();
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["payables"] });
      queryClient.invalidateQueries({ queryKey: ["collections"] });
      queryClient.invalidateQueries({ queryKey: ["purchases"] });
      queryClient.invalidateQueries({ queryKey: ["accounts-payable"] });
      queryClient.invalidateQueries({ queryKey: ["supplier-credit-balance"] });

      const creditMessage =
        result.creditBalance > 0
          ? ` Se generó un crédito con el proveedor de $${result.creditBalance.toFixed(2)}.`
          : "";

      toast.success(
        `Pago masivo procesado exitosamente. ${result.affectedAccounts} órdenes de compra actualizadas.${creditMessage}`
      );

      onOpenChange(false);
      form.reset();
      setShowPreview(false);
      setSelectedChecks([]);
      resetOperationId();
      queryClient.invalidateQueries({
        queryKey: treasuryQueryKeys
          .chequesRecibidos(orgId ?? "", "EN_CARTERA")
          .slice(0, 3),
      });
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : "Error al procesar el pago"
      );
    },
  });

  const handleSubmit = (values: FormValues) => {
    if (!showPreview) {
      setShowPreview(true);
      return;
    }
    mutation.mutate(values);
  };

  const getButtonText = () => {
    if (mutation.isPending) {
      return (
        <>
          <Loader2Icon className="mr-2 size-4 animate-spin" />
          Procesando...
        </>
      );
    }
    return showPreview ? "Confirmar Pago" : "Ver Distribución";
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Pago Masivo a Proveedor</DialogTitle>
          <DialogDescription>
            Registra un pago que se distribuirá automáticamente entre las
            órdenes de compra pendientes del proveedor (primero las más
            antiguas).
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit(handleSubmit)}
          >
            {showPreview ? (
              <div className="space-y-4">
                <div className="space-y-2 rounded-lg border p-4">
                  <h3 className="font-semibold">
                    Vista Previa de Distribución
                  </h3>
                  <p className="text-muted-foreground text-sm">
                    El monto se aplicará a las siguientes órdenes de compra en
                    orden de vencimiento:
                  </p>
                </div>

                <BulkSupplierPaymentPreview
                  isLoading={isLoadingPreview}
                  preview={preview}
                  totalAmount={totalAmount}
                />
              </div>
            ) : (
              <>
                <FormField
                  control={form.control}
                  name="supplierId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Proveedor</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Selecciona un proveedor" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {suppliers.map((supplier) => (
                            <SelectItem key={supplier.id} value={supplier.id}>
                              {supplier.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {supplierId &&
                  creditBalance !== undefined &&
                  creditBalance > 0 && (
                    <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
                      <p className="font-medium text-blue-900 text-sm">
                        Crédito disponible con este proveedor:{" "}
                        <span className="font-bold">
                          ${creditBalance.toFixed(2)}
                        </span>
                      </p>
                      <p className="mt-1 text-blue-700 text-xs">
                        Este crédito puede aplicarse a futuras compras
                      </p>
                    </div>
                  )}

                <FormField
                  control={form.control}
                  name="currency"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Moneda</FormLabel>
                      <Select
                        disabled={isEndorsement}
                        onValueChange={field.onChange}
                        value={field.value}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="ARS">Pesos (ARS)</SelectItem>
                          <SelectItem value="USD">Dólares (USD)</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormDescription>
                        El lote se aplica solo a deudas de esta moneda.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {currency === "USD" && (
                  <FormField
                    control={form.control}
                    name="exchangeRate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Tipo de cambio (USD→ARS)</FormLabel>
                        <FormControl>
                          <Input
                            className="bg-muted"
                            placeholder="Se carga desde las facturas"
                            readOnly
                            step="any"
                            type="number"
                            {...field}
                          />
                        </FormControl>
                        <FormDescription
                          className={
                            rateDescriptionWarning
                              ? "text-amber-600"
                              : undefined
                          }
                        >
                          {rateDescription}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                <FormField
                  control={form.control}
                  name="totalAmount"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Monto Total Pagado</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="0.00"
                          readOnly={isEndorsement}
                          step="0.01"
                          type="number"
                          {...field}
                          onChange={(e) => {
                            const value = e.target.value
                              ? Number.parseFloat(e.target.value)
                              : 0;
                            field.onChange(value);
                          }}
                          value={field.value || ""}
                        />
                      </FormControl>
                      <FormDescription>
                        Monto total que se distribuirá entre las órdenes de
                        compra pendientes
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="paymentMethod"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Método de Pago</FormLabel>
                      <Select
                        onValueChange={(method) => {
                          field.onChange(method);
                          setSelectedChecks([]);
                          resetOperationId();
                          if (method === "cheque_endosado") {
                            form.setValue("currency", "ARS");
                            form.setValue("totalAmount", 0);
                          }
                        }}
                        value={field.value}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="efectivo">Efectivo</SelectItem>
                          <SelectItem value="transferencia">
                            Transferencia
                          </SelectItem>
                          <SelectItem disabled value="cheque">
                            Cheque (usar pago individual)
                          </SelectItem>
                          <SelectItem disabled value="e-cheq">
                            E-Cheq (usar pago individual)
                          </SelectItem>
                          <SelectItem value="cheque_endosado">
                            Cheque endosado
                          </SelectItem>
                          <SelectItem value="tarjeta_de_credito">
                            Tarjeta de Crédito
                          </SelectItem>
                          <SelectItem value="tarjeta_de_debito">
                            Tarjeta de Débito
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {isEndorsement && (
                  <div className="space-y-2 rounded-md border p-3">
                    <p className="font-medium text-sm">Cheques en cartera</p>
                    <p className="text-muted-foreground text-xs">
                      Seleccioná los cheques que se entregarán al proveedor. Su
                      importe se distribuye entre facturas en pesos.
                    </p>
                    {receivedChecks.length === 0 && (
                      <p className="text-muted-foreground text-sm">
                        No hay cheques disponibles.
                      </p>
                    )}
                    <div className="max-h-56 space-y-2 overflow-y-auto">
                      {receivedChecks.map((check) => (
                        <label
                          className="flex cursor-pointer items-center gap-3 rounded-md border p-2 text-sm"
                          htmlFor={`endorsement-check-${check.id}`}
                          key={check.id}
                        >
                          <Checkbox
                            checked={selectedChecks.includes(check.id)}
                            id={`endorsement-check-${check.id}`}
                            onCheckedChange={(checked) =>
                              selectCheck(check.id, checked === true)
                            }
                          />
                          <span className="flex-1">
                            Cheque {check.numero_cheque} · {check.banco_emisor}
                            <span className="block text-muted-foreground text-xs">
                              {check.origin_customer_name ??
                                "Cliente sin identificar"}{" "}
                              · {check.librador ?? "Librador sin identificar"}
                            </span>
                          </span>
                          <span className="font-medium">
                            {formatCurrency(Number(check.importe), "ARS")}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {/* Datos del cheque propio — solo para cheque/e-cheq */}
                {showChequeFields && (
                  <div className="space-y-3 rounded-md border p-3">
                    <p className="font-medium text-sm">
                      Datos del cheque propio
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <FormField
                        control={form.control}
                        name="chequeNumero"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>N° de cheque</FormLabel>
                            <FormControl>
                              <Input placeholder="00001234" {...field} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="chequeBeneficiario"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Beneficiario</FormLabel>
                            <FormControl>
                              <Input
                                placeholder={selectedSupplierName}
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="chequeFechaEmision"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Fecha emisión</FormLabel>
                            <FormControl>
                              <Input type="date" {...field} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="chequeFechaDebito"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Fecha débito/vencimiento</FormLabel>
                            <FormControl>
                              <Input type="date" {...field} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                    <FormField
                      control={form.control}
                      name="chequeCuentaBancariaId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Cuenta bancaria propia</FormLabel>
                          <Select
                            onValueChange={field.onChange}
                            value={field.value}
                          >
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue placeholder="Selecciona una cuenta" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {cuentasBancarias.map((c) => (
                                <SelectItem key={c.id} value={c.id}>
                                  {c.nombre} — {c.banco}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                )}

                <FormField
                  control={form.control}
                  name="paymentDate"
                  render={({ field }) => (
                    <FormItem className="flex flex-col">
                      <FormLabel>Fecha de Pago</FormLabel>
                      <Popover>
                        <PopoverTrigger asChild>
                          <FormControl>
                            <Button
                              className={cn(
                                "pl-3 text-left font-normal",
                                !field.value && "text-muted-foreground"
                              )}
                              variant="outline"
                            >
                              {field.value ? (
                                format(field.value, "PPP", { locale: es })
                              ) : (
                                <span>Selecciona una fecha</span>
                              )}
                              <CalendarIcon className="ml-auto size-4 opacity-50" />
                            </Button>
                          </FormControl>
                        </PopoverTrigger>
                        <PopoverContent align="start" className="w-auto p-0">
                          <Calendar
                            disabled={(date) =>
                              date > new Date() || date < new Date("1900-01-01")
                            }
                            initialFocus
                            locale={es}
                            mode="single"
                            onSelect={field.onChange}
                            selected={field.value}
                          />
                        </PopoverContent>
                      </Popover>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="referenceNumber"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Número de Referencia (Opcional)</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Ej: Transferencia #1234"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="notes"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Notas (Opcional)</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Notas adicionales sobre el pago"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </>
            )}

            <div className="flex justify-end gap-2">
              {showPreview && (
                <Button
                  disabled={mutation.isPending}
                  onClick={() => setShowPreview(false)}
                  type="button"
                  variant="outline"
                >
                  Volver
                </Button>
              )}
              <Button
                disabled={mutation.isPending}
                onClick={() => {
                  onOpenChange(false);
                  form.reset();
                  setSelectedChecks([]);
                  resetOperationId();
                  setShowPreview(false);
                }}
                type="button"
                variant="outline"
              >
                Cancelar
              </Button>
              <Button
                disabled={
                  mutation.isPending ||
                  (showPreview && (!preview || preview.length === 0)) ||
                  (showPreview && bulkRateBlocked)
                }
                type="submit"
              >
                {getButtonText()}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
