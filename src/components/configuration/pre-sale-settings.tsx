"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { CheckIcon, DatabaseIcon, FileTextIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { getOrganizationSettings } from "@/modules/organizations/actions/get-organization-settings.action";
import { updateOrganizationSettings } from "@/modules/organizations/actions/update-organization-settings.action";
import { INVOICE_TYPE_OPTIONS } from "@/modules/sales/invoice-type-utils";
import type { InvoiceType } from "@/modules/sales/types";
import { useTaxes } from "@/modules/taxes/hooks/use-taxes";

const paymentMethods = [
  { value: "efectivo", label: "Efectivo" },
  { value: "tarjeta_de_credito", label: "Tarjeta de crédito" },
  { value: "tarjeta_de_debito", label: "Tarjeta de débito" },
  { value: "transferencia", label: "Transferencia" },
  { value: "qr", label: "QR" },
  { value: "cheque", label: "Cheque" },
  { value: "deposito", label: "Depósito" },
  { value: "e-cheq", label: "E-Cheq" },
] as const;

const invoiceTypes: { value: InvoiceType; label: string }[] =
  INVOICE_TYPE_OPTIONS;

const formSchema = z
  .object({
    allow_preventa_arca_invoicing: z.boolean(),
    commercial_sale_review_enabled: z.boolean(),
    seller_offline_snapshot_enabled: z.boolean(),
    seller_offline_snapshot_ttl_hours: z.number().int().min(1).max(168),
    seller_offline_purge_after_hours: z.number().int().min(1).max(720),
    sales_default_tax_ids: z.array(z.string().uuid()),
    sales_enabled_payment_methods: z.array(
      z.enum([
        "efectivo",
        "tarjeta_de_credito",
        "tarjeta_de_debito",
        "transferencia",
        "qr",
        "cheque",
        "deposito",
        "e-cheq",
      ])
    ),
    sales_default_payment_method: z.enum([
      "efectivo",
      "tarjeta_de_credito",
      "tarjeta_de_debito",
      "transferencia",
      "qr",
      "cheque",
      "deposito",
      "e-cheq",
    ]),
    sales_default_invoice_type: z.enum([
      "NOTA_DE_VENTA",
      "FACTURA_A",
      "FACTURA_A_RETENCION",
      "FACTURA_B",
      "FACTURA_C",
      "FACTURA_E",
    ]),
  })
  .refine(
    (values) =>
      values.seller_offline_purge_after_hours >=
      values.seller_offline_snapshot_ttl_hours,
    {
      message: "La purga no puede ocurrir antes del vencimiento del snapshot",
      path: ["seller_offline_purge_after_hours"],
    }
  );

type FormValues = z.infer<typeof formSchema>;

type PreSaleSettingsProps = {
  orgSlug: string;
};

export function PreSaleSettings({ orgSlug }: PreSaleSettingsProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const queryClient = useQueryClient();
  const { data: taxes = [] } = useTaxes(orgSlug);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      allow_preventa_arca_invoicing: false,
      commercial_sale_review_enabled: false,
      seller_offline_snapshot_enabled: false,
      seller_offline_snapshot_ttl_hours: 12,
      seller_offline_purge_after_hours: 72,
      sales_default_tax_ids: [],
      sales_enabled_payment_methods: [],
      sales_default_payment_method: "efectivo",
      sales_default_invoice_type: "NOTA_DE_VENTA",
    },
  });

  const enabledMethods = form.watch("sales_enabled_payment_methods");
  const defaultMethod = form.watch("sales_default_payment_method");

  useEffect(() => {
    getOrganizationSettings(orgSlug).then((result) => {
      if (result.success && result.data) {
        form.reset({
          allow_preventa_arca_invoicing:
            result.data.allow_preventa_arca_invoicing ?? false,
          commercial_sale_review_enabled:
            result.data.commercial_sale_review_enabled ?? false,
          seller_offline_snapshot_enabled:
            result.data.seller_offline_snapshot_enabled ?? false,
          seller_offline_snapshot_ttl_hours:
            result.data.seller_offline_snapshot_ttl_hours ?? 12,
          seller_offline_purge_after_hours:
            result.data.seller_offline_purge_after_hours ?? 72,
          sales_default_tax_ids: result.data.sales_default_tax_ids ?? [],
          sales_enabled_payment_methods:
            result.data.sales_enabled_payment_methods ?? [],
          sales_default_payment_method:
            result.data.sales_default_payment_method ?? "efectivo",
          sales_default_invoice_type:
            result.data.sales_default_invoice_type ?? "NOTA_DE_VENTA",
        });
      }
      setIsLoading(false);
    });
  }, [orgSlug, form]);

  useEffect(() => {
    if (enabledMethods.length === 0 || enabledMethods.includes(defaultMethod)) {
      return;
    }
    form.setValue("sales_default_payment_method", enabledMethods[0], {
      shouldDirty: true,
    });
  }, [defaultMethod, enabledMethods, form]);

  const enabledMethodOptions = useMemo(() => {
    if (enabledMethods.length === 0) {
      return paymentMethods;
    }
    return paymentMethods.filter((method) =>
      enabledMethods.includes(method.value)
    );
  }, [enabledMethods]);

  async function onSubmit(values: FormValues) {
    setIsSaving(true);
    const result = await updateOrganizationSettings(orgSlug, values);
    setIsSaving(false);

    if (result.success) {
      queryClient.invalidateQueries({ queryKey: ["org", orgSlug, "settings"] });
      toast.success("Configuración de preventa guardada");
      return;
    }

    toast.error(result.error ?? "No se pudo guardar");
  }

  if (isLoading) {
    return <div className="h-32 animate-pulse rounded-md bg-muted" />;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <FileTextIcon className="size-5" />
          Preventa
        </CardTitle>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form className="space-y-6" onSubmit={form.handleSubmit(onSubmit)}>
            <FormField
              control={form.control}
              name="commercial_sale_review_enabled"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between gap-4 rounded-lg border p-4">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <FormLabel>Revisión comercial antes del despacho</FormLabel>
                    <FormDescription>
                      Las ventas confirmadas deberán ser aprobadas por un
                      usuario con el permiso de revisión comercial antes de
                      despacharse. Asignale también lectura de todas las
                      cobranzas a ese rol.
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      className="shrink-0"
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="allow_preventa_arca_invoicing"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                  <div className="space-y-0.5">
                    <FormLabel>
                      Facturar preventas antes de confirmarlas
                    </FormLabel>
                    <FormDescription>
                      Permite emitir una factura fiscal ARCA normal desde el
                      detalle de una preventa. No descuenta stock y genera la
                      cuenta por cobrar al autorizarse.
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            <div className="space-y-4 rounded-lg border p-4">
              <div className="flex items-start gap-3">
                <DatabaseIcon className="mt-0.5 size-5 text-primary" />
                <div>
                  <p className="font-medium">
                    Datos para trabajar sin conexion
                  </p>
                  <p className="text-muted-foreground text-sm">
                    Habilita la descarga controlada de clientes, productos y
                    configuracion comercial para vendedores de esta
                    organizacion.
                  </p>
                </div>
              </div>

              <FormField
                control={form.control}
                name="seller_offline_snapshot_enabled"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between gap-4 rounded-lg bg-muted/40 p-4">
                    <div className="space-y-0.5">
                      <FormLabel>Habilitar snapshot offline</FormLabel>
                      <FormDescription>
                        La descarga sigue requiriendo sesion y permisos de
                        ventas. Las preventas se sincronizan como borradores y
                        se revalidan en el servidor cuando vuelve la conexion.
                      </FormDescription>
                    </div>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />

              <div className="grid gap-4 md:grid-cols-2">
                <FormField
                  control={form.control}
                  name="seller_offline_snapshot_ttl_hours"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Vigencia del snapshot</FormLabel>
                      <FormControl>
                        <Input
                          max={168}
                          min={1}
                          type="number"
                          {...field}
                          onChange={(event) =>
                            field.onChange(event.target.valueAsNumber)
                          }
                        />
                      </FormControl>
                      <FormDescription>Horas antes de vencer.</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="seller_offline_purge_after_hours"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Purga por inactividad</FormLabel>
                      <FormControl>
                        <Input
                          max={720}
                          min={1}
                          type="number"
                          {...field}
                          onChange={(event) =>
                            field.onChange(event.target.valueAsNumber)
                          }
                        />
                      </FormControl>
                      <FormDescription>
                        Horas sin actividad antes de eliminar los datos al
                        reabrir la PWA.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>

            <FormField
              control={form.control}
              name="sales_default_tax_ids"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Impuestos predeterminados</FormLabel>
                  <div className="grid gap-2 md:grid-cols-2">
                    {taxes.map((tax) => {
                      const selected = field.value.includes(tax.id);
                      return (
                        <button
                          className={cn(
                            "flex items-center justify-between rounded-md border px-3 py-2 text-left text-sm",
                            selected
                              ? "border-primary bg-primary/5"
                              : "hover:bg-muted/40"
                          )}
                          key={tax.id}
                          onClick={(event) => {
                            event.preventDefault();
                            field.onChange(
                              selected
                                ? field.value.filter((id) => id !== tax.id)
                                : [...field.value, tax.id]
                            );
                          }}
                          type="button"
                        >
                          <span>
                            {tax.name} ({tax.rate}%)
                          </span>
                          {selected ? (
                            <CheckIcon className="size-4 text-primary" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                  <FormDescription>
                    Se aplican por defecto al crear una preventa.
                  </FormDescription>
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="sales_enabled_payment_methods"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Métodos de pago habilitados</FormLabel>
                  <div className="grid gap-2 md:grid-cols-2">
                    {paymentMethods.map((method) => {
                      const selected = field.value.includes(method.value);
                      return (
                        <button
                          className={cn(
                            "flex items-center justify-between rounded-md border px-3 py-2 text-left text-sm",
                            selected
                              ? "border-primary bg-primary/5"
                              : "hover:bg-muted/40"
                          )}
                          key={method.value}
                          onClick={(event) => {
                            event.preventDefault();
                            field.onChange(
                              selected
                                ? field.value.filter(
                                    (id) => id !== method.value
                                  )
                                : [...field.value, method.value]
                            );
                          }}
                          type="button"
                        >
                          <span>{method.label}</span>
                          {selected ? (
                            <CheckIcon className="size-4 text-primary" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                  <FormDescription>
                    Define qué métodos querés habilitar para preventas.
                  </FormDescription>
                </FormItem>
              )}
            />

            <div className="grid gap-4 md:grid-cols-2">
              <FormField
                control={form.control}
                name="sales_default_payment_method"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Método de pago predeterminado</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Selecciona método" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {enabledMethodOptions.map((method) => (
                          <SelectItem key={method.value} value={method.value}>
                            {method.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="sales_default_invoice_type"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Tipo de comprobante predeterminado</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Selecciona tipo" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {invoiceTypes.map((invoice) => (
                          <SelectItem key={invoice.value} value={invoice.value}>
                            {invoice.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="flex justify-end">
              <Button disabled={isSaving} type="submit">
                {isSaving ? "Guardando..." : "Guardar"}
              </Button>
            </div>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
