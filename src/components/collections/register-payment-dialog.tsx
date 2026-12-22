"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { AsientoModal } from "@/components/accounting/asiento-modal";
import { BankSelect } from "@/components/treasury/bank-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { truncateMoney } from "@/lib/decimal";
import { downloadPdfFromBase64 } from "@/lib/download-pdf";
import { formatCurrency, formatDateOnly } from "@/lib/format";
import type { AnyEvento } from "@/modules/accounting/types";
import { downloadPaymentInvoiceAction } from "@/modules/collections/actions/download-payment-invoice.action";
import { downloadReceiptAction } from "@/modules/collections/actions/download-receipt.action";
import { generateReceiptAction } from "@/modules/collections/actions/generate-receipt.action";
import { getPaymentRateAction } from "@/modules/collections/actions/get-payment-rate.action";
import {
  markPaymentAccountingJournalAction,
  registerPaymentAction,
} from "@/modules/collections/actions/register-payment.action";
import { updatePaymentAction } from "@/modules/collections/actions/update-payment.action";
import { uploadPaymentInvoiceAction } from "@/modules/collections/actions/upload-payment-invoice.action";
import type {
  CreditBreakdownEntry,
  CustomerCreditApiResponse,
  PaymentMethod,
} from "@/modules/collections/types";
import { isCheckPaymentMethod } from "@/modules/collections/utils/check-payment-method";
import {
  type Withholding,
  withholdingsSchema,
  withholdingTotal,
} from "@/modules/collections/utils/withholdings";
import { useTreasuryOperationId } from "@/modules/treasury/hooks/use-treasury-operation-id";
import {
  useChequesRecibidos,
  useCuentasBancarias,
} from "@/modules/treasury/queries/queries.client";
import type { Database } from "@/types/supabase";
import { WithholdingsSection } from "./withholdings-section";

type RegisterPaymentDialogProps = {
  orgSlug: string;
  orgId?: string;
  accountId: string;
  type: "receivable" | "payable";
  pendingBalance: number;
  totalAmount: number;
  currency?: string;
  counterpartyName: string;
  counterpartyId: string;
  supplierId?: string | null;
  dueDate?: string | null;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  existingPayment?: {
    id: string;
    amount: number;
    payment_method: Database["public"]["Enums"]["payment_method_type"];
    payment_date?: string | null;
    reference_number?: string | null;
    notes?: string | null;
    withholdings?: Withholding[];
  };
  onCompleted?: () => void;
};

const paymentMethodOptions: { value: PaymentMethod; label: string }[] = [
  { value: "efectivo", label: "Efectivo" },
  { value: "tarjeta_de_credito", label: "Tarjeta de crédito" },
  { value: "tarjeta_de_debito", label: "Tarjeta de débito" },
  { value: "transferencia", label: "Transferencia" },
  { value: "cheque", label: "Cheque" },
  { value: "cheque_endosado", label: "Cheque endosado" },
  { value: "deposito", label: "Depósito" },
  { value: "e-cheq", label: "E-Cheq" },
];

const textareaClasses =
  "min-h-[72px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50";
const formatMoneyInput = (value: number) => truncateMoney(value).toFixed(2);

function CreditSection({
  creditBalance,
  availableCredit,
  supplierCreditEnabled,
  bySupplier,
  supplierId,
  isFetchingCredit,
  creditAmount,
  currency = "ARS",
  onCreditAmountChange,
  onUseAllCredit,
}: {
  creditBalance: number;
  availableCredit: number;
  supplierCreditEnabled: boolean;
  bySupplier: CreditBreakdownEntry[];
  supplierId: string | null | undefined;
  isFetchingCredit: boolean;
  creditAmount: string;
  currency?: string;
  onCreditAmountChange: (value: string) => void;
  onUseAllCredit: () => void;
}) {
  return (
    <div className="rounded-md border border-dashed p-3 text-sm">
      {supplierCreditEnabled && bySupplier.length > 1 ? (
        <Collapsible>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-medium">Crédito disponible por proveedor</p>
              <p className="text-muted-foreground text-xs">
                {formatCurrency(creditBalance, currency)}
              </p>
            </div>
            <Button
              className="h-8"
              disabled={isFetchingCredit || availableCredit <= 0}
              onClick={onUseAllCredit}
              type="button"
              variant="outline"
            >
              Usar todo
            </Button>
          </div>
          <CollapsibleTrigger className="flex w-full items-center justify-between py-1 text-muted-foreground text-xs hover:text-foreground">
            <span>Ver desglose</span>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-1.5 py-1">
            {bySupplier.map((entry) => (
              <div
                className="flex items-center justify-between text-xs"
                key={entry.supplierId ?? "null"}
              >
                <span className="text-muted-foreground">
                  {entry.supplierName}
                </span>
                <span
                  className={
                    entry.supplierId === supplierId
                      ? "font-medium text-emerald-600"
                      : ""
                  }
                >
                  {formatCurrency(entry.amount, currency)}
                </span>
              </div>
            ))}
          </CollapsibleContent>
        </Collapsible>
      ) : (
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-medium">Crédito disponible</p>
            {isFetchingCredit ? (
              <p className="text-muted-foreground text-xs">
                Consultando crédito...
              </p>
            ) : (
              <p className="text-muted-foreground text-xs">
                {formatCurrency(creditBalance, currency)}
              </p>
            )}
          </div>
          <Button
            className="h-8"
            disabled={isFetchingCredit || availableCredit <= 0}
            onClick={onUseAllCredit}
            type="button"
            variant="outline"
          >
            Usar todo
          </Button>
        </div>
      )}
      <div className="mt-3 grid gap-2">
        <Label htmlFor="creditAmount">Crédito a usar</Label>
        <Input
          id="creditAmount"
          inputMode="decimal"
          min={0}
          onChange={(event) => onCreditAmountChange(event.target.value)}
          placeholder="0.00"
          step="0.01"
          type="number"
          value={creditAmount}
        />
        <p className="text-muted-foreground text-xs">
          Máximo aplicable: {formatCurrency(availableCredit, currency)}
        </p>
      </div>
    </div>
  );
}

function EndorsedChecksSection({
  checks,
  selectedIds,
  totalSelected,
  appliedAmount,
  pendingBalance,
  currency = "ARS",
  onToggle,
}: {
  checks: Array<{
    id: string;
    numero_cheque: string;
    banco_emisor: string;
    librador: string | null;
    origin_customer_name?: string | null;
    importe: string;
    fecha_vencimiento: string;
    tipo: string;
  }>;
  selectedIds: string[];
  totalSelected: number;
  appliedAmount: number;
  pendingBalance: number;
  currency?: string;
  onToggle: (id: string, checked: boolean) => void;
}) {
  const selectedSet = new Set(selectedIds);
  const remainingBalance = truncateMoney(
    Math.max(0, pendingBalance - appliedAmount)
  );

  return (
    <div className="space-y-3 rounded-md border border-dashed p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium text-sm">Cheques recibidos a endosar</p>
          <p className="text-muted-foreground text-xs">
            Selecciona cheques en cartera. El monto del pago se calcula con la
            suma seleccionada.
          </p>
        </div>
        <div className="text-right text-xs">
          <p className="text-muted-foreground">Saldo restante</p>
          <p className="font-medium text-foreground">
            {formatCurrency(remainingBalance, currency)}
          </p>
        </div>
      </div>

      {checks.length === 0 ? (
        <p className="rounded-md border border-dashed p-3 text-muted-foreground text-sm">
          No hay cheques recibidos en cartera para endosar.
        </p>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10" />
                <TableHead>N° Cheque</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Banco emisor</TableHead>
                <TableHead>Librador</TableHead>
                <TableHead>Cliente de origen</TableHead>
                <TableHead>Vencimiento</TableHead>
                <TableHead className="text-right">Importe</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {checks.map((check) => (
                <TableRow
                  className="cursor-pointer"
                  key={check.id}
                  onClick={() => onToggle(check.id, !selectedSet.has(check.id))}
                >
                  <TableCell>
                    <Checkbox
                      checked={selectedSet.has(check.id)}
                      onCheckedChange={(checked) =>
                        onToggle(check.id, checked === true)
                      }
                      onClick={(event) => event.stopPropagation()}
                    />
                  </TableCell>
                  <TableCell className="font-mono text-sm">
                    {check.numero_cheque}
                  </TableCell>
                  <TableCell className="text-sm">{check.tipo}</TableCell>
                  <TableCell className="text-sm">
                    {check.banco_emisor}
                  </TableCell>
                  <TableCell className="text-sm">
                    {check.librador ?? "—"}
                  </TableCell>
                  <TableCell className="text-sm tabular-nums">
                    {check.origin_customer_name ?? "—"}
                  </TableCell>
                  <TableCell className="text-sm tabular-nums">
                    {check.fecha_vencimiento.slice(0, 10)}
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm tabular-nums">
                    {formatCurrency(Number(check.importe), "ARS")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <div className="flex items-center justify-between rounded-md bg-muted px-3 py-2 text-sm">
        <span>
          {selectedIds.length} cheque{selectedIds.length !== 1 ? "s" : ""}{" "}
          seleccionado{selectedIds.length !== 1 ? "s" : ""}
        </span>
        <div className="text-right font-semibold tabular-nums">
          <p>Total: {formatCurrency(totalSelected, "ARS")}</p>
          {currency === "USD" ? (
            <p>Equivalente: {formatCurrency(appliedAmount, "USD")}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function normalizePaymentMethod(
  value?:
    | Database["public"]["Enums"]["payment_method"]
    | Database["public"]["Enums"]["payment_method_type"]
    | PaymentMethod
    | null
): PaymentMethod {
  switch (value) {
    case "EFECTIVO":
    case "efectivo":
      return "efectivo";
    case "TRANSFERENCIA":
    case "transferencia":
      return "transferencia";
    case "CHEQUE":
    case "cheque":
      return "cheque";
    case "TARJETA_CREDITO":
    case "tarjeta_de_credito":
    case "tarjeta de credito":
      return "tarjeta_de_credito";
    case "TARJETA_DEBITO":
    case "tarjeta_de_debito":
    case "tarjeta de debito":
      return "tarjeta_de_debito";
    case "deposito":
      return "deposito";
    case "e-cheq":
      return "e-cheq";
    default:
      return "efectivo";
  }
}

function normalizeDate(value?: string | null): string {
  if (!value) {
    return new Date().toISOString().split("T")[0];
  }
  return value.split("T")[0] ?? value;
}

function getWarningMessage(
  isEditMode: boolean,
  amount: string,
  creditAmount: string,
  pendingBalance: number
): string | null {
  if (isEditMode) {
    return null;
  }
  const parsedAmount = truncateMoney(Number(amount));
  const parsedCredit = truncateMoney(Number(creditAmount));
  const total = truncateMoney(parsedAmount + parsedCredit);
  if (total > pendingBalance) {
    const excedente = truncateMoney(total - pendingBalance);
    return `El monto ingresado supera la deuda en $${excedente.toFixed(2)}. El excedente quedará como saldo a favor.`;
  }
  return null;
}

function getDueLabel(dueDate?: string | null): string {
  if (!dueDate) {
    return "Sin vencimiento";
  }
  return formatDateOnly(dueDate);
}

function useCreditQuery({
  type,
  orgSlug,
  counterpartyId,
  supplierId,
  isEditMode,
  open,
  pendingBalance,
  currency,
}: {
  type: "receivable" | "payable";
  orgSlug: string;
  counterpartyId: string;
  supplierId?: string | null;
  isEditMode: boolean;
  open: boolean;
  pendingBalance: number;
  currency: string;
}) {
  const shouldFetchCredit = !isEditMode && open && Boolean(counterpartyId);
  const creditQuery = useQuery<CustomerCreditApiResponse>({
    queryKey: [
      type === "receivable" ? "customer-credit" : "supplier-credit",
      orgSlug,
      counterpartyId,
      supplierId,
      currency,
    ],
    queryFn: async () => {
      const endpoint =
        type === "receivable"
          ? `/api/collections/customer-credit?orgSlug=${orgSlug}&customerId=${counterpartyId}${supplierId ? `&supplierId=${supplierId}` : ""}`
          : `/api/purchases/supplier-credit-balance?orgSlug=${orgSlug}&supplierId=${counterpartyId}&currency=${currency}`;

      const response = await fetch(endpoint);
      if (!response.ok) {
        return { total: 0, enabled: false, bySupplier: [] };
      }

      const data = await response.json();
      if (type === "receivable") {
        return data as CustomerCreditApiResponse;
      }
      return {
        total: data.balance ?? 0,
        enabled: false,
        bySupplier: [],
      } as CustomerCreditApiResponse;
    },
    enabled: shouldFetchCredit,
  });

  const { data: creditData, isFetching: isFetchingCredit } = creditQuery;
  const creditBalance = creditData?.total ?? 0;
  const supplierCreditEnabled = creditData?.enabled ?? false;
  const bySupplier = creditData?.bySupplier ?? [];

  const availableCredit = useMemo(
    () => truncateMoney(Math.max(0, Math.min(creditBalance, pendingBalance))),
    [creditBalance, pendingBalance]
  );
  const showCreditSection =
    !isEditMode &&
    pendingBalance > 0 &&
    (isFetchingCredit || creditBalance > 0);

  return {
    creditBalance,
    supplierCreditEnabled,
    bySupplier,
    availableCredit,
    showCreditSection,
    isFetchingCredit,
  };
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: this dialog coordinates multiple payment variants over a shared form state surface.
export function RegisterPaymentDialog({
  orgSlug,
  orgId,
  accountId,
  type,
  pendingBalance,
  totalAmount,
  currency = "ARS",
  counterpartyName,
  counterpartyId,
  supplierId,
  dueDate,
  trigger,
  open: controlledOpen,
  onOpenChange,
  existingPayment,
  onCompleted,
}: RegisterPaymentDialogProps) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;

  const { getOperationId, resetOperationId } = useTreasuryOperationId();
  const isEditMode = Boolean(existingPayment);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("efectivo");
  const [amount, setAmount] = useState<string>(
    formatMoneyInput(pendingBalance)
  );
  const [creditAmount, setCreditAmount] = useState<string>("0");
  const [withholdings, setWithholdings] = useState<Withholding[]>(
    existingPayment?.withholdings ?? []
  );
  const retained = withholdingTotal(withholdings);
  const [uploadingCertificate, setUploadingCertificate] = useState(false);
  const [exchangeRate, setExchangeRate] = useState<string>("");
  const [paymentDate, setPaymentDate] = useState<string>(
    () => new Date().toISOString().split("T")[0]
  );
  const [referenceNumber, setReferenceNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [accountingPayload, setAccountingPayload] = useState<AnyEvento | null>(
    null
  );
  const [accountingPaymentId, setAccountingPaymentId] = useState<string | null>(
    null
  );
  const [completedPaymentId, setCompletedPaymentId] = useState<string | null>(
    null
  );
  const [completedPendingBalance, setCompletedPendingBalance] = useState<
    number | null
  >(null);
  const [generatedReceiptNumber, setGeneratedReceiptNumber] = useState<
    string | null
  >(null);
  const [isGeneratingReceipt, setIsGeneratingReceipt] = useState(false);
  const [isDownloadingReceipt, setIsDownloadingReceipt] = useState(false);
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [invoiceFilename, setInvoiceFilename] = useState<string | null>(null);
  const [isUploadingInvoice, setIsUploadingInvoice] = useState(false);
  const [isDownloadingInvoice, setIsDownloadingInvoice] = useState(false);
  const isCheckMethod =
    paymentMethod === "cheque" || paymentMethod === "e-cheq";
  const isEndorsedCheckMethod = paymentMethod === "cheque_endosado";
  const { data: cuentasBancarias = [] } = useCuentasBancarias(orgId ?? "", {
    soloActivas: true,
    enabled: type === "payable" && open && !!orgId,
  });
  const cuentasBancariasArs = cuentasBancarias.filter(
    (cuenta) => cuenta.moneda === "ARS"
  );
  const [selectedReceivedCheckIds, setSelectedReceivedCheckIds] = useState<
    string[]
  >([]);
  const { data: receivedChecks = [] } = useChequesRecibidos(
    orgId ?? "",
    "EN_CARTERA",
    {
      enabled:
        type === "payable" &&
        open &&
        !!orgId &&
        !isEditMode &&
        isEndorsedCheckMethod,
    }
  );

  // Cheque data (solo para type=payable con cheque/e-cheq)
  const [chequeCuentaBancariaId, setChequeCuentaBancariaId] = useState("");
  const [chequeNumero, setChequeNumero] = useState("");
  const [chequeFechaEmision, setChequeFechaEmision] = useState(
    () => new Date().toISOString().split("T")[0]
  );
  const [chequeFechaDebito, setChequeFechaDebito] = useState(
    () => new Date().toISOString().split("T")[0]
  );
  const [chequeBeneficiario, setChequeBeneficiario] =
    useState(counterpartyName);
  const [chequeBancoEmisor, setChequeBancoEmisor] = useState("");
  const warningMessage = useMemo(
    () => getWarningMessage(isEditMode, amount, creditAmount, pendingBalance),
    [amount, creditAmount, isEditMode, pendingBalance]
  );

  const availablePaymentMethodOptions = useMemo(() => {
    if (isEditMode) {
      return paymentMethodOptions.filter(
        (option) => !isCheckPaymentMethod(option.value)
      );
    }
    if (type !== "payable") {
      return paymentMethodOptions.filter(
        (option) => option.value !== "cheque_endosado"
      );
    }
    return paymentMethodOptions;
  }, [isEditMode, type]);

  const isUsdDebt = currency === "USD";

  const rateQuery = useQuery({
    queryKey: ["payment-rate", orgSlug, type, accountId, existingPayment?.id],
    queryFn: () =>
      getPaymentRateAction({
        orgSlug,
        type,
        accountId,
        paymentId: existingPayment?.id,
      }),
    enabled: Boolean(open && isUsdDebt && accountId),
  });

  const missingInvoice = rateQuery.data?.missingInvoice ?? false;
  const invoiceRate = rateQuery.data?.rate ?? null;

  useEffect(() => {
    if (
      rateQuery.data?.success &&
      typeof rateQuery.data.rate === "number" &&
      rateQuery.data.rate > 0
    ) {
      setExchangeRate(String(rateQuery.data.rate));
    }
  }, [rateQuery.data]);

  const equivalenteARS = useMemo(() => {
    const parsedAmount = truncateMoney(Number(amount));
    const parsedRate = Number(exchangeRate);
    if (
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0 ||
      !Number.isFinite(parsedRate) ||
      parsedRate <= 0
    ) {
      return null;
    }
    return truncateMoney(parsedAmount * parsedRate);
  }, [amount, exchangeRate]);
  const nominalChequeArs = isUsdDebt
    ? equivalenteARS
    : truncateMoney(Number(amount));
  const nominalChequeLabel =
    nominalChequeArs === null
      ? "Pendiente de cotización"
      : formatCurrency(nominalChequeArs, "ARS");

  const renderRateStatus = () => {
    if (rateQuery.isLoading) {
      return (
        <p className="text-muted-foreground text-xs">
          Cargando cotización del documento de origen...
        </p>
      );
    }
    if (missingInvoice) {
      return (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-800 text-xs dark:bg-amber-900/20 dark:text-amber-400">
          {type === "receivable"
            ? "Falta la cotización fiscal o la acordada en el presupuesto/venta. Completala en el documento de origen."
            : "El pago no tiene una factura de compra registrada con cotización. Registrá la factura antes de pagar."}
        </p>
      );
    }
    if (invoiceRate != null) {
      return (
        <>
          <p className="font-medium text-sm">{String(invoiceRate)} ARS/USD</p>
          <p className="text-muted-foreground text-xs">
            Cotización fijada en la factura o acordada en el presupuesto/venta.
            No editable en el pago.
          </p>
          {equivalenteARS !== null ? (
            <p className="text-muted-foreground text-xs">
              Equivalente en pesos:{" "}
              <span className="font-medium text-foreground">
                {formatCurrency(equivalenteARS, "ARS")}
              </span>
            </p>
          ) : null}
        </>
      );
    }
    return null;
  };

  const selectedReceivedChecks = useMemo(
    () =>
      receivedChecks.filter((check) =>
        selectedReceivedCheckIds.includes(check.id)
      ),
    [receivedChecks, selectedReceivedCheckIds]
  );

  const selectedReceivedChecksTotal = useMemo(
    () =>
      truncateMoney(
        selectedReceivedChecks.reduce(
          (sum, check) => sum + Number(check.importe),
          0
        )
      ),
    [selectedReceivedChecks]
  );

  let endorsementAmount = selectedReceivedChecksTotal;
  if (isUsdDebt) {
    endorsementAmount =
      Number(exchangeRate) > 0
        ? truncateMoney(selectedReceivedChecksTotal / Number(exchangeRate))
        : 0;
  }

  const {
    creditBalance,
    supplierCreditEnabled,
    bySupplier,
    availableCredit,
    showCreditSection,
    isFetchingCredit,
  } = useCreditQuery({
    type,
    orgSlug,
    counterpartyId,
    supplierId,
    isEditMode,
    open,
    pendingBalance,
    currency,
  });

  const maxCreditForCurrentSelection = useMemo(() => {
    if (isEditMode) {
      return 0;
    }

    const remainingPending = isEndorsedCheckMethod
      ? truncateMoney(Math.max(0, pendingBalance - endorsementAmount))
      : pendingBalance;

    return truncateMoney(
      Math.max(0, Math.min(availableCredit, remainingPending))
    );
  }, [
    availableCredit,
    isEditMode,
    isEndorsedCheckMethod,
    pendingBalance,
    endorsementAmount,
  ]);

  const resetForm = () => {
    setWithholdings(existingPayment?.withholdings ?? []);
    if (existingPayment) {
      setPaymentMethod(normalizePaymentMethod(existingPayment.payment_method));
      setAmount(formatMoneyInput(existingPayment.amount ?? pendingBalance));
      setPaymentDate(normalizeDate(existingPayment.payment_date));
      setReferenceNumber(existingPayment.reference_number ?? "");
      setNotes(existingPayment.notes ?? "");
      setCreditAmount("0");
    } else {
      setPaymentMethod("efectivo");
      setAmount(formatMoneyInput(pendingBalance));
      setCreditAmount("0");
      setExchangeRate("");
      setPaymentDate(new Date().toISOString().split("T")[0]);
      setReferenceNumber("");
      setNotes("");
    }
    setError(null);
    setAccountingPayload(null);
    setAccountingPaymentId(null);
    setCompletedPaymentId(null);
    setCompletedPendingBalance(null);
    setGeneratedReceiptNumber(null);
    setIsGeneratingReceipt(false);
    setIsDownloadingReceipt(false);
    setInvoiceFile(null);
    setInvoiceFilename(null);
    setIsUploadingInvoice(false);
    setIsDownloadingInvoice(false);
    setChequeCuentaBancariaId("");
    setChequeNumero("");
    setChequeFechaEmision(new Date().toISOString().split("T")[0]);
    setChequeFechaDebito(new Date().toISOString().split("T")[0]);
    setChequeBeneficiario(counterpartyName);
    setChequeBancoEmisor("");
    setSelectedReceivedCheckIds([]);
    resetOperationId();
  };

  const finalizePaymentFlow = () => {
    setUncontrolledOpen(false);
    onOpenChange?.(false);
    onCompleted?.();
    queryClient.invalidateQueries({ queryKey: ["treasury"] });
    queryClient.invalidateQueries({ queryKey: ["customer-credit"] });
    queryClient.invalidateQueries({ queryKey: ["supplier-credit"] });
    queryClient.invalidateQueries({ queryKey: ["credit-notes", orgSlug] });
    queryClient.invalidateQueries({
      queryKey: ["treasury", "issued-checks", orgId],
    });
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (accountingPayload) {
      return;
    }

    setUncontrolledOpen(nextOpen);
    onOpenChange?.(nextOpen);
    if (nextOpen) {
      resetForm();
      return;
    }
    setError(null);
    setCompletedPaymentId(null);
    setCompletedPendingBalance(null);
    setGeneratedReceiptNumber(null);
    setIsGeneratingReceipt(false);
    setIsDownloadingReceipt(false);
    setInvoiceFile(null);
    setInvoiceFilename(null);
    setIsUploadingInvoice(false);
    setIsDownloadingInvoice(false);
  };

  useEffect(() => {
    if (isEditMode) {
      return;
    }
    setAmount(formatMoneyInput(pendingBalance));
  }, [isEditMode, pendingBalance]);

  useEffect(() => {
    if (isEditMode || !isEndorsedCheckMethod) {
      return;
    }

    setAmount(formatMoneyInput(endorsementAmount));
  }, [isEditMode, isEndorsedCheckMethod, endorsementAmount]);

  useEffect(() => {
    if (isEditMode) {
      return;
    }

    const currentCredit = truncateMoney(Number(creditAmount));
    if (
      !Number.isFinite(currentCredit) ||
      currentCredit <= maxCreditForCurrentSelection
    ) {
      return;
    }

    setCreditAmount(formatMoneyInput(maxCreditForCurrentSelection));
  }, [creditAmount, isEditMode, maxCreditForCurrentSelection]);

  const dueLabel = useMemo(() => getDueLabel(dueDate), [dueDate]);

  const validateAmountValue = (parsedAmount: number) => {
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      return "Ingresa un monto válido.";
    }
    return null;
  };

  const validateCreditValue = (parsedCredit: number) => {
    if (!Number.isFinite(parsedCredit) || parsedCredit < 0) {
      return "Ingresa un crédito válido.";
    }
    return null;
  };

  const validateMinimums = ({
    parsedAmount,
    parsedCredit,
  }: {
    parsedAmount: number;
    parsedCredit: number;
  }) => {
    if (isEditMode) {
      return parsedAmount + retained <= 0
        ? "Ingresa un monto mayor a cero."
        : null;
    }
    return parsedAmount <= 0 && parsedCredit <= 0 && retained <= 0
      ? "Ingresa un monto mayor a cero o utiliza crédito."
      : null;
  };

  const validateCreditLimit = (parsedCredit: number) =>
    parsedCredit > maxCreditForCurrentSelection
      ? "El crédito excede el disponible."
      : null;

  const validateTotals = ({
    parsedAmount,
    parsedCredit,
  }: {
    parsedAmount: number;
    parsedCredit: number;
  }) =>
    (isEditMode || retained > 0) &&
    truncateMoney(parsedAmount + parsedCredit + retained) >
      truncateMoney(
        pendingBalance +
          (existingPayment?.amount ?? 0) +
          withholdingTotal(existingPayment?.withholdings)
      )
      ? "El monto excede el saldo pendiente."
      : null;

  const adjustAmountForCredit = (nextCredit: number) => {
    if (isEditMode) {
      return;
    }

    if (isEndorsedCheckMethod) {
      return;
    }

    if (!Number.isFinite(nextCredit)) {
      return;
    }

    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount)) {
      return;
    }

    if (truncateMoney(parsedAmount + nextCredit + retained) <= pendingBalance) {
      return;
    }

    const adjustedAmount = truncateMoney(
      Math.max(0, pendingBalance - nextCredit - retained)
    );
    setAmount(formatMoneyInput(adjustedAmount));
  };

  const adjustCreditForAmount = (_nextAmount: number) => {
    // Si el usuario sube el monto manualmente, se muestra el banner de advertencia
  };

  const validateIssuedCheckFields = () => {
    const hasAllIssuedCheckFields = Boolean(
      chequeNumero.trim() &&
        chequeCuentaBancariaId &&
        chequeFechaEmision &&
        chequeFechaDebito &&
        chequeBeneficiario.trim()
    );

    if (!hasAllIssuedCheckFields) {
      return "Completa todos los datos del cheque propio.";
    }

    if (chequeFechaDebito < chequeFechaEmision) {
      return "La fecha de débito no puede ser anterior a la fecha de emisión.";
    }

    return null;
  };

  const validateReceivedCheckFields = () => {
    const hasAllFields = Boolean(
      chequeNumero.trim() &&
        chequeBancoEmisor.trim() &&
        chequeFechaEmision &&
        chequeFechaDebito
    );

    if (!hasAllFields) {
      return "Completa todos los datos del cheque recibido.";
    }

    if (chequeFechaDebito < chequeFechaEmision) {
      return "La fecha de vencimiento no puede ser anterior a la fecha de emisión.";
    }

    return null;
  };

  const validateEndorsedCheckFields = ({
    parsedAmount,
    parsedCredit,
  }: {
    parsedAmount: number;
    parsedCredit: number;
  }) => {
    if (!(type === "payable" && isEndorsedCheckMethod && !isEditMode)) {
      return null;
    }

    if (selectedReceivedCheckIds.length === 0) {
      return "Selecciona al menos un cheque recibido para endosar.";
    }

    if (truncateMoney(parsedAmount) !== endorsementAmount) {
      return "El monto debe coincidir con el total de cheques seleccionados.";
    }

    if (
      truncateMoney(parsedAmount + parsedCredit) > truncateMoney(pendingBalance)
    ) {
      return "La suma de cheques y crédito no puede exceder el saldo pendiente.";
    }

    return null;
  };

  const validateExchangeRate = ({ parsedAmount }: { parsedAmount: number }) => {
    if (!isUsdDebt || parsedAmount <= 0) {
      return null;
    }

    if (rateQuery.isLoading) {
      return "Esperá a que se cargue la cotización del documento de origen.";
    }

    if (missingInvoice) {
      return "Falta la cotización de la factura o del acuerdo comercial. Completala en el documento de origen.";
    }

    if (!rateQuery.data?.success) {
      return (
        rateQuery.data?.error ??
        "No se pudo consultar la cotización del documento de origen."
      );
    }
    const parsedExchangeRate = Number(invoiceRate);
    if (!Number.isFinite(parsedExchangeRate) || parsedExchangeRate <= 0) {
      return "No se pudo obtener la cotización de la factura para esta deuda.";
    }

    return null;
  };

  const validateWithholdings = (parsedAmount: number) => {
    if (!withholdingsSchema.safeParse(withholdings).success) {
      return "Completá los importes de las retenciones.";
    }
    if (isCheckMethod && parsedAmount <= 0) {
      return "Ingresa el importe del cheque.";
    }
    return null;
  };

  const getValidationError = ({
    parsedAmount,
    parsedCredit,
  }: {
    parsedAmount: number;
    parsedCredit: number;
  }) => {
    const errors = [
      validateAmountValue(parsedAmount),
      validateWithholdings(parsedAmount),
      isEditMode ? null : validateCreditValue(parsedCredit),
      validateMinimums({ parsedAmount, parsedCredit }),
      isEditMode ? null : validateCreditLimit(parsedCredit),
      validateTotals({ parsedAmount, parsedCredit }),
      !isEditMode && type === "payable" && isCheckMethod
        ? validateIssuedCheckFields()
        : null,
      !isEditMode && type === "receivable" && isCheckMethod
        ? validateReceivedCheckFields()
        : null,
      validateEndorsedCheckFields({ parsedAmount, parsedCredit }),
      validateExchangeRate({ parsedAmount }),
    ];

    return errors.find(Boolean) ?? null;
  };

  const runPaymentMutation = (params: {
    parsedAmount: number;
    parsedCredit: number;
  }) => {
    if (existingPayment) {
      return updatePaymentAction({
        orgSlug,
        accountId,
        paymentId: existingPayment.id,
        type,
        amount: params.parsedAmount,
        paymentMethod,
        paymentDate,
        referenceNumber,
        notes,
        withholdings: type === "receivable" ? withholdings : undefined,
      });
    }

    const issuedCheckData =
      type === "payable" && isCheckMethod
        ? {
            cuentaBancariaId: chequeCuentaBancariaId,
            numeroCheque: chequeNumero,
            fechaEmision: chequeFechaEmision,
            fechaDebito: chequeFechaDebito,
            beneficiario: chequeBeneficiario,
          }
        : undefined;

    const receivedCheckData =
      type === "receivable" && isCheckMethod
        ? {
            bancoEmisor: chequeBancoEmisor,
            numeroCheque: chequeNumero,
            fechaEmision: chequeFechaEmision,
            fechaVencimiento: chequeFechaDebito,
            librador: chequeBeneficiario,
          }
        : undefined;

    return registerPaymentAction({
      orgSlug,
      accountId,
      type,
      amount: params.parsedAmount,
      creditAmount: params.parsedCredit,
      withholdings: type === "receivable" ? withholdings : undefined,
      paymentMethod,
      operationId: getOperationId(),
      paymentDate,
      referenceNumber,
      notes,
      receivedCheckIds: isEndorsedCheckMethod
        ? selectedReceivedCheckIds
        : undefined,
      issuedCheckData,
      receivedCheckData,
    });
  };

  const getPaymentErrorMessage = (result: { error?: string }) => {
    if (result.error) {
      return result.error;
    }

    return existingPayment
      ? "No se pudo actualizar el pago."
      : "No se pudo registrar el pago.";
  };

  const resetFormAfterPayment = (newPendingBalance: number) => {
    setAmount(formatMoneyInput(newPendingBalance));
    setCreditAmount("0");
    setWithholdings([]);
    setReferenceNumber("");
    setNotes("");
    setSelectedReceivedCheckIds([]);
    resetOperationId();
  };

  const toggleReceivedCheck = (id: string, checked: boolean) => {
    setSelectedReceivedCheckIds((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return Array.from(next);
    });
  };

  const openAccountingReview = (result: {
    accountingEvent: AnyEvento;
    paymentId?: string;
    newPendingBalance?: number;
  }) => {
    setAccountingPayload(result.accountingEvent);
    setAccountingPaymentId(result.paymentId ?? null);
    setCompletedPendingBalance(result.newPendingBalance ?? null);
  };

  const openCompletedPaymentView = (paymentId: string) => {
    setCompletedPaymentId(paymentId);
    setGeneratedReceiptNumber(null);
    setIsGeneratingReceipt(false);
    setIsDownloadingReceipt(false);
    setIsUploadingInvoice(false);
    setIsDownloadingInvoice(false);
    setUncontrolledOpen(true);
  };

  const uploadInvoiceAfterPayment = async (
    paymentId: string
  ): Promise<boolean> => {
    if (!invoiceFile) {
      return true;
    }

    const formData = new FormData();
    formData.append("file", invoiceFile);
    formData.append("orgSlug", orgSlug);
    formData.append("paymentId", paymentId);

    const result = await uploadPaymentInvoiceAction(formData);

    if (!result.success) {
      setError(
        `El pago se registró, pero la factura no se pudo subir: ${
          result.error ?? "error desconocido"
        }`
      );
      return false;
    }

    setInvoiceFilename(result.filename);
    setInvoiceFile(null);
    return true;
  };

  const finalizeWithRefresh = () => {
    finalizePaymentFlow();
    router.refresh();
  };

  const handlePaymentIdPath = async (paymentId: string) => {
    if (type === "payable") {
      const uploaded = await uploadInvoiceAfterPayment(paymentId);
      if (uploaded) {
        finalizeWithRefresh();
        toast.success(
          invoiceFile
            ? "Pago registrado y factura cargada"
            : "Pago registrado correctamente"
        );
        return;
      }
    }

    openCompletedPaymentView(paymentId);
  };

  const completeRegistrationFlow = async (result: {
    success: boolean;
    newPendingBalance?: number;
    accountingEvent?: AnyEvento;
    paymentId?: string;
    error?: string;
  }) => {
    if (!result.success) {
      setError(getPaymentErrorMessage(result));
      return;
    }

    if (existingPayment) {
      setCompletedPendingBalance(result.newPendingBalance ?? null);
      openCompletedPaymentView(existingPayment.id);
      return;
    }

    resetFormAfterPayment(result.newPendingBalance ?? 0);
    setCompletedPendingBalance(result.newPendingBalance ?? null);

    if (result.accountingEvent) {
      openAccountingReview({
        accountingEvent: result.accountingEvent,
        paymentId: result.paymentId,
        newPendingBalance: result.newPendingBalance,
      });
      return;
    }

    if (result.paymentId) {
      await handlePaymentIdPath(result.paymentId);
      return;
    }

    if (type === "payable" && invoiceFile) {
      toast.warning(
        "La factura no se cargó porque el pago no generó un movimiento propio."
      );
    }

    finalizeWithRefresh();
  };

  const confirmAccountingReview = async (journalEntryId: string) => {
    if (accountingPaymentId) {
      const linkResult = await markPaymentAccountingJournalAction({
        orgSlug,
        type,
        paymentId: accountingPaymentId,
        journalEntryId,
      });

      if (!linkResult.success) {
        setError(linkResult.error);
        return;
      }
    }

    setAccountingPayload(null);
    setAccountingPaymentId(null);

    if (!accountingPaymentId) {
      finalizePaymentFlow();
      return;
    }

    if (type === "payable") {
      const uploaded = await uploadInvoiceAfterPayment(accountingPaymentId);
      if (uploaded) {
        finalizeWithRefresh();
        return;
      }
    }

    openCompletedPaymentView(accountingPaymentId);
  };

  const handleSubmit = () => {
    setError(null);
    const parsedAmount = truncateMoney(Number(amount));
    const parsedCredit = isEditMode ? 0 : truncateMoney(Number(creditAmount));

    const validationError = getValidationError({
      parsedAmount,
      parsedCredit,
    });

    if (validationError) {
      setError(validationError);
      return;
    }

    startTransition(async () => {
      const result = await runPaymentMutation({
        parsedAmount,
        parsedCredit,
      });

      await completeRegistrationFlow(result);
    });
  };

  const handleGenerateReceipt = async () => {
    if (!completedPaymentId || isGeneratingReceipt) {
      return;
    }

    setIsGeneratingReceipt(true);
    setError(null);

    const result = await generateReceiptAction(orgSlug, completedPaymentId);

    setIsGeneratingReceipt(false);

    if (!result.success) {
      setError(result.error ?? "No se pudo generar el recibo");
      return;
    }

    setGeneratedReceiptNumber(result.receiptNumber);
  };

  const handleDownloadReceipt = async () => {
    if (!completedPaymentId || isDownloadingReceipt) {
      return;
    }

    setIsDownloadingReceipt(true);

    const result = await downloadReceiptAction(orgSlug, completedPaymentId);

    setIsDownloadingReceipt(false);

    if (!result.success) {
      setError(result.error ?? "No se pudo descargar el recibo");
      return;
    }

    downloadPdfFromBase64(result.pdfBase64, result.filename);
  };

  const handleUploadInvoice = async () => {
    if (isUploadingInvoice) {
      return;
    }
    if (!completedPaymentId) {
      return;
    }
    if (!invoiceFile) {
      return;
    }

    setIsUploadingInvoice(true);
    setError(null);

    const formData = new FormData();
    formData.append("file", invoiceFile);
    formData.append("orgSlug", orgSlug);
    formData.append("paymentId", completedPaymentId);

    const result = await uploadPaymentInvoiceAction(formData);

    setIsUploadingInvoice(false);

    if (!result.success) {
      setError(result.error ?? "No se pudo subir la factura");
      return;
    }

    setInvoiceFilename(result.filename);
    setInvoiceFile(null);
  };

  const handleDownloadInvoice = async () => {
    if (!completedPaymentId || isDownloadingInvoice) {
      return;
    }

    setIsDownloadingInvoice(true);
    setError(null);

    const result = await downloadPaymentInvoiceAction(
      orgSlug,
      completedPaymentId
    );

    setIsDownloadingInvoice(false);

    if (!result.success) {
      setError(result.error ?? "No se pudo descargar la factura");
      return;
    }

    downloadPdfFromBase64(result.pdfBase64, result.filename);
  };

  const handleCloseCompletedFlow = () => {
    setCompletedPaymentId(null);
    setCompletedPendingBalance(null);
    setGeneratedReceiptNumber(null);
    setInvoiceFile(null);
    setInvoiceFilename(null);
    finalizePaymentFlow();
    router.refresh();
  };

  const disabled = !isEditMode && pendingBalance <= 0;

  const getCompletedInfoText = () => {
    if (type === "receivable") {
      if (existingPayment) {
        return "Podés regenerar el recibo con el monto actualizado.";
      }

      return generatedReceiptNumber
        ? `Recibo ${generatedReceiptNumber} generado.`
        : "Podés generar el recibo ahora o más tarde desde el historial de pagos.";
    }

    return "Podés adjuntar la factura del proveedor a este pago. Es opcional.";
  };

  return (
    <>
      {accountingPayload ? (
        <AsientoModal
          eventoPayload={accountingPayload}
          mode="gate"
          onCancel={() => {
            setAccountingPayload(null);
            setAccountingPaymentId(null);
            finalizePaymentFlow();
          }}
          onConfirm={confirmAccountingReview}
          open={Boolean(accountingPayload)}
          persistAs="formal"
        />
      ) : null}

      <Dialog onOpenChange={handleOpenChange} open={open && !accountingPayload}>
        <DialogTrigger asChild>
          {trigger ?? (
            <Button disabled={disabled} size="sm" variant="outline">
              Registrar pago
            </Button>
          )}
        </DialogTrigger>
        <DialogContent
          className={`max-h-[90vh] overflow-y-auto ${
            !isEditMode && type === "payable" && isEndorsedCheckMethod
              ? "sm:max-w-4xl"
              : "sm:max-w-lg"
          }`}
        >
          {completedPaymentId ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  {existingPayment ? "Pago actualizado" : "Pago registrado"}
                </DialogTitle>
                <DialogDescription>
                  {existingPayment
                    ? "El pago se actualizó correctamente."
                    : "El pago se registró correctamente."}
                </DialogDescription>
              </DialogHeader>

              <div className="rounded-md border p-3 text-sm">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="font-medium">{counterpartyName}</p>
                    <p className="text-muted-foreground text-xs">
                      {getCompletedInfoText()}
                    </p>
                  </div>
                  {completedPendingBalance !== null ? (
                    <div className="text-right">
                      <p className="text-muted-foreground text-xs">
                        Nuevo saldo pendiente
                      </p>
                      <p className="font-semibold">
                        {formatCurrency(completedPendingBalance, currency)}
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>

              {type === "payable" ? (
                <div className="rounded-md border border-dashed p-3 text-sm">
                  <p className="font-medium">Factura del proveedor</p>
                  {invoiceFilename ? (
                    <div className="mt-2 space-y-2">
                      <p className="text-muted-foreground text-xs">
                        Factura cargada:{" "}
                        <span className="font-medium text-foreground">
                          {invoiceFilename}
                        </span>
                      </p>
                      <div className="flex gap-2">
                        <Button
                          disabled={isDownloadingInvoice}
                          onClick={handleDownloadInvoice}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          {isDownloadingInvoice
                            ? "Descargando..."
                            : "Descargar"}
                        </Button>
                        <Button
                          disabled={isUploadingInvoice}
                          onClick={() => setInvoiceFilename(null)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Cambiar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2 space-y-2">
                      <Input
                        accept="application/pdf"
                        className="cursor-pointer"
                        onChange={(event) =>
                          setInvoiceFile(event.target.files?.[0] ?? null)
                        }
                        type="file"
                      />
                      {invoiceFile ? (
                        <p className="text-muted-foreground text-xs">
                          Archivo seleccionado: {invoiceFile.name}
                        </p>
                      ) : null}
                      <Button
                        disabled={!invoiceFile || isUploadingInvoice}
                        onClick={handleUploadInvoice}
                        size="sm"
                        type="button"
                      >
                        {isUploadingInvoice ? "Subiendo..." : "Subir factura"}
                      </Button>
                    </div>
                  )}
                </div>
              ) : null}

              {error ? (
                <p className="text-destructive text-sm">{error}</p>
              ) : null}

              <DialogFooter className="flex flex-col items-stretch gap-2 sm:flex-row sm:justify-end">
                <Button
                  disabled={
                    isGeneratingReceipt ||
                    isDownloadingReceipt ||
                    isUploadingInvoice ||
                    isDownloadingInvoice
                  }
                  onClick={handleCloseCompletedFlow}
                  type="button"
                  variant="outline"
                >
                  Cerrar
                </Button>
                {type === "receivable" &&
                  (generatedReceiptNumber ? (
                    <Button
                      disabled={isDownloadingReceipt}
                      onClick={handleDownloadReceipt}
                      type="button"
                    >
                      {isDownloadingReceipt
                        ? "Descargando..."
                        : "Descargar PDF"}
                    </Button>
                  ) : (
                    <Button
                      disabled={isGeneratingReceipt}
                      onClick={handleGenerateReceipt}
                      type="button"
                    >
                      {isGeneratingReceipt ? "Generando..." : "Generar recibo"}
                    </Button>
                  ))}
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Registrar pago parcial</DialogTitle>
                <DialogDescription>
                  Aplica un pago a la cuenta seleccionada. El saldo pendiente se
                  actualizará automáticamente.
                </DialogDescription>
              </DialogHeader>

              <div className="rounded-md border p-3 text-sm">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="font-medium">{counterpartyName}</p>
                    <p className="text-muted-foreground">
                      Vence:{" "}
                      <span className="font-medium text-foreground">
                        {dueLabel}
                      </span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-muted-foreground text-xs">
                      Saldo pendiente
                    </p>
                    <p className="font-semibold">
                      {formatCurrency(pendingBalance, currency)}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      Total: {formatCurrency(totalAmount, currency)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="grid gap-2">
                  <Label htmlFor="amount">Monto ({currency})</Label>
                  <Input
                    id="amount"
                    inputMode="decimal"
                    min={0}
                    onChange={(event) => {
                      if (isEndorsedCheckMethod && !isEditMode) {
                        return;
                      }
                      const nextValue = event.target.value;
                      setAmount(nextValue);
                      adjustCreditForAmount(Number(nextValue));
                    }}
                    placeholder="0.00"
                    readOnly={isEndorsedCheckMethod && !isEditMode}
                    step="0.01"
                    type="number"
                    value={amount}
                  />
                </div>

                {isUsdDebt ? (
                  <div className="grid gap-2">
                    <Label>Tipo de cambio (USD → ARS)</Label>
                    {renderRateStatus()}
                  </div>
                ) : null}

                {!isEditMode && isCheckMethod ? (
                  <p className="text-muted-foreground text-sm">
                    Valor nominal del cheque:{" "}
                    <span className="font-medium text-foreground">
                      {nominalChequeLabel}
                    </span>
                  </p>
                ) : null}

                {showCreditSection ? (
                  <CreditSection
                    availableCredit={maxCreditForCurrentSelection}
                    bySupplier={bySupplier}
                    creditAmount={creditAmount}
                    creditBalance={creditBalance}
                    currency={currency}
                    isFetchingCredit={isFetchingCredit}
                    onCreditAmountChange={(value) => {
                      setCreditAmount(value);
                      adjustAmountForCredit(Number(value));
                    }}
                    onUseAllCredit={() => {
                      const nextCredit = maxCreditForCurrentSelection;
                      setCreditAmount(formatMoneyInput(nextCredit));
                      adjustAmountForCredit(nextCredit);
                    }}
                    supplierCreditEnabled={supplierCreditEnabled}
                    supplierId={supplierId}
                  />
                ) : null}

                {type === "receivable" && (
                  <WithholdingsSection
                    credit={Number(creditAmount) || 0}
                    currency={currency}
                    items={withholdings}
                    onChange={(items) => {
                      if (!isEditMode) {
                        const current = Number(amount) || 0;
                        const maxNet = Math.max(
                          0,
                          pendingBalance -
                            (Number(creditAmount) || 0) -
                            withholdingTotal(items)
                        );
                        if (current > maxNet) {
                          setAmount(formatMoneyInput(maxNet));
                        }
                      }
                      setWithholdings(items);
                      resetOperationId();
                    }}
                    onUploadingChange={setUploadingCertificate}
                    orgSlug={orgSlug}
                    received={Number(amount) || 0}
                  />
                )}

                {!isEditMode && type === "payable" && isEndorsedCheckMethod ? (
                  <EndorsedChecksSection
                    appliedAmount={endorsementAmount}
                    checks={receivedChecks}
                    currency={currency}
                    onToggle={toggleReceivedCheck}
                    pendingBalance={pendingBalance}
                    selectedIds={selectedReceivedCheckIds}
                    totalSelected={selectedReceivedChecksTotal}
                  />
                ) : null}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="grid gap-2">
                    <Label htmlFor="paymentMethod">Método de pago</Label>
                    <Select
                      onValueChange={(value: PaymentMethod) => {
                        setPaymentMethod(value);
                        resetOperationId();

                        if (value !== "cheque_endosado") {
                          setSelectedReceivedCheckIds([]);
                          if (!isEditMode) {
                            setAmount(formatMoneyInput(pendingBalance));
                          }
                        }

                        if (value !== "cheque" && value !== "e-cheq") {
                          setChequeCuentaBancariaId("");
                          setChequeNumero("");
                        }
                      }}
                      value={paymentMethod}
                    >
                      <SelectTrigger id="paymentMethod">
                        <SelectValue placeholder="Selecciona un método" />
                      </SelectTrigger>
                      <SelectContent>
                        {availablePaymentMethodOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid gap-2">
                    <Label htmlFor="paymentDate">Fecha</Label>
                    <Input
                      id="paymentDate"
                      onChange={(event) => setPaymentDate(event.target.value)}
                      type="date"
                      value={paymentDate}
                    />
                  </div>
                </div>

                {!isEditMode && type === "payable" && isCheckMethod ? (
                  <div className="space-y-3 rounded-md border border-dashed p-3">
                    <p className="font-medium text-sm">
                      Datos del cheque propio
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="grid gap-2">
                        <Label htmlFor="chequeNumero">N° de cheque *</Label>
                        <Input
                          id="chequeNumero"
                          onChange={(e) => setChequeNumero(e.target.value)}
                          placeholder="000001"
                          value={chequeNumero}
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="chequeFechaEmision">
                          Fecha emisión *
                        </Label>
                        <Input
                          id="chequeFechaEmision"
                          onChange={(e) =>
                            setChequeFechaEmision(e.target.value)
                          }
                          type="date"
                          value={chequeFechaEmision}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="grid gap-2">
                        <Label htmlFor="chequeFechaDebito">
                          Fecha débito/vencimiento *
                        </Label>
                        <Input
                          id="chequeFechaDebito"
                          onChange={(e) => setChequeFechaDebito(e.target.value)}
                          type="date"
                          value={chequeFechaDebito}
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="chequeBeneficiario">
                          Beneficiario *
                        </Label>
                        <Input
                          id="chequeBeneficiario"
                          onChange={(e) =>
                            setChequeBeneficiario(e.target.value)
                          }
                          placeholder={counterpartyName}
                          value={chequeBeneficiario}
                        />
                      </div>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="chequeCuentaBancaria">
                        Cuenta bancaria propia *
                      </Label>
                      {cuentasBancariasArs.length > 0 ? (
                        <Select
                          onValueChange={setChequeCuentaBancariaId}
                          value={chequeCuentaBancariaId}
                        >
                          <SelectTrigger id="chequeCuentaBancaria">
                            <SelectValue placeholder="Selecciona una cuenta" />
                          </SelectTrigger>
                          <SelectContent>
                            {cuentasBancariasArs.map((c) => (
                              <SelectItem key={c.id} value={c.id}>
                                {c.nombre} — {c.banco}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <p className="rounded-md border border-dashed p-3 text-muted-foreground text-sm">
                          No hay cuentas bancarias activas en ARS. Crea una en
                          Tesorería antes de emitir el cheque.
                        </p>
                      )}
                    </div>
                  </div>
                ) : null}

                {!isEditMode && type === "receivable" && isCheckMethod ? (
                  <div className="space-y-3 rounded-md border border-dashed p-3">
                    <p className="font-medium text-sm">
                      Datos del cheque recibido
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="grid gap-2">
                        <Label htmlFor="chequeNumero">N° de cheque *</Label>
                        <Input
                          id="chequeNumero"
                          onChange={(e) => setChequeNumero(e.target.value)}
                          placeholder="000001"
                          value={chequeNumero}
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="chequeBancoEmisor">
                          Banco emisor *
                        </Label>
                        <BankSelect
                          id="chequeBancoEmisor"
                          onChange={setChequeBancoEmisor}
                          value={chequeBancoEmisor}
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="chequeFechaEmision">
                          Fecha emisión *
                        </Label>
                        <Input
                          id="chequeFechaEmision"
                          onChange={(e) =>
                            setChequeFechaEmision(e.target.value)
                          }
                          type="date"
                          value={chequeFechaEmision}
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="chequeFechaVencimiento">
                          Fecha de cobro/vencimiento *
                        </Label>
                        <Input
                          id="chequeFechaVencimiento"
                          onChange={(e) => setChequeFechaDebito(e.target.value)}
                          type="date"
                          value={chequeFechaDebito}
                        />
                      </div>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="chequeLibrador">Librador</Label>
                      <Input
                        id="chequeLibrador"
                        onChange={(e) => setChequeBeneficiario(e.target.value)}
                        placeholder={counterpartyName}
                        value={chequeBeneficiario}
                      />
                    </div>
                  </div>
                ) : null}

                <div className="grid gap-2">
                  <Label htmlFor="referenceNumber">Referencia</Label>
                  <Input
                    id="referenceNumber"
                    onChange={(event) => setReferenceNumber(event.target.value)}
                    placeholder="N° de transferencia, cheque, etc."
                    value={referenceNumber}
                  />
                </div>

                {!isEditMode && type === "payable" ? (
                  <div className="rounded-md border border-dashed p-3">
                    <p className="font-medium text-sm">
                      Factura del proveedor (opcional)
                    </p>
                    <p className="text-muted-foreground text-xs">
                      Adjuntá el PDF de la factura de este pago. Se cargará al
                      registrar el pago.
                    </p>
                    <div className="mt-2 space-y-2">
                      <Input
                        accept="application/pdf"
                        className="cursor-pointer"
                        onChange={(event) =>
                          setInvoiceFile(event.target.files?.[0] ?? null)
                        }
                        type="file"
                      />
                      {invoiceFile ? (
                        <p className="text-muted-foreground text-xs">
                          Archivo seleccionado: {invoiceFile.name}
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <div className="grid gap-2">
                  <Label htmlFor="notes">Notas</Label>
                  <textarea
                    className={textareaClasses}
                    id="notes"
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder="Comentarios internos sobre este pago"
                    value={notes}
                  />
                </div>
              </div>

              <DialogFooter className="flex flex-col items-stretch gap-2 sm:flex-row sm:justify-end">
                {warningMessage ? (
                  <p className="rounded-md bg-blue-50 px-3 py-2 text-blue-800 text-sm dark:bg-blue-900/20 dark:text-blue-400">
                    {warningMessage}
                  </p>
                ) : null}
                {error ? (
                  <p className="text-destructive text-sm">{error}</p>
                ) : null}
                <div className="flex w-full justify-end gap-2">
                  <Button
                    disabled={isPending}
                    onClick={() => handleOpenChange(false)}
                    type="button"
                    variant="outline"
                  >
                    Cancelar
                  </Button>
                  <Button
                    disabled={
                      isPending || missingInvoice || uploadingCertificate
                    }
                    onClick={handleSubmit}
                    type="button"
                  >
                    {(() => {
                      if (isPending) {
                        return "Guardando...";
                      }
                      if (isEditMode) {
                        return "Actualizar pago";
                      }
                      return "Registrar pago";
                    })()}
                  </Button>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
