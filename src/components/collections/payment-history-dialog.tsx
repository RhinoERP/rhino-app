"use client";

import {
  ClockClockwiseIcon,
  DownloadSimpleIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { AsientoModal } from "@/components/accounting/asiento-modal";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { downloadPdfFromBase64 } from "@/lib/download-pdf";
import { formatCurrency, formatDateOnly } from "@/lib/format";
import type { AnyEvento } from "@/modules/accounting/types";
import {
  type DeletePaymentInput,
  deletePaymentAction,
} from "@/modules/collections/actions/delete-payment.action";
import { downloadReceiptAction } from "@/modules/collections/actions/download-receipt.action";
import {
  getPaymentHistoryAction,
  type PaymentHistoryEntry,
} from "@/modules/collections/actions/get-payment-history.action";
import {
  markPaymentAccountingJournalAction,
  preparePaymentAccountingAction,
} from "@/modules/collections/actions/register-payment.action";
import { getWithholdingCertificateUrlAction } from "@/modules/collections/actions/withholding-certificate.action";
import { isCheckPaymentMethod } from "@/modules/collections/utils/check-payment-method";
import {
  withholdingLabel,
  withholdingTotal,
} from "@/modules/collections/utils/withholdings";
import { RegisterPaymentDialog } from "./register-payment-dialog";

type PaymentHistoryDialogProps = {
  trigger?: React.ReactNode;
  counterpartyName: string;
  counterpartyId: string;
  dueDate?: string | null;
  pendingBalance?: number;
  orgSlug: string;
  orgId?: string;
  accountId: string;
  type: "receivable" | "payable";
  totalAmount: number;
  currency?: string;
};

function PaymentMethodLabel({ payment }: { payment: PaymentHistoryEntry }) {
  let method: string = payment.payment_method;
  if (payment.amount === 0 && payment.withholdings?.length) {
    method = "Retenciones";
  } else if (payment.endorsedChecks?.length) {
    method = "Cheque endosado";
  }
  return (
    <p>
      {payment.cancelled && (
        <span className="font-medium text-destructive">Anulado · </span>
      )}
      Método: <span className="font-medium">{method}</span>
    </p>
  );
}

function canModifyPayment(payment: PaymentHistoryEntry) {
  return !(payment.cancelled || isCheckPaymentMethod(payment.payment_method));
}

function PaymentWithholdingDetails({
  payment,
  currency,
  orgSlug,
  onError,
}: {
  payment: PaymentHistoryEntry;
  currency: string;
  orgSlug: string;
  onError: (message: string) => void;
}) {
  const items = payment.withholdings ?? [];
  if (!items.length) {
    return null;
  }
  return (
    <>
      {items.map((item, index) => (
        <p key={item.id ?? `${item.type}-${index}`}>
          {withholdingLabel(item.type)}: {formatCurrency(item.amount, currency)}
          {item.certificateNumber ? ` · Cert. ${item.certificateNumber}` : ""}
          {item.certificateStoragePath && (
            <Button
              onClick={async () => {
                const result = await getWithholdingCertificateUrlAction(
                  orgSlug,
                  payment.id,
                  index
                );
                if (result.success) {
                  window.location.assign(result.url);
                } else {
                  onError(result.error);
                }
              }}
              size="sm"
              type="button"
              variant="link"
            >
              Ver comprobante
            </Button>
          )}
        </p>
      ))}
      <p className="font-medium">
        Total aplicado:{" "}
        {formatCurrency(payment.amount + withholdingTotal(items), currency)}
      </p>
    </>
  );
}

function PaymentAmountLabel({
  payment,
  currency,
}: {
  payment: PaymentHistoryEntry;
  currency: string;
}) {
  return (
    <div>
      <p className="font-semibold">
        {formatCurrency(payment.amount, currency)}
      </p>
      {payment.currency === "USD" &&
      payment.amount_ars !== null &&
      payment.amount_ars !== undefined ? (
        <p className="text-muted-foreground text-xs">
          {formatCurrency(payment.amount_ars, "ARS")}
          {payment.exchange_rate
            ? ` (TC ${payment.exchange_rate.toFixed(2)})`
            : ""}
        </p>
      ) : null}
    </div>
  );
}

export function PaymentHistoryDialog({
  trigger,
  counterpartyName,
  counterpartyId,
  dueDate,
  pendingBalance,
  orgSlug,
  orgId,
  accountId,
  type,
  totalAmount,
  currency = "ARS",
}: PaymentHistoryDialogProps) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [payments, setPayments] = useState<PaymentHistoryEntry[] | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [paymentToDelete, setPaymentToDelete] =
    useState<PaymentHistoryEntry | null>(null);
  const [accountingEvent, setAccountingEvent] = useState<AnyEvento | null>(
    null
  );
  const [loadingAccountingId, setLoadingAccountingId] = useState<string | null>(
    null
  );
  const reviewAccounting = async (payment: PaymentHistoryEntry) => {
    setLoadingAccountingId(payment.id);
    try {
      const result = await preparePaymentAccountingAction({
        orgSlug,
        type,
        paymentId: payment.id,
      });
      if (!result.success) {
        toast.error(result.error);
      } else if (result.event) {
        setAccountingEvent(result.event);
      } else {
        toast.success("Asiento vinculado");
        setPayments(null);
      }
    } finally {
      setLoadingAccountingId(null);
    }
  };
  const [isDeleting, setIsDeleting] = useState(false);
  const [downloadingReceiptId, setDownloadingReceiptId] = useState<
    string | null
  >(null);

  const empty = useMemo(() => !payments || payments.length === 0, [payments]);
  const hasBlockingState = isPending || error || empty;
  const canShowList = !hasBlockingState;

  useEffect(() => {
    if (!open || payments) {
      return;
    }

    startTransition(async () => {
      const result = await getPaymentHistoryAction({
        orgSlug,
        orgId,
        accountId,
        type,
      });

      if (!result.success) {
        setError(result.error ?? "No se pudo obtener el historial");
        return;
      }

      setPayments(result.data ?? []);
    });
  }, [accountId, open, orgId, orgSlug, payments, type]);

  const reset = () => {
    setOpen(false);
    setError(null);
    setPayments(null);
  };

  const handleDeleteClick = (payment: PaymentHistoryEntry) => {
    setPaymentToDelete(payment);
    setDeleteDialogOpen(true);
  };

  const handleReceiptClick = async (payment: PaymentHistoryEntry) => {
    setDownloadingReceiptId(payment.id);

    try {
      const result = await downloadReceiptAction(orgSlug, payment.id);

      if (!result.success) {
        toast.error(result.error ?? "No se pudo descargar el recibo");
        return;
      }

      downloadPdfFromBase64(result.pdfBase64, result.filename);
      toast.success("Recibo descargado correctamente");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo descargar el recibo"
      );
    } finally {
      setDownloadingReceiptId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!paymentToDelete) {
      return;
    }

    setIsDeleting(true);

    try {
      const input: DeletePaymentInput = {
        orgSlug,
        paymentId: paymentToDelete.id,
        accountId,
        type,
      };

      const result = await deletePaymentAction(input);

      if (!result.success) {
        toast.error(result.error ?? "No se pudo eliminar el pago");
        return;
      }

      toast.success("Pago eliminado correctamente");
      setDeleteDialogOpen(false);
      setPaymentToDelete(null);
      setError(null);
      setPayments(null);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Error inesperado al eliminar el pago"
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      {accountingEvent && (
        <AsientoModal
          eventoPayload={accountingEvent}
          mode="gate"
          onCancel={() => setAccountingEvent(null)}
          onConfirm={async (journalEntryId) => {
            const result = await markPaymentAccountingJournalAction({
              orgSlug,
              type,
              paymentId: accountingEvent.referenciaId,
              journalEntryId,
            });
            if (!result.success) {
              toast.error(result.error);
            }
            setAccountingEvent(null);
            setPayments(null);
          }}
          open
          persistAs="formal"
        />
      )}
      <Dialog onOpenChange={setOpen} open={open && !accountingEvent}>
        <DialogTrigger asChild>
          {trigger ?? (
            <Button size="sm" variant="outline">
              Ver historial
            </Button>
          )}
        </DialogTrigger>
        <DialogContent onCloseAutoFocus={reset}>
          <DialogHeader>
            <DialogTitle>Historial de transacciones</DialogTitle>
            <DialogDescription>{counterpartyName}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-sm">
            {dueDate ? (
              <p>
                Vence: <span className="font-medium">{dueDate}</span>
              </p>
            ) : null}
            {pendingBalance !== undefined ? (
              <p>
                Saldo pendiente:{" "}
                <span className="font-medium">
                  {formatCurrency(pendingBalance, currency)}
                </span>
              </p>
            ) : null}
          </div>
          <Separator />
          {isPending && (
            <div className="flex flex-col items-center gap-2 py-6 text-center text-muted-foreground">
              <ClockClockwiseIcon
                className="h-5 w-5 animate-spin"
                weight="duotone"
              />
              <p className="text-sm">Cargando historial...</p>
            </div>
          )}
          {!isPending && error && (
            <div className="flex flex-col items-center gap-2 py-6 text-center text-destructive">
              <p className="text-sm">No se pudo obtener el historial.</p>
              <p className="text-xs">{error}</p>
              <Button
                onClick={() => {
                  setError(null);
                  setPayments(null);
                  setOpen(true);
                }}
                size="sm"
                variant="outline"
              >
                Reintentar
              </Button>
            </div>
          )}
          {!(isPending || error) && empty && (
            <div className="flex flex-col items-center gap-2 py-6 text-center text-muted-foreground">
              <ClockClockwiseIcon className="h-5 w-5" weight="duotone" />
              <p className="text-sm">Sin pagos registrados aún.</p>
              <p className="text-xs">
                Los pagos aparecerán aquí cuando los registres.
              </p>
            </div>
          )}
          {canShowList && (
            <div className="space-y-3">
              {payments?.map((payment) => (
                <div
                  className="rounded-md border p-3 text-sm leading-relaxed"
                  key={payment.id}
                >
                  <div className="flex items-center justify-between gap-4">
                    <PaymentAmountLabel currency={currency} payment={payment} />
                    <p className="text-muted-foreground text-xs">
                      {formatDateOnly(payment.payment_date)}
                    </p>
                    <div className="flex items-center gap-2">
                      {payment.accountingPending && (
                        <Button
                          disabled={loadingAccountingId === payment.id}
                          onClick={() => reviewAccounting(payment)}
                          size="sm"
                          variant="outline"
                        >
                          Contabilizar
                        </Button>
                      )}
                      {type === "receivable" ? (
                        <Button
                          className="px-4"
                          disabled={downloadingReceiptId === payment.id}
                          onClick={() => handleReceiptClick(payment)}
                          size="sm"
                          variant="outline"
                        >
                          {downloadingReceiptId === payment.id ? (
                            <Spinner className="size-4" />
                          ) : (
                            <DownloadSimpleIcon className="h-4 w-4" />
                          )}
                          Recibo
                        </Button>
                      ) : null}
                      {canModifyPayment(payment) ? (
                        <>
                          <RegisterPaymentDialog
                            accountId={accountId}
                            counterpartyId={counterpartyId}
                            counterpartyName={counterpartyName}
                            currency={currency}
                            dueDate={dueDate}
                            existingPayment={payment}
                            onCompleted={() => {
                              setError(null);
                              setPayments(null);
                            }}
                            orgId={orgId}
                            orgSlug={orgSlug}
                            pendingBalance={pendingBalance ?? 0}
                            totalAmount={totalAmount}
                            trigger={
                              <Button
                                className="px-4"
                                size="sm"
                                variant="outline"
                              >
                                Editar
                              </Button>
                            }
                            type={type}
                          />
                          <Button
                            className="px-4"
                            onClick={() => handleDeleteClick(payment)}
                            size="sm"
                            variant="outline"
                          >
                            <TrashIcon className="h-4 w-4" />
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-1 text-muted-foreground text-xs">
                    <PaymentMethodLabel payment={payment} />
                    <PaymentWithholdingDetails
                      currency={currency}
                      onError={setError}
                      orgSlug={orgSlug}
                      payment={payment}
                    />
                    {payment.endorsedChecks?.map((check) => (
                      <p key={check.id}>
                        Cheque {check.numero_cheque} ·{" "}
                        {check.origin_customer_name ??
                          "Cliente sin identificar"}{" "}
                        ·{" "}
                        {formatCurrency(
                          Number(
                            check.endorsement_allocated_amount ?? check.importe
                          ),
                          "ARS"
                        )}
                        {check.endorsement_reversal_reason &&
                          ` · ${check.endorsement_reversal_reason === "DEVUELTO" ? "Devuelto" : "Rechazado"}`}
                      </p>
                    ))}
                    {payment.reference_number ? (
                      <p>
                        Referencia:{" "}
                        <span className="font-medium">
                          {payment.reference_number}
                        </span>
                      </p>
                    ) : null}
                    {payment.receipt_number ? (
                      <p>
                        Recibo:{" "}
                        <span className="font-medium">
                          {payment.receipt_number}
                        </span>
                      </p>
                    ) : null}
                    {payment.notes ? <p>Notas: {payment.notes}</p> : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
        <AlertDialog onOpenChange={setDeleteDialogOpen} open={deleteDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>¿Eliminar pago?</AlertDialogTitle>
              <AlertDialogDescription>
                Esta acción no se puede deshacer. El pago de{" "}
                {paymentToDelete
                  ? formatCurrency(paymentToDelete.amount, currency)
                  : ""}{" "}
                será eliminado y el saldo pendiente se actualizará
                automáticamente.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isDeleting}>
                Cancelar
              </AlertDialogCancel>
              <AlertDialogAction
                disabled={isDeleting}
                onClick={handleDeleteConfirm}
              >
                {isDeleting ? "Eliminando..." : "Eliminar"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </Dialog>
    </>
  );
}
