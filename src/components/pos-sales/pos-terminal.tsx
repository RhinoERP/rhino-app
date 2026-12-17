"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { CaseUnitQuantityFields } from "@/components/products/case-unit-quantity-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Form,
  FormControl,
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
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Customer } from "@/modules/customers/types";
import {
  getPricePerIndividualUnit,
  splitCaseUnitQuantity,
} from "@/modules/inventory/utils/case-units";
import type { DirectSaleConfig } from "@/modules/organizations/types";
import {
  getPosCheckoutSettingsAction,
  type PosCheckoutSettings,
} from "@/modules/pos/actions/pos-checkout-settings.actions";
import { useBarcodeScannerInput } from "@/modules/pos/hooks/use-barcode-scanner-input";
import {
  type ScaleStatus,
  useSerialScale,
} from "@/modules/pos/hooks/use-serial-scale";
import { cashChange } from "@/modules/pos/utils/cash-change";
import { checkoutPreview } from "@/modules/pos/utils/checkout-preview";
import {
  DEFAULT_SCALE_LABEL,
  kilosFromLabel,
  nextListIndex,
  type PosPriceList,
  parseScaleLabel,
  type ScaleLabel,
  type ScaleReading,
  unitPriceInList,
  wholeUnitWeight,
} from "@/modules/pos/utils/scale";
import type { CreateDirectSaleActionResult } from "@/modules/sales/actions/create-direct-sale.action";
import { useDirectSaleCustomers } from "@/modules/sales/hooks/use-direct-sale-customers";
import { useDirectSaleMutation } from "@/modules/sales/hooks/use-direct-sale-mutation";
import { useDirectSaleProductsSearch } from "@/modules/sales/hooks/use-direct-sale-products-search";
import {
  useDefaultOpenDirectSaleTerminal,
  useDirectSaleTerminals,
} from "@/modules/sales/hooks/use-direct-sale-terminals";
import { usePrintTicket } from "@/modules/sales/hooks/use-print-ticket";
import { directSaleProductsQueryKey } from "@/modules/sales/queries/query-keys";
import {
  type CreateDirectSaleInput,
  type DirectSaleFormValues,
  type DirectSalePaymentMethod,
  type DirectSaleProduct,
  type DirectSaleTerminal,
  directSaleFormSchema,
  type TicketCompanyData,
  type TicketSaleData,
  type TicketSaleItem,
  type TicketSaleTax,
} from "@/modules/sales/types";
import { toDateOnlyString } from "@/modules/sales/utils/date";
import type { Tax } from "@/modules/taxes/types";
import { PosCheckoutBar, usePosShortcuts } from "./pos-checkout-bar";
import { PosVariantSelector } from "./pos-variant-selector";

type PosTerminalProps = {
  orgSlug: string;
  taxes: Tax[];
  company: TicketCompanyData;
  directSaleConfig?: DirectSaleConfig;
};

type CartItem = {
  lineId: string;
  product: DirectSaleProduct;
  variant: DirectSaleProduct["variants"][number] | null;
  quantity: number;
  weightQuantity: number | null;
  baseUnitPrice: number;
  unitPrice: number;
  isUnitPriceEdited: boolean;
  discountPercentage: number;
  isWholeWheel: boolean;
  wholeWheelCount: number;
};

type HeldCart = {
  id: string;
  label: string;
  items: CartItem[];
  values: DirectSaleFormValues;
  listIndex: number;
  cashReceived: string;
};

function cartEffectiveQuantity(item: CartItem): number {
  if (item.isWholeWheel) {
    return (
      wholeUnitWeight(item.wholeWheelCount, item.product.weightPerUnit) ?? 0
    );
  }
  return item.weightQuantity ?? item.quantity;
}

type PrintTicketFn = ReturnType<typeof usePrintTicket>["printTicket"];
const STOCK_ERROR_REGEX = /stock|variante|lotes|unidades insuficientes/i;

const paymentMethodOptions: {
  value: DirectSalePaymentMethod;
  label: string;
}[] = [
  { value: "efectivo", label: "Efectivo" },
  { value: "tarjeta_de_credito", label: "Tarjeta de crédito" },
  { value: "tarjeta_de_debito", label: "Tarjeta de débito" },
  { value: "transferencia", label: "Transferencia" },
  { value: "qr", label: "QR" },
  { value: "cheque", label: "Cheque" },
  { value: "deposito", label: "Depósito" },
  { value: "e-cheq", label: "E-Cheq" },
];

function isWeightOrVolumeProduct(product: DirectSaleProduct) {
  return (
    product.unitOfMeasure === "KG" ||
    product.unitOfMeasure === "LT" ||
    product.unitOfMeasure === "MT"
  );
}

function resolveWeightQuantity(product: DirectSaleProduct, quantity: number) {
  if (!isWeightOrVolumeProduct(product)) {
    return null;
  }

  if (
    product.tracksStockUnits &&
    product.weightPerUnit &&
    product.weightPerUnit > 0
  ) {
    return quantity * product.weightPerUnit;
  }

  return null;
}

function getCustomerLabel(customer: Customer) {
  return (
    customer.fantasy_name || customer.business_name || "Cliente sin nombre"
  );
}

function getProductStockLabel(product: DirectSaleProduct) {
  if (product.unitOfMeasure === "CAJA" && product.unitsPerBox) {
    const quantity = splitCaseUnitQuantity(
      product.totalQuantity,
      product.unitsPerBox
    );
    return `${quantity.boxes} caja(s) · ${quantity.units} un.`;
  }
  if (product.totalUnitQuantity !== null) {
    return `${product.totalQuantity.toFixed(2)} ${product.unitOfMeasure} · ${product.totalUnitQuantity.toFixed(2)} un`;
  }

  return `${product.totalQuantity.toFixed(2)} ${product.unitOfMeasure}`;
}

function getCartStockLabel(item: CartItem): string {
  if (item.variant) {
    return `${item.variant.stock} un (${item.variant.color} / ${item.variant.talle})`;
  }
  return getProductStockLabel(item.product);
}

function getTerminalLabel(terminal: DirectSaleTerminal) {
  const terminalBaseLabel = terminal.code
    ? `${terminal.name} (${terminal.code})`
    : terminal.name;

  if (
    terminal.cash_register_number !== null &&
    terminal.cash_register_number !== undefined &&
    Number.isFinite(terminal.cash_register_number)
  ) {
    return `Caja ${terminal.cash_register_number} · ${terminalBaseLabel}`;
  }

  return terminalBaseLabel;
}

function toMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function applyDirectSaleMarkup(
  price: number,
  markupPercentage: number,
  isConsumerFinal: boolean
): number {
  if (!isConsumerFinal) {
    return toMoney(price);
  }

  const safeMarkup = Number.isFinite(markupPercentage)
    ? Math.max(0, markupPercentage)
    : 0;

  return toMoney(price * (1 + safeMarkup / 100));
}

function resolveDirectSaleUnitPrice(
  product: DirectSaleProduct,
  markupPercentage: number,
  isConsumerFinal: boolean
): number {
  const pricePerBox =
    product.directSalePrice !== null && Number.isFinite(product.directSalePrice)
      ? toMoney(product.directSalePrice)
      : applyDirectSaleMarkup(product.price, markupPercentage, isConsumerFinal);

  if (product.unitOfMeasure === "CAJA" && product.unitsPerBox) {
    return getPricePerIndividualUnit(pricePerBox, product.unitsPerBox);
  }

  return pricePerBox;
}

function getSaleSubmissionError(
  activeTerminalCount: number,
  itemCount: number
): string | null {
  if (activeTerminalCount === 0) {
    return "No hay terminales POS activas. Activa una terminal desde Configuración.";
  }

  if (itemCount === 0) {
    return "Agrega al menos un producto para registrar la venta directa.";
  }

  return null;
}

function buildTicketTaxesFromPayload(params: {
  payload: Omit<CreateDirectSaleInput, "orgSlug">;
  discountedSubtotal: number;
}): {
  taxes: TicketSaleTax[];
  taxAmount: number;
} {
  const { payload, discountedSubtotal } = params;

  const taxesWithRawAmount = (payload.taxes ?? [])
    .map((tax) => {
      const rate = Number(tax.rate ?? 0);
      const amountRaw = discountedSubtotal * (rate / 100);
      return {
        name: tax.name?.trim() || "Impuesto",
        rate,
        amountRaw,
      };
    })
    .filter(
      (tax) =>
        Number.isFinite(tax.rate) &&
        tax.rate > 0 &&
        Number.isFinite(tax.amountRaw) &&
        tax.amountRaw > 0
    );

  if (!taxesWithRawAmount.length) {
    return {
      taxes: [],
      taxAmount: 0,
    };
  }

  const taxAmount = toMoney(
    taxesWithRawAmount.reduce((sum, tax) => sum + tax.amountRaw, 0)
  );

  const taxes = taxesWithRawAmount.map((tax) => ({
    name: tax.name,
    rate: tax.rate,
    amount: toMoney(tax.amountRaw),
  }));

  const roundedTaxesAmount = toMoney(
    taxes.reduce((sum, tax) => sum + tax.amount, 0)
  );
  const roundingDiff = toMoney(taxAmount - roundedTaxesAmount);

  if (Math.abs(roundingDiff) >= 0.01 && taxes.length > 0) {
    const lastIndex = taxes.length - 1;
    taxes[lastIndex] = {
      ...taxes[lastIndex],
      amount: toMoney(taxes[lastIndex].amount + roundingDiff),
    };
  }

  return {
    taxes,
    taxAmount,
  };
}

function resolveTicketQuantityKind(
  product?: DirectSaleProduct
): TicketSaleItem["quantityKind"] {
  if (!product) {
    return "units";
  }

  return isWeightOrVolumeProduct(product) ? "weight" : "units";
}

function mapPayloadToTicketSaleData(
  payload: Omit<CreateDirectSaleInput, "orgSlug">,
  cartItems: CartItem[],
  saleNumber?: string
): TicketSaleData {
  const items = payload.items.map((item, index) => {
    const cartItem = cartItems[index];
    const product = cartItem?.product;
    const quantity = Number(item.weightQuantity ?? item.quantity ?? 0);
    const gross = quantity * Number(item.unitPrice ?? 0);
    const discountAmount = Number(item.discountAmount ?? 0);
    const discountPercentage = Number(item.discountPercentage ?? 0);
    const percentageDiscount =
      discountPercentage > 0 ? (discountPercentage / 100) * gross : 0;
    const subtotal = Math.max(
      0,
      gross - Math.max(discountAmount, percentageDiscount)
    );

    return {
      quantity,
      product: cartItem?.variant
        ? `${product?.name ?? "Producto"} — ${cartItem.variant.color} / ${cartItem.variant.talle}`
        : (product?.name ?? "Producto"),
      unitPrice: toMoney(Number(item.unitPrice ?? 0)),
      subtotal: toMoney(subtotal),
      quantityKind: resolveTicketQuantityKind(product),
    };
  });

  const subtotal = toMoney(items.reduce((sum, item) => sum + item.subtotal, 0));
  const globalDiscountPercentage = Number.isFinite(
    payload.globalDiscountPercentage
  )
    ? Math.min(Math.max(Number(payload.globalDiscountPercentage), 0), 100)
    : 0;
  const discountedSubtotal = Math.max(
    0,
    subtotal - subtotal * (globalDiscountPercentage / 100)
  );
  const taxSummary = buildTicketTaxesFromPayload({
    payload,
    discountedSubtotal,
  });
  const totalTaxAmount = taxSummary.taxAmount;

  return {
    saleNumber: saleNumber ?? null,
    saleDate: payload.saleDate,
    items,
    subtotal,
    taxAmount: totalTaxAmount > 0 ? totalTaxAmount : undefined,
    taxes: taxSummary.taxes.length ? taxSummary.taxes : undefined,
    total: toMoney(discountedSubtotal + totalTaxAmount),
  };
}

async function printDirectSaleTicketAfterSuccess({
  result,
  payload,
  cartItems,
  confirmedAt,
  company,
  printTicket,
}: {
  result: CreateDirectSaleActionResult;
  payload: Omit<CreateDirectSaleInput, "orgSlug">;
  cartItems: CartItem[];
  confirmedAt: string;
  company: TicketCompanyData;
  printTicket: PrintTicketFn;
}) {
  if (result.arcaInvoice?.status === "pending_invoicing") {
    toast.error(
      result.arcaInvoice.error ??
        "Venta registrada, pero quedó pendiente de facturación ARCA."
    );
    return;
  }

  if (!payload.shouldPrintTicket) {
    return;
  }

  if (
    result.arcaInvoice?.status === "authorized" &&
    !result.ticketSaleData?.fiscal
  ) {
    toast.error(
      "Factura ARCA autorizada, pero no se pudo preparar el ticket fiscal para impresión."
    );
    return;
  }
  if (
    !result.ticketSaleData &&
    cartItems.some((item) => (item.product.taxes?.length ?? 0) > 0)
  ) {
    toast.error(
      "Venta guardada, pero no se pudo obtener el detalle tributario para imprimir. Reimprimí desde el detalle de la venta."
    );
    return;
  }

  const fallbackTicketSaleData = mapPayloadToTicketSaleData(
    payload,
    cartItems,
    result.posSaleId
  );

  // El detalle persistido incluye impuestos reales por producto: nunca
  // reemplazarlo por el cálculo aproximado del carrito.
  const ticketSaleData = result.ticketSaleData ?? fallbackTicketSaleData;

  try {
    const didPrint = await printTicket({
      sale: {
        ...ticketSaleData,
        saleDate: confirmedAt,
      },
      company,
      transport: "web-usb",
    });

    if (!didPrint) {
      toast.error("Venta guardada, pero hubo un error al imprimir el ticket.");
    }
  } catch {
    toast.error("Venta guardada, pero hubo un error al imprimir el ticket.");
  }
}

// El cajero no resuelve asientos: la venta queda en la bandeja contable.
function notifyPendingAccounting(result: CreateDirectSaleActionResult) {
  if (
    result.accountingStatus === "REVIEW_REQUIRED" ||
    result.accountingStatus === "ERROR"
  ) {
    toast.info(
      "Venta registrada. El asiento contable quedó pendiente de revisión por administración."
    );
  }
}

function useDefaultTerminalSelection(params: {
  didFetchTerminals: boolean;
  didFetchDefaultOpenTerminal: boolean;
  isFetchingTerminals: boolean;
  isFetchingDefaultOpenTerminal: boolean;
  terminals: DirectSaleTerminal[];
  defaultOpenTerminal: { terminalId: string } | null | undefined;
  selectedTerminalId: string;
  activeTerminals: DirectSaleTerminal[];
  form: ReturnType<typeof useForm<DirectSaleFormValues>>;
}) {
  const {
    didFetchTerminals,
    didFetchDefaultOpenTerminal,
    isFetchingTerminals,
    isFetchingDefaultOpenTerminal,
    terminals,
    defaultOpenTerminal,
    selectedTerminalId,
    activeTerminals,
    form,
  } = params;

  useEffect(() => {
    if (
      !(didFetchTerminals && didFetchDefaultOpenTerminal) ||
      (isFetchingTerminals && terminals.length === 0) ||
      (isFetchingDefaultOpenTerminal && !defaultOpenTerminal)
    ) {
      return;
    }

    if (!defaultOpenTerminal?.terminalId || selectedTerminalId) {
      return;
    }

    const isCurrentTerminalActive = activeTerminals.some(
      (terminal) => terminal.id === defaultOpenTerminal.terminalId
    );

    if (isCurrentTerminalActive) {
      form.setValue("terminalId", defaultOpenTerminal.terminalId, {
        shouldValidate: true,
      });
    }
  }, [
    activeTerminals,
    defaultOpenTerminal,
    didFetchDefaultOpenTerminal,
    didFetchTerminals,
    form,
    isFetchingDefaultOpenTerminal,
    isFetchingTerminals,
    selectedTerminalId,
    terminals.length,
  ]);
}

function useDefaultTaxInitialization(params: {
  didInitializeDefaultTax: boolean;
  defaultDirectSalesTaxIds: string[];
  form: ReturnType<typeof useForm<DirectSaleFormValues>>;
  setDidInitializeDefaultTax: (value: boolean) => void;
}) {
  const {
    didInitializeDefaultTax,
    defaultDirectSalesTaxIds,
    form,
    setDidInitializeDefaultTax,
  } = params;

  useEffect(() => {
    if (didInitializeDefaultTax) {
      return;
    }

    const currentSelectedTaxIds = form.getValues("selectedTaxIds");
    if (currentSelectedTaxIds.length > 0) {
      setDidInitializeDefaultTax(true);
      return;
    }

    form.setValue("selectedTaxIds", defaultDirectSalesTaxIds, {
      shouldValidate: true,
    });
    setDidInitializeDefaultTax(true);
  }, [
    defaultDirectSalesTaxIds,
    didInitializeDefaultTax,
    form,
    setDidInitializeDefaultTax,
  ]);
}

function useDefaultPaymentMethod(params: {
  directSaleConfig: DirectSaleConfig | undefined;
  enabledPaymentMethodOptions: {
    value: DirectSalePaymentMethod;
    label: string;
  }[];
  form: ReturnType<typeof useForm<DirectSaleFormValues>>;
}) {
  const { directSaleConfig, enabledPaymentMethodOptions, form } = params;

  useEffect(() => {
    if (!directSaleConfig?.sales_default_payment_method) {
      return;
    }

    form.setValue(
      "paymentMethod",
      directSaleConfig.sales_default_payment_method,
      {
        shouldValidate: true,
      }
    );
  }, [directSaleConfig?.sales_default_payment_method, form]);

  useEffect(() => {
    const current = form.getValues("paymentMethod");
    if (
      enabledPaymentMethodOptions.some((option) => option.value === current)
    ) {
      return;
    }

    form.setValue(
      "paymentMethod",
      enabledPaymentMethodOptions[0]?.value ?? "efectivo",
      { shouldValidate: true }
    );
  }, [enabledPaymentMethodOptions, form]);
}

function listAt(lists: PosPriceList[], index: number): PosPriceList | null {
  return lists[index] ?? null;
}

/** Kilos que marca la balanza conectada (0 si no hay). */
function currentKg(status: ScaleStatus, reading: ScaleReading | null): number {
  return status === "conectada" && reading?.stable ? reading.kg : 0;
}

/** Busca por PLU si es etiqueta de balanza; si no, por el código leído. */
function lookupCode(barcode: string, label: ScaleLabel | null): string {
  return label ? label.pluCandidates.join("|") : barcode;
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: caja integra carrito, sesiones, balanza y acciones de cobro
export function PosTerminal({
  orgSlug,
  taxes,
  company,
  directSaleConfig,
}: PosTerminalProps) {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [heldCarts, setHeldCarts] = useState<HeldCart[]>([]);
  const [cashReceived, setCashReceived] = useState("");
  const [variantProduct, setVariantProduct] =
    useState<DirectSaleProduct | null>(null);
  const reservedByVariant = useMemo(() => {
    const reserved: Record<string, number> = {};
    for (const item of cartItems) {
      if (item.variant) {
        reserved[item.variant.id] =
          (reserved[item.variant.id] ?? 0) + item.quantity;
      }
    }
    return reserved;
  }, [cartItems]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);
  const [didInitializeDefaultTax, setDidInitializeDefaultTax] = useState(false);
  const scanFeedbackTimerRef = useRef<number | null>(null);
  const saleInFlightRef = useRef(false);
  const saleConfirmedAtRef = useRef<string | null>(null);
  const [checkout, setCheckout] = useState<PosCheckoutSettings>({
    lists: [],
    scaleLabel: DEFAULT_SCALE_LABEL,
  });
  const [activeListIndex, setActiveListIndex] = useState(-1);
  const activeList = listAt(checkout.lists, activeListIndex);
  const scale = useSerialScale();

  useEffect(() => {
    getPosCheckoutSettingsAction(orgSlug)
      .then((settings) => {
        setCheckout(settings);
        if (settings.warning) {
          toast.warning(settings.warning);
        }
      })
      .catch(() =>
        toast.error("No se pudo cargar la configuración de precios y balanza.")
      );
  }, [orgSlug]);

  const deferredSearch = useDeferredValue(searchTerm);

  const form = useForm<DirectSaleFormValues>({
    resolver: zodResolver(directSaleFormSchema),
    defaultValues: {
      terminalId: "",
      customerId: null,
      saleDate: toDateOnlyString(new Date()),
      paymentMethod: "efectivo",
      paymentReference: null,
      cardBrand: null,
      shouldPrintTicket: true,
      globalDiscountPercentage: 0,
      selectedTaxIds: [],
    },
  });

  const { printTicket } = usePrintTicket({
    transport: "web-usb",
  });

  const { createDirectSale } = useDirectSaleMutation(orgSlug, {
    onSuccess: async (result, payload) => {
      const confirmedAt =
        saleConfirmedAtRef.current ?? new Date().toISOString();
      saleConfirmedAtRef.current = null;

      notifyPendingAccounting(result);

      await printDirectSaleTicketAfterSuccess({
        result,
        payload,
        cartItems,
        confirmedAt,
        company,
        printTicket,
      });
    },
  });
  const {
    data: terminals = [],
    isFetched: didFetchTerminals,
    isFetching: isFetchingTerminals,
  } = useDirectSaleTerminals(orgSlug);
  const {
    data: defaultOpenTerminal,
    isFetched: didFetchDefaultOpenTerminal,
    isFetching: isFetchingDefaultOpenTerminal,
  } = useDefaultOpenDirectSaleTerminal(orgSlug);
  const { data: customers = [], isLoading: isLoadingCustomers } =
    useDirectSaleCustomers(orgSlug);

  const activeTerminals = useMemo(
    () => terminals.filter((terminal) => terminal.is_active !== false),
    [terminals]
  );

  const shouldSearchProducts = deferredSearch.trim().length >= 2;
  const selectedTerminalId = form.watch("terminalId");
  const { data: products = [], isFetching: isFetchingProducts } =
    useDirectSaleProductsSearch({
      orgSlug,
      search: deferredSearch,
      limit: 30,
      enabled: shouldSearchProducts && Boolean(selectedTerminalId),
      terminalId: selectedTerminalId,
      sessionId: defaultOpenTerminal?.sessionId,
    });

  const selectedCustomerId = form.watch("customerId");
  const isConsumerFinalSale = !selectedCustomerId;
  const directSaleMarkupPercentage =
    directSaleConfig?.direct_sale_markup_percentage ?? 0;

  const defaultDirectSalesTaxIds = useMemo(() => {
    const fromConfig = (directSaleConfig?.direct_sale_tax_ids ?? []).filter(
      (taxId) => taxes.some((tax) => tax.id === taxId)
    );

    if (fromConfig.length > 0) {
      return fromConfig;
    }

    const singleTaxId = directSaleConfig?.direct_sale_tax_id;
    if (singleTaxId && taxes.some((tax) => tax.id === singleTaxId)) {
      return [singleTaxId];
    }

    const favoriteTaxId =
      taxes.find((tax) => Boolean(tax.is_favorite_direct_sales))?.id ?? null;
    return favoriteTaxId ? [favoriteTaxId] : [];
  }, [
    directSaleConfig?.direct_sale_tax_id,
    directSaleConfig?.direct_sale_tax_ids,
    taxes,
  ]);

  useDefaultTerminalSelection({
    didFetchTerminals,
    didFetchDefaultOpenTerminal,
    isFetchingTerminals,
    isFetchingDefaultOpenTerminal,
    terminals,
    defaultOpenTerminal,
    selectedTerminalId,
    activeTerminals,
    form,
  });

  useDefaultTaxInitialization({
    didInitializeDefaultTax,
    defaultDirectSalesTaxIds,
    form,
    setDidInitializeDefaultTax,
  });

  const selectedTaxIds = form.watch("selectedTaxIds");
  const globalDiscountPercentage = Number(
    form.watch("globalDiscountPercentage") ?? 0
  );
  const paymentMethod = form.watch("paymentMethod");

  const selectedTaxes = useMemo(
    () => taxes.filter((tax) => selectedTaxIds.includes(tax.id)),
    [selectedTaxIds, taxes]
  );
  const enabledPaymentMethodOptions = useMemo(() => {
    const enabled = directSaleConfig?.sales_enabled_payment_methods ?? [];
    if (enabled.length === 0) {
      return paymentMethodOptions;
    }
    return paymentMethodOptions.filter((option) =>
      enabled.includes(option.value)
    );
  }, [directSaleConfig?.sales_enabled_payment_methods]);

  useDefaultPaymentMethod({
    directSaleConfig,
    enabledPaymentMethodOptions,
    form,
  });

  const cartSummary = useMemo(
    () =>
      checkoutPreview(
        cartItems.map((item) => ({
          lineId: item.lineId,
          productId: item.product.id,
          quantity: cartEffectiveQuantity(item),
          unitPrice: item.unitPrice,
          discountPercentage: item.discountPercentage,
          taxes: item.product.taxes,
        })),
        globalDiscountPercentage,
        selectedTaxes.map((tax) => ({
          taxId: tax.id,
          name: tax.name,
          rate: tax.rate,
        }))
      ),
    [cartItems, globalDiscountPercentage, selectedTaxes]
  );
  const changeDue =
    cashReceived.trim() && paymentMethod === "efectivo"
      ? cashChange(cartSummary.total, Number(cashReceived))
      : null;

  // Precio según la lista activa (F3); la lista 1 es la general de siempre.
  const priceFor = useCallback(
    (product: DirectSaleProduct) =>
      unitPriceInList(
        activeList,
        product.id,
        resolveDirectSaleUnitPrice(
          product,
          directSaleMarkupPercentage,
          isConsumerFinalSale
        ),
        product.unitOfMeasure === "CAJA" ? (product.unitsPerBox ?? null) : null
      ),
    [activeList, directSaleMarkupPercentage, isConsumerFinalSale]
  );

  useEffect(() => {
    setCartItems((previous) =>
      previous.map((item) => {
        if (item.isUnitPriceEdited) {
          return item;
        }

        const nextUnitPrice = priceFor(item.product);

        return nextUnitPrice === item.unitPrice
          ? item
          : {
              ...item,
              unitPrice: nextUnitPrice,
            };
      })
    );
  }, [priceFor]);

  /** Línea nueva con el peso de la balanza o de la etiqueta. */
  const addWeighedLine = useCallback(
    (product: DirectSaleProduct, kg: number) => {
      const wpu = product.weightPerUnit ?? 0;
      const tracksUnits = Boolean(product.tracksStockUnits);
      setCartItems((previous) => [
        ...previous,
        {
          lineId: `${product.id}-${crypto.randomUUID()}`,
          product,
          variant: null,
          quantity: tracksUnits && wpu > 0 ? kg / wpu : kg,
          weightQuantity: tracksUnits ? kg : null,
          baseUnitPrice: product.price,
          unitPrice: priceFor(product),
          isUnitPriceEdited: false,
          discountPercentage: 0,
          isWholeWheel: false,
          wholeWheelCount: 0,
        },
      ]);
      setErrorMessage(null);
    },
    [priceFor]
  );

  const scaleKg = currentKg(scale.status, scale.reading);

  const addProductToCart = useCallback(
    (product: DirectSaleProduct) => {
      if (product.hasVariants) {
        setVariantProduct(product);
        return;
      }
      if (product.unitOfMeasure === "KG" && scaleKg > 0) {
        addWeighedLine(product, scaleKg);
        return;
      }
      setCartItems((previous) => {
        const existing = previous.find(
          (item) => item.product.id === product.id && !item.variant
        );

        if (existing) {
          return previous.map((item) => {
            if (item.product.id !== product.id || item.variant) {
              return item;
            }

            const nextQuantity = item.quantity + 1;

            return {
              ...item,
              quantity: nextQuantity,
              weightQuantity: null,
            };
          });
        }

        const quantity = 1;
        const unitPrice = priceFor(product);

        return [
          ...previous,
          {
            lineId: `${product.id}-${Date.now()}`,
            product,
            variant: null,
            quantity,
            weightQuantity: null,
            baseUnitPrice: product.price,
            unitPrice,
            isUnitPriceEdited: false,
            discountPercentage: 0,
            isWholeWheel: false,
            wholeWheelCount: 0,
          },
        ];
      });

      setErrorMessage(null);
    },
    [addWeighedLine, priceFor, scaleKg]
  );

  const addVariantToCart = (
    variant: DirectSaleProduct["variants"][number],
    quantity: number
  ) => {
    if (!variantProduct) {
      return;
    }
    const product = variantProduct;
    const unitPrice = priceFor(product);
    setCartItems((previous) => [
      ...previous,
      {
        lineId: `${variant.id}-${crypto.randomUUID()}`,
        product,
        variant,
        quantity,
        weightQuantity: null,
        baseUnitPrice: product.price,
        unitPrice,
        isUnitPriceEdited: false,
        discountPercentage: 0,
        isWholeWheel: false,
        wholeWheelCount: 0,
      },
    ]);
    setErrorMessage(null);
  };

  const playScanErrorBeep = useCallback(() => {
    if (typeof window === "undefined") {
      return;
    }

    try {
      const audioContext = new window.AudioContext();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();
      const startAt = audioContext.currentTime;

      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(880, startAt);

      gainNode.gain.setValueAtTime(0.001, startAt);
      gainNode.gain.exponentialRampToValueAtTime(0.08, startAt + 0.01);
      gainNode.gain.exponentialRampToValueAtTime(0.001, startAt + 0.12);

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);
      oscillator.start(startAt);
      oscillator.stop(startAt + 0.12);
      oscillator.onended = () => {
        audioContext.close().catch(() => null);
      };
    } catch {
      // Ignore audio feedback errors (e.g., browser policies).
    }
  }, []);

  const showScanFeedback = useCallback((message: string) => {
    setScanFeedback(message);

    if (scanFeedbackTimerRef.current !== null) {
      window.clearTimeout(scanFeedbackTimerRef.current);
    }

    scanFeedbackTimerRef.current = window.setTimeout(() => {
      setScanFeedback(null);
      scanFeedbackTimerRef.current = null;
    }, 2200);
  }, []);

  useEffect(
    () => () => {
      if (scanFeedbackTimerRef.current !== null) {
        window.clearTimeout(scanFeedbackTimerRef.current);
      }
    },
    []
  );

  const handleBarcodeScanned = useCallback(
    // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: escaneo valida respuesta, PLU, peso y tipo de producto antes de cobrar
    async (barcode: string) => {
      setScanFeedback(null);

      try {
        // Etiqueta de balanza: busca el producto por su PLU y trae el peso.
        const label = parseScaleLabel(barcode, checkout.scaleLabel);
        const urlParams = new URLSearchParams();
        urlParams.set("barcode", lookupCode(barcode, label));
        urlParams.set("limit", "1");
        urlParams.set("terminalId", selectedTerminalId);

        const response = await fetch(
          `/api/org/${orgSlug}/venta-directa/productos?${urlParams.toString()}`,
          {
            method: "GET",
            cache: "no-store",
          }
        );

        const payload = (await response.json().catch(() => null)) as unknown;

        if (!response.ok) {
          const message =
            payload &&
            typeof payload === "object" &&
            "error" in payload &&
            typeof payload.error === "string"
              ? payload.error
              : "No se pudo buscar el producto por código de barras.";

          setErrorMessage(message);
          showScanFeedback("Error de lectura o búsqueda del código.");
          playScanErrorBeep();
          return;
        }

        const productsFromBarcode = Array.isArray(payload)
          ? (payload as DirectSaleProduct[])
          : [];

        const product = productsFromBarcode[0];

        if (!product) {
          setErrorMessage(
            `No se encontró un producto con el código de barras "${barcode}".`
          );
          showScanFeedback("Código no encontrado.");
          playScanErrorBeep();
          return;
        }

        if (label) {
          if (product.unitOfMeasure !== "KG") {
            setErrorMessage(
              "El PLU de la balanza no corresponde a un producto vendido por kilo."
            );
            showScanFeedback(
              "Producto incompatible con la etiqueta de balanza."
            );
            playScanErrorBeep();
            return;
          }
          const kg = kilosFromLabel(label, priceFor(product));
          if (!(kg > 0)) {
            setErrorMessage(
              "No se puede calcular el peso: revisá el precio por kilo y la etiqueta."
            );
            showScanFeedback("Peso o precio inválido en la etiqueta.");
            playScanErrorBeep();
            return;
          }
          addWeighedLine(product, kg);
        } else {
          addProductToCart(product);
        }
        setErrorMessage(null);
        setScanFeedback(null);
      } catch {
        setErrorMessage(
          "No se pudo procesar el escaneo. Verifica conexión e intenta nuevamente."
        );
        showScanFeedback("Error de lectura o búsqueda del código.");
        playScanErrorBeep();
      }
    },
    [
      addProductToCart,
      addWeighedLine,
      checkout.scaleLabel,
      orgSlug,
      playScanErrorBeep,
      priceFor,
      selectedTerminalId,
      showScanFeedback,
    ]
  );

  const {
    searchInputRef,
    handleSearchInputKeyDown,
    isScanning: isScanningBarcode,
  } = useBarcodeScannerInput({
    searchValue: searchTerm,
    setSearchValue: setSearchTerm,
    onBarcodeScanned: handleBarcodeScanned,
    onScanError: () => {
      setErrorMessage(
        "No se pudo procesar el escaneo. Intenta escanear nuevamente."
      );
      showScanFeedback("Error de lectura o búsqueda del código.");
      playScanErrorBeep();
    },
  });

  const updateCartQuantity = (lineId: string, nextQuantity: number) => {
    setCartItems((previous) =>
      previous
        .map((item) => {
          if (item.lineId !== lineId) {
            return item;
          }

          const safeQuantity = Number.isFinite(nextQuantity)
            ? Math.max(0, nextQuantity)
            : 0;

          return {
            ...item,
            quantity: safeQuantity,
            weightQuantity: item.variant
              ? null
              : resolveWeightQuantity(item.product, safeQuantity),
          };
        })
        .filter((item) => item.quantity > 0)
    );
  };

  const updateCartUnitPrice = (lineId: string, nextUnitPrice: number) => {
    setCartItems((previous) =>
      previous.map((item) => {
        if (item.lineId !== lineId) {
          return item;
        }

        return {
          ...item,
          unitPrice: Number.isFinite(nextUnitPrice)
            ? Math.max(0, nextUnitPrice)
            : 0,
          isUnitPriceEdited: true,
        };
      })
    );
  };

  const updateCartDiscount = (lineId: string, nextDiscount: number) => {
    setCartItems((previous) =>
      previous.map((item) => {
        if (item.lineId !== lineId) {
          return item;
        }

        return {
          ...item,
          discountPercentage: Number.isFinite(nextDiscount)
            ? Math.min(Math.max(0, nextDiscount), 100)
            : 0,
        };
      })
    );
  };

  const removeCartItem = (lineId: string) => {
    setCartItems((previous) =>
      previous.filter((item) => item.lineId !== lineId)
    );
  };

  const toggleWholeWheel = (lineId: string) => {
    const line = cartItems.find((item) => item.lineId === lineId);
    if (
      line &&
      !line.isWholeWheel &&
      wholeUnitWeight(1, line.product.weightPerUnit) === null
    ) {
      toast.error(
        "Configurá el peso por unidad del producto antes de venderlo cerrado."
      );
      return;
    }
    setCartItems((prev) =>
      prev.map((item) => {
        if (item.lineId !== lineId) {
          return item;
        }
        const next = !item.isWholeWheel;
        return {
          ...item,
          isWholeWheel: next,
          wholeWheelCount: next ? 1 : 0,
        };
      })
    );
  };

  const updateWholeWheelCount = (lineId: string, count: number) => {
    setCartItems((prev) =>
      prev.map((item) => {
        if (item.lineId !== lineId) {
          return item;
        }
        const safe = Math.max(1, Math.round(count));
        return { ...item, wholeWheelCount: safe };
      })
    );
  };

  const refreshVariantAvailability = async () => {
    await queryClient.invalidateQueries({
      queryKey: directSaleProductsQueryKey(orgSlug, "", 30).slice(0, 2),
    });

    const variantProducts = Array.from(
      new Map(
        cartItems
          .filter((item) => item.variant)
          .map((item) => [item.product.id, item.product])
      ).values()
    );
    const results = await Promise.allSettled(
      variantProducts.map(async (product) => {
        const params = new URLSearchParams({
          barcode: product.barcode ?? product.sku,
          limit: "1",
          terminalId: selectedTerminalId,
        });
        const response = await fetch(
          `/api/org/${orgSlug}/venta-directa/productos?${params.toString()}`,
          { cache: "no-store" }
        );
        if (!response.ok) {
          throw new Error("No se pudo actualizar el stock del producto.");
        }
        const refreshedProducts =
          (await response.json()) as DirectSaleProduct[];
        return refreshedProducts.find((row) => row.id === product.id) ?? null;
      })
    );
    const updatedProducts = new Map(
      results.flatMap((result) =>
        result.status === "fulfilled" && result.value
          ? [[result.value.id, result.value] as const]
          : []
      )
    );

    setCartItems((previous) =>
      previous.map((item) => {
        const latest = updatedProducts.get(item.product.id);
        if (!(latest && item.variant)) {
          return item;
        }
        const variant = latest.variants.find(
          (row) => row.id === item.variant?.id
        );
        return {
          ...item,
          product: latest,
          variant: variant ?? { ...item.variant, stock: 0 },
        };
      })
    );
  };

  const handleSaleError = async (error: unknown) => {
    const message =
      error instanceof Error
        ? error.message
        : "No se pudo registrar la venta directa.";
    setErrorMessage(message);
    if (STOCK_ERROR_REGEX.test(message)) {
      await refreshVariantAvailability();
    }
  };

  const resetForNextSale = () => {
    setCartItems([]);
    setSearchTerm("");
    form.setValue("customerId", null);
    form.setValue("paymentReference", null);
    form.setValue("cardBrand", null);
    form.setValue("globalDiscountPercentage", 0);
    setCashReceived("");
    form.setValue("shouldPrintTicket", true);
    form.setValue("saleDate", toDateOnlyString(new Date()));
    setActiveListIndex(-1);
    toast.success("Venta registrada. Caja lista para el próximo cliente.");
    requestAnimationFrame(() => searchInputRef.current?.focus());
  };

  const holdCart = () => {
    if (!cartItems.length || isSubmitting || saleInFlightRef.current) {
      return;
    }
    setHeldCarts((previous) => [
      ...previous,
      {
        id: crypto.randomUUID(),
        label: `${new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })} · ${cartItems.length} ítems`,
        items: cartItems,
        values: form.getValues(),
        listIndex: activeListIndex,
        cashReceived,
      },
    ]);
    setCartItems([]);
    setSearchTerm("");
    form.setValue("customerId", null);
    form.setValue("paymentReference", null);
    form.setValue("cardBrand", null);
    form.setValue("globalDiscountPercentage", 0);
    setCashReceived("");
    form.setValue("shouldPrintTicket", true);
    form.setValue("saleDate", toDateOnlyString(new Date()));
    setActiveListIndex(-1);
    requestAnimationFrame(() => searchInputRef.current?.focus());
  };

  const resumeCart = (held: HeldCart) => {
    if (cartItems.length || isSubmitting || saleInFlightRef.current) {
      toast.error(
        "Poné en espera o cobrá la venta actual antes de retomar otra."
      );
      return;
    }
    setCartItems(held.items);
    form.reset(held.values);
    setCashReceived(held.cashReceived);
    setActiveListIndex(held.listIndex);
    setHeldCarts((previous) => previous.filter((item) => item.id !== held.id));
  };

  const onSubmit = form.handleSubmit(
    // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: validar caja, pesos, impuestos y registrar una venta atómica desde UI
    async (values) => {
      if (saleInFlightRef.current) {
        return;
      }
      const validationError = getSaleSubmissionError(
        activeTerminals.length,
        cartItems.length
      );
      if (validationError) {
        setErrorMessage(validationError);
        return;
      }
      if (
        values.paymentMethod === "efectivo" &&
        cashReceived.trim() &&
        cashChange(cartSummary.total, Number(cashReceived)) === null
      ) {
        setErrorMessage(
          "El efectivo recibido debe alcanzar el total a cobrar."
        );
        return;
      }
      if (
        cartItems.some(
          (item) =>
            item.isWholeWheel &&
            wholeUnitWeight(
              item.wholeWheelCount,
              item.product.weightPerUnit
            ) === null
        )
      ) {
        setErrorMessage("Una unidad cerrada tiene cantidad o peso inválido.");
        return;
      }

      saleInFlightRef.current = true;
      setErrorMessage(null);

      try {
        const now = new Date();
        // Si se eligió otra fecha (venta cargada después), se respeta.
        saleConfirmedAtRef.current =
          values.saleDate && values.saleDate !== toDateOnlyString(now)
            ? new Date(
                `${values.saleDate}T${now.toTimeString().slice(0, 8)}`
              ).toISOString()
            : now.toISOString();

        const taxesPayload = selectedTaxes.map((tax) => ({
          taxId: tax.id,
          name: tax.name,
          rate: tax.rate,
        }));

        await createDirectSale.mutateAsync({
          terminalId: values.terminalId,
          customerId: values.customerId ?? null,
          saleDate: saleConfirmedAtRef.current,
          paymentMethod: values.paymentMethod,
          paymentReference: values.paymentReference ?? null,
          cardBrand: values.cardBrand ?? null,
          shouldPrintTicket: values.shouldPrintTicket,
          globalDiscountPercentage: values.globalDiscountPercentage,
          items: cartItems.map((item) => ({
            productId: item.product.id,
            productVariantId: item.variant?.id ?? null,
            quantity: item.isWholeWheel ? item.wholeWheelCount : item.quantity,
            weightQuantity: item.isWholeWheel
              ? wholeUnitWeight(
                  item.wholeWheelCount,
                  item.product.weightPerUnit
                )
              : item.weightQuantity,
            isWholeUnit: item.isWholeWheel,
            unitPrice: item.unitPrice,
            unitOfMeasure: item.product.unitOfMeasure,
            discountPercentage: item.discountPercentage,
          })),
          taxes: taxesPayload.length ? taxesPayload : undefined,
        });

        // La caja queda lista para el próximo cliente.
        resetForNextSale();
      } catch (error) {
        await handleSaleError(error);
      } finally {
        saleInFlightRef.current = false;
      }
    }
  );

  const isSubmitting = createDirectSale.isPending;

  const cycleList = () => {
    if (!checkout.lists.length) {
      toast.info(
        "No hay listas de precio extra. Se cargan en Configuración → Venta directa."
      );
      return;
    }
    setActiveListIndex((index) => nextListIndex(index, checkout.lists.length));
  };

  // F4: pesa la última línea pesable con lo que marca la balanza.
  const weighLastLine = () => {
    const line = [...cartItems]
      .reverse()
      .find((item) => !item.variant && isWeightOrVolumeProduct(item.product));
    if (!line) {
      toast.info("No hay productos pesables en el carrito.");
      return;
    }
    if (scaleKg <= 0) {
      toast.info("La balanza no marca peso (o no está conectada).");
      return;
    }
    const wpu = line.product.weightPerUnit ?? 0;
    const tracksUnits = Boolean(line.product.tracksStockUnits);
    setCartItems((previous) =>
      previous.map((item) =>
        item.lineId === line.lineId
          ? {
              ...item,
              quantity: tracksUnits && wpu > 0 ? scaleKg / wpu : scaleKg,
              weightQuantity: tracksUnits ? scaleKg : null,
            }
          : item
      )
    );
  };

  const confirmAndPrint = () => {
    if (isSubmitting || cartItems.length === 0) {
      return;
    }
    form.setValue("shouldPrintTicket", true);
    onSubmit();
  };

  usePosShortcuts({
    onSearch: () => searchInputRef.current?.focus(),
    onCycleList: cycleList,
    onWeigh: weighLastLine,
    onConfirm: () => confirmAndPrint(),
  });

  return (
    <div className="space-y-6">
      <PosVariantSelector
        onAdd={addVariantToCart}
        onClose={() => setVariantProduct(null)}
        product={variantProduct}
        reservedByVariant={reservedByVariant}
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link href={`/org/${orgSlug}/venta-directa`}>
          <Button size="sm" variant="ghost">
            <ArrowLeft className="h-4 w-4" />
            Volver a Venta Directa
          </Button>
        </Link>
      </div>

      <div className="space-y-1">
        <h1 className="font-heading text-3xl">Nueva venta directa</h1>
        <p className="text-muted-foreground">
          Flujo de caja retail: busca, agrega al carrito y cobra al instante.
        </p>
      </div>

      <Form {...form}>
        <form
          className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]"
          onSubmit={onSubmit}
        >
          <div className="space-y-6">
            <Card>
              <CardHeader className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="font-heading text-2xl">
                      Carrito de compras
                    </CardTitle>
                    <CardDescription>
                      Busca por nombre o SKU y agrega productos en tiempo real.
                    </CardDescription>
                  </div>
                  <Badge variant="secondary">
                    {cartItems.length}{" "}
                    {cartItems.length === 1 ? "ítem" : "ítems"}
                  </Badge>
                </div>

                <div className="relative">
                  <Search className="absolute top-3.5 left-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="h-11 pl-9"
                    disabled={isScanningBarcode}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    onKeyDown={handleSearchInputKeyDown}
                    placeholder="Buscar por nombre/SKU o escanear código de barras"
                    ref={searchInputRef}
                    value={searchTerm}
                  />
                </div>
                <p className="text-muted-foreground text-xs">
                  Escáner USB/HID: escaneá con foco en este campo y Enter agrega
                  +1 al carrito. Las etiquetas de balanza traen el peso solas.
                </p>
                <PosCheckoutBar
                  activeIndex={activeListIndex}
                  lists={checkout.lists}
                  onConnectScale={scale.connect}
                  onCycleList={cycleList}
                  reading={scale.reading}
                  scaleError={scale.error}
                  scaleStatus={scale.status}
                />
                {scanFeedback && (
                  <p className="text-destructive text-xs">{scanFeedback}</p>
                )}
              </CardHeader>

              <CardContent className="space-y-5">
                <div className="space-y-2">
                  <p className="text-muted-foreground text-xs uppercase tracking-wide">
                    Resultados
                  </p>
                  <div className="max-h-64 space-y-2 overflow-y-auto rounded-md border p-3">
                    {shouldSearchProducts ? (
                      <>
                        {products.map((product) => {
                          let hasStock = product.totalQuantity > 0;
                          if (product.tracksStockUnits) {
                            hasStock = (product.totalUnitQuantity ?? 0) > 0;
                          }
                          if (product.hasVariants) {
                            hasStock = product.variants.some(
                              (variant) => variant.stock > 0
                            );
                          }

                          return (
                            <div
                              className={cn(
                                "flex items-center justify-between rounded-md border p-3",
                                !hasStock && "bg-muted/30"
                              )}
                              key={product.id}
                            >
                              <div className="min-w-0">
                                <p className="truncate font-medium text-sm">
                                  {product.name}
                                </p>
                                <p className="truncate text-muted-foreground text-xs">
                                  SKU {product.sku} ·{" "}
                                  {formatCurrency(product.price)} ·{" "}
                                  {getProductStockLabel(product)}
                                </p>
                              </div>
                              <Button
                                className="ml-3"
                                disabled={!hasStock}
                                onClick={() => addProductToCart(product)}
                                size="sm"
                                type="button"
                                variant="outline"
                              >
                                <Plus className="mr-1 h-4 w-4" />
                                {hasStock ? "Agregar" : "Sin stock"}
                              </Button>
                            </div>
                          );
                        })}

                        {!products.length && (
                          <p className="text-muted-foreground text-sm">
                            {isFetchingProducts
                              ? "Buscando productos..."
                              : "No se encontraron productos para esta búsqueda."}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-muted-foreground text-sm">
                        Escribe al menos 2 caracteres para buscar productos.
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  <p className="font-medium text-sm">Productos en carrito</p>

                  {!cartItems.length && (
                    <p className="rounded-md border border-dashed p-4 text-muted-foreground text-sm">
                      No hay productos en el carrito.
                    </p>
                  )}

                  {cartItems.map(
                    // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: existing POS cart branches on quantity, weight and price per product
                    (item) => {
                      const effectiveQuantity = cartEffectiveQuantity(item);
                      const gross = effectiveQuantity * item.unitPrice;
                      const discount = Math.min(
                        Math.max(0, (item.discountPercentage / 100) * gross),
                        Math.max(0, gross)
                      );
                      const subtotal = Math.max(0, gross - discount);
                      const caseQuantity =
                        item.product.unitOfMeasure === "CAJA" &&
                        item.product.unitsPerBox
                          ? splitCaseUnitQuantity(
                              item.quantity,
                              item.product.unitsPerBox
                            )
                          : null;
                      let quantityEditor: React.ReactNode;
                      if (
                        isWeightOrVolumeProduct(item.product) &&
                        item.product.tracksStockUnits
                      ) {
                        quantityEditor = (
                          <div>
                            <p className="mb-1 text-muted-foreground text-xs">
                              Peso (gramos)
                            </p>
                            <Input
                              disabled={item.isWholeWheel}
                              inputMode={item.variant ? "numeric" : "decimal"}
                              max={item.variant?.stock}
                              min={item.variant ? 1 : 0}
                              onChange={(event) => {
                                const kg = Number(event.target.value) / 1000;
                                const weightPerUnit =
                                  item.product.weightPerUnit ?? 0;
                                setCartItems((previous) =>
                                  previous.map((entry) =>
                                    entry.lineId === item.lineId
                                      ? {
                                          ...entry,
                                          quantity:
                                            weightPerUnit > 0
                                              ? kg / weightPerUnit
                                              : kg,
                                          weightQuantity: kg,
                                        }
                                      : entry
                                  )
                                );
                              }}
                              placeholder="Ej: 300"
                              step="1"
                              type="number"
                              value={
                                item.weightQuantity
                                  ? Math.round(item.weightQuantity * 1000)
                                  : ""
                              }
                            />
                          </div>
                        );
                      } else if (caseQuantity && item.product.unitsPerBox) {
                        quantityEditor = (
                          <CaseUnitQuantityFields
                            compact
                            onChange={(quantity) =>
                              updateCartQuantity(item.lineId, quantity)
                            }
                            totalUnits={item.quantity}
                            unitsPerBox={item.product.unitsPerBox}
                          />
                        );
                      } else {
                        quantityEditor = (
                          <div>
                            <p className="mb-1 text-muted-foreground text-xs">
                              Cantidad
                            </p>
                            <Input
                              inputMode={item.variant ? "numeric" : "decimal"}
                              min={0}
                              onChange={(event) =>
                                updateCartQuantity(
                                  item.lineId,
                                  Number(event.target.value)
                                )
                              }
                              step={item.variant ? "1" : "0.01"}
                              type="number"
                              value={item.quantity}
                            />
                          </div>
                        );
                      }
                      let unitPriceLabel = "Precio unitario";
                      if (item.product.unitOfMeasure === "CAJA") {
                        unitPriceLabel = "Precio por caja";
                      } else if (isWeightOrVolumeProduct(item.product)) {
                        unitPriceLabel = "Precio por kilo";
                      }

                      return (
                        <div
                          className="rounded-md border p-3"
                          key={item.lineId}
                        >
                          <div className="mb-2 flex items-start justify-between gap-4">
                            <div className="flex items-start gap-3">
                              <div>
                                <p className="font-medium text-sm">
                                  {item.product.name}
                                  {item.variant &&
                                    ` — ${item.variant.color} / ${item.variant.talle}`}
                                </p>
                                <p className="text-muted-foreground text-xs">
                                  SKU {item.product.sku} · Stock{" "}
                                  {getCartStockLabel(item)}
                                </p>
                              </div>
                              {isWeightOrVolumeProduct(item.product) &&
                                item.product.tracksStockUnits && (
                                  <div className="flex items-center gap-1.5 pt-1">
                                    <Checkbox
                                      checked={item.isWholeWheel}
                                      id={`ww-${item.lineId}`}
                                      onCheckedChange={() =>
                                        toggleWholeWheel(item.lineId)
                                      }
                                    />
                                    <label
                                      className="cursor-pointer text-xs"
                                      htmlFor={`ww-${item.lineId}`}
                                    >
                                      Unidad cerrada
                                    </label>
                                    <div className="h-6 w-14 shrink-0">
                                      {item.isWholeWheel && (
                                        <Input
                                          className="h-6 w-14 text-xs"
                                          inputMode="numeric"
                                          min={1}
                                          onChange={(e) =>
                                            updateWholeWheelCount(
                                              item.lineId,
                                              Number(e.target.value)
                                            )
                                          }
                                          step="1"
                                          type="number"
                                          value={item.wholeWheelCount}
                                        />
                                      )}
                                    </div>{" "}
                                  </div>
                                )}
                            </div>
                            <Button
                              onClick={() => removeCartItem(item.lineId)}
                              size="icon"
                              type="button"
                              variant="ghost"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                          <div className="grid gap-3 md:grid-cols-4">
                            {quantityEditor}
                            <div>
                              <p className="mb-1 text-muted-foreground text-xs">
                                {unitPriceLabel}
                              </p>
                              <Input
                                inputMode="decimal"
                                min={0}
                                onChange={(event) => {
                                  const enteredPrice = Math.max(
                                    0,
                                    Number(event.target.value)
                                  );
                                  const unitPrice =
                                    item.product.unitOfMeasure === "CAJA" &&
                                    item.product.unitsPerBox
                                      ? getPricePerIndividualUnit(
                                          enteredPrice,
                                          item.product.unitsPerBox
                                        )
                                      : enteredPrice;
                                  updateCartUnitPrice(item.lineId, unitPrice);
                                }}
                                step="0.01"
                                type="number"
                                value={
                                  item.product.unitOfMeasure === "CAJA" &&
                                  item.product.unitsPerBox
                                    ? item.unitPrice * item.product.unitsPerBox
                                    : item.unitPrice
                                }
                              />
                            </div>
                            <div>
                              <p className="mb-1 text-muted-foreground text-xs">
                                Descuento %
                              </p>
                              <Input
                                inputMode="decimal"
                                max={100}
                                min={0}
                                onChange={(event) =>
                                  updateCartDiscount(
                                    item.lineId,
                                    Number(event.target.value)
                                  )
                                }
                                step="0.01"
                                type="number"
                                value={item.discountPercentage}
                              />
                            </div>
                            <div className="flex flex-col justify-end">
                              <p className="text-muted-foreground text-xs">
                                Subtotal
                              </p>
                              <p className="font-semibold text-sm">
                                {formatCurrency(subtotal)}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    }
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-4 lg:sticky lg:top-6 lg:self-start">
            <Card className="border-primary/20">
              <CardHeader>
                <CardTitle>Resumen</CardTitle>
                <CardDescription>
                  Total actualizado en tiempo real.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>{formatCurrency(cartSummary.subtotal)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Descuentos</span>
                  <span>-{formatCurrency(cartSummary.totalDiscount)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Impuestos</span>
                  <span>{formatCurrency(cartSummary.totalTaxAmount)}</span>
                </div>
                <div className="flex items-center justify-between border-t pt-2 font-semibold text-base">
                  <span>Total</span>
                  <span>{formatCurrency(cartSummary.total)}</span>
                </div>
                {paymentMethod === "efectivo" && (
                  <div className="space-y-2 border-t pt-3">
                    <label
                      className="block font-medium"
                      htmlFor="pos-cash-received"
                    >
                      Efectivo recibido (opcional)
                    </label>
                    <Input
                      id="pos-cash-received"
                      inputMode="decimal"
                      min={0}
                      onChange={(event) => setCashReceived(event.target.value)}
                      placeholder="Importe entregado"
                      step="0.01"
                      type="number"
                      value={cashReceived}
                    />
                    {changeDue !== null && (
                      <p className="font-semibold">
                        Vuelto: {formatCurrency(changeDue)}
                      </p>
                    )}
                  </div>
                )}

                {errorMessage && (
                  <div className="rounded-md bg-destructive/10 px-3 py-2 text-destructive text-sm">
                    {errorMessage}
                  </div>
                )}

                <Button
                  className="w-full"
                  disabled={isSubmitting || cartItems.length === 0}
                  type="submit"
                >
                  {isSubmitting ? "Registrando venta..." : "Registrar venta"}
                </Button>
                <Button
                  className="w-full"
                  disabled={isSubmitting || !cartItems.length}
                  onClick={holdCart}
                  type="button"
                  variant="outline"
                >
                  Poner carrito en espera
                </Button>
                {heldCarts.length > 0 && (
                  <div className="space-y-2 border-t pt-3">
                    <p className="font-medium">
                      Carritos en espera ({heldCarts.length})
                    </p>
                    {heldCarts.map((held) => (
                      <Button
                        className="w-full justify-start"
                        disabled={isSubmitting || cartItems.length > 0}
                        key={held.id}
                        onClick={() => resumeCart(held)}
                        type="button"
                        variant="secondary"
                      >
                        Retomar {held.label}
                      </Button>
                    ))}
                    <p className="text-muted-foreground text-xs">
                      Solo en esta pestaña; se pierden al recargar. No son
                      pedidos ni reservan stock.
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Datos de la operación</CardTitle>
                <CardDescription>
                  Terminal, cliente y método de pago de la venta.
                </CardDescription>
              </CardHeader>

              <CardContent className="grid gap-4">
                <FormField
                  control={form.control}
                  name="terminalId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Terminal</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value || ""}
                      >
                        <FormControl>
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Selecciona una terminal" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {activeTerminals.map((terminal) => (
                            <SelectItem key={terminal.id} value={terminal.id}>
                              {getTerminalLabel(terminal)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {activeTerminals.length === 0 ? (
                        <p className="text-destructive text-xs">
                          No hay terminales activas. Crea una en Configuración →
                          Terminales POS.
                        </p>
                      ) : null}
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="customerId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Cliente</FormLabel>
                      <Select
                        onValueChange={(value) =>
                          field.onChange(
                            value === "__consumer__" ? null : value
                          )
                        }
                        value={field.value ?? "__consumer__"}
                      >
                        <FormControl>
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Consumidor final" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="__consumer__">
                            Consumidor final
                          </SelectItem>
                          {customers.map((customer) => (
                            <SelectItem key={customer.id} value={customer.id}>
                              {getCustomerLabel(customer)}
                            </SelectItem>
                          ))}
                          {isLoadingCustomers ? (
                            <SelectItem disabled value="__loading_customers__">
                              Cargando clientes...
                            </SelectItem>
                          ) : null}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="paymentMethod"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Método de pago</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value}
                      >
                        <FormControl>
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Método de pago" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {enabledPaymentMethodOptions.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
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
                  name="shouldPrintTicket"
                  render={({ field }) => (
                    <FormItem className="flex items-center justify-between gap-4 rounded-lg border p-4">
                      <FormLabel className="text-base">
                        Imprimir ticket
                      </FormLabel>
                      <FormControl className="shrink-0">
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
                    name="saleDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Fecha de venta</FormLabel>
                        <FormControl>
                          <Input type="date" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="globalDiscountPercentage"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Descuento global (%)</FormLabel>
                        <FormControl>
                          <Input
                            inputMode="decimal"
                            max={100}
                            min={0}
                            onChange={(event) =>
                              field.onChange(Number(event.target.value))
                            }
                            step="0.01"
                            type="number"
                            value={field.value ?? 0}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="paymentReference"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Referencia de pago</FormLabel>
                        <FormControl>
                          <Input
                            onChange={(event) =>
                              field.onChange(event.target.value || null)
                            }
                            placeholder="Nro. operación / ticket"
                            value={field.value ?? ""}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="cardBrand"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Marca de tarjeta</FormLabel>
                        <FormControl>
                          <Input
                            disabled={
                              paymentMethod !== "tarjeta_de_credito" &&
                              paymentMethod !== "tarjeta_de_debito"
                            }
                            onChange={(event) =>
                              field.onChange(event.target.value || null)
                            }
                            placeholder="Visa, Mastercard, ..."
                            value={field.value ?? ""}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {taxes.length > 0 ? (
                  <FormField
                    control={form.control}
                    name="selectedTaxIds"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          Impuestos generales (si el producto no tiene propios)
                        </FormLabel>
                        <div className="space-y-2 rounded-md border p-3">
                          {taxes.map((tax) => (
                            <div
                              className="flex items-center gap-2"
                              key={tax.id}
                            >
                              <Checkbox
                                checked={field.value.includes(tax.id)}
                                id={`pos-tax-${tax.id}`}
                                onCheckedChange={(checked) =>
                                  field.onChange(
                                    checked
                                      ? [...field.value, tax.id]
                                      : field.value.filter(
                                          (id) => id !== tax.id
                                        )
                                  )
                                }
                              />
                              <label htmlFor={`pos-tax-${tax.id}`}>
                                {tax.name} ({tax.rate}%)
                              </label>
                            </div>
                          ))}
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                ) : null}
              </CardContent>
            </Card>
          </div>
        </form>
      </Form>
    </div>
  );
}
