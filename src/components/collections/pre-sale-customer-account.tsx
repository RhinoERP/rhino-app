"use client";

import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { downloadPdfFromBase64 } from "@/lib/download-pdf";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { downloadOpenReceivablesPdfAction } from "@/modules/collections/actions/download-open-receivables-pdf.action";
import { getCustomerOpenReceivablesAction } from "@/modules/collections/actions/get-customer-open-receivables.action";
import { getGroupOpenReceivablesAction } from "@/modules/collections/actions/get-group-open-receivables.action";
import {
  summarizeOpenReceivables,
  todayInArgentina,
} from "@/modules/collections/utils/customer-open-receivables";

export function CustomerOpenReceivablesSection({
  orgSlug,
  customerId,
  customerName,
  canReadCollections,
  compact = false,
  groupMode = false,
}: {
  orgSlug: string;
  customerId: string;
  customerName: string;
  canReadCollections: boolean;
  compact?: boolean;
  groupMode?: boolean;
}) {
  const [exporting, setExporting] = useState(false);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["pre-sale-customer-account", orgSlug, customerId, groupMode],
    queryFn: async () =>
      groupMode
        ? getGroupOpenReceivablesAction(orgSlug, customerId)
        : {
            group: null,
            accounts: await getCustomerOpenReceivablesAction(
              orgSlug,
              customerId
            ),
          },
    enabled: Boolean(customerId && canReadCollections),
    retry: false,
    staleTime: 30_000,
  });
  if (!customerId) {
    return null;
  }

  const accounts = data?.accounts ?? [];
  const totals = summarizeOpenReceivables(accounts, todayInArgentina());

  async function downloadPendingInvoices() {
    setExporting(true);
    try {
      const result = await downloadOpenReceivablesPdfAction(
        orgSlug,
        customerId,
        groupMode ? "group" : "customer"
      );
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      downloadPdfFromBase64(result.pdfBase64, result.filename);
    } catch {
      toast.error("No se pudo generar el PDF de facturas pendientes");
    } finally {
      setExporting(false);
    }
  }

  let content: ReactNode;
  if (!canReadCollections) {
    content = (
      <p className="text-muted-foreground text-sm">
        No tenés permiso de lectura de cobranzas para consultar esta cuenta.
      </p>
    );
  } else if (isPending) {
    content = <output>Consultando facturas pendientes...</output>;
  } else if (isError) {
    content = (
      <div className="space-y-2">
        <p role="alert">No se pudo consultar la cuenta corriente.</p>
        <Button onClick={() => refetch()} type="button" variant="outline">
          Reintentar
        </Button>
      </div>
    );
  } else if (accounts.length) {
    content = (
      <>
        {totals.map((total) => (
          <div
            className={cn(
              "grid gap-2 rounded-md border p-3 text-sm",
              compact ? "grid-cols-1" : "grid-cols-3"
            )}
            key={total.currency}
          >
            <div>
              <p className="text-muted-foreground">
                Pendiente ({total.currency})
              </p>
              <p className="font-semibold">
                {formatCurrency(total.total, total.currency)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Vencido</p>
              <p className="font-semibold text-destructive">
                {formatCurrency(total.overdue, total.currency)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">No vencido</p>
              <p className="font-semibold">
                {formatCurrency(total.notOverdue, total.currency)}
              </p>
            </div>
          </div>
        ))}
        <ul className="max-h-64 divide-y overflow-y-auto rounded-md border">
          {accounts.map((account) => (
            <li
              className="flex flex-wrap items-center justify-between gap-1 p-3 text-sm"
              key={account.id}
            >
              <span>
                {groupMode && (
                  <span className="font-medium">{account.customerName} · </span>
                )}
                {account.invoiceNumber ||
                  (account.saleNumber
                    ? `Venta ${account.saleNumber}`
                    : "Comprobante sin número")}
              </span>
              <span className="text-muted-foreground">
                Vence {account.dueDate.slice(0, 10)}
              </span>
              <strong>
                {formatCurrency(account.pendingBalance, account.currency)}
              </strong>
            </li>
          ))}
        </ul>
        <Button
          aria-label={`Exportar facturas pendientes de ${groupMode ? (data?.group?.name ?? customerName) : customerName} en PDF`}
          disabled={exporting}
          onClick={downloadPendingInvoices}
          type="button"
          variant="outline"
        >
          {exporting
            ? "Generando PDF..."
            : "Exportar facturas pendientes (PDF)"}
        </Button>
      </>
    );
  } else {
    content = (
      <p className="text-muted-foreground text-sm">
        No hay facturas pendientes visibles para tu usuario.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {groupMode && data?.group && (
        <p className="font-medium">Grupo: {data.group.name}</p>
      )}
      {content}
    </div>
  );
}

export function PreSaleCustomerAccount({
  orgSlug,
  customerId,
  customerName,
  canReadCollections,
}: {
  orgSlug: string;
  customerId: string;
  customerName: string;
  canReadCollections: boolean;
}) {
  if (!customerId) {
    return null;
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Cuenta corriente del cliente</CardTitle>
          <CardDescription>
            Facturas pendientes visibles para tu usuario. Los saldos a favor no
            se descuentan de estos importes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CustomerOpenReceivablesSection
            canReadCollections={canReadCollections}
            customerId={customerId}
            customerName={customerName}
            orgSlug={orgSlug}
          />
        </CardContent>
      </Card>
      <GroupPreSaleAccount
        canReadCollections={canReadCollections}
        customerId={customerId}
        orgSlug={orgSlug}
      />
    </div>
  );
}

function GroupPreSaleAccount({
  orgSlug,
  customerId,
  canReadCollections,
}: {
  orgSlug: string;
  customerId: string;
  canReadCollections: boolean;
}) {
  const { data, isError, refetch } = useQuery({
    queryKey: ["pre-sale-customer-account", orgSlug, customerId, true],
    queryFn: () => getGroupOpenReceivablesAction(orgSlug, customerId),
    enabled: Boolean(customerId && canReadCollections),
    retry: false,
    staleTime: 30_000,
  });
  if (isError) {
    return (
      <Card>
        <CardContent className="space-y-2 pt-6">
          <p role="alert">No se pudo consultar el grupo del cliente.</p>
          <Button onClick={() => refetch()} type="button" variant="outline">
            Reintentar
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (!data?.group) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Cuenta corriente del grupo: {data.group.name}</CardTitle>
        <CardDescription>
          Facturas pendientes de los integrantes visibles para tu usuario,
          agrupadas por moneda. Los saldos a favor no se descuentan de estos
          importes.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <CustomerOpenReceivablesSection
          canReadCollections={canReadCollections}
          customerId={customerId}
          customerName={data.group.name}
          groupMode
          orgSlug={orgSlug}
        />
      </CardContent>
    </Card>
  );
}
