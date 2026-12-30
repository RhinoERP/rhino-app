"use client";

import { CalendarIcon, FloppyDiskIcon, PlusMinus } from "@phosphor-icons/react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronsUpDown,
  FileText,
  MoreHorizontal,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PreSaleCustomerAccount } from "@/components/collections/pre-sale-customer-account";
import { useProductGoalAlerts } from "@/components/product-goals/product-goal-alert";
import { CaseUnitQuantityFields } from "@/components/products/case-unit-quantity-fields";
import { CaseUnitQuantitySummary } from "@/components/products/case-unit-quantity-summary";
import { OperationalWarehouseField } from "@/components/stock/operational-warehouse-field";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Label } from "@/components/ui/label";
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
import { Separator } from "@/components/ui/separator";
import { truncateMoney } from "@/lib/decimal";
import { formatCurrency, formatDateOnly } from "@/lib/format";
import {
  hasActiveBrowserSession,
  openLoginForCurrentPage,
} from "@/lib/supabase/session-client";
import { cn } from "@/lib/utils";
import type { PaymentMethod } from "@/modules/collections/types";
import { getAssignmentsByCustomerAction } from "@/modules/customer-supplier-assignments/actions/get-assignments-by-customer.action";
import type { CustomerSupplierAssignment } from "@/modules/customer-supplier-assignments/types";
import type { Customer } from "@/modules/customers/types";
import {
  formatCaseUnitQuantityCompact,
  getPricePerIndividualUnit,
  splitCaseUnitQuantity,
} from "@/modules/inventory/utils/case-units";
import type { WarehouseOption } from "@/modules/inventory/utils/warehouse-presentation";
import { useOrgSettings } from "@/modules/organizations/hooks/use-org-settings";
import type { OrganizationMember } from "@/modules/organizations/service/members.service";
import type { PriceLevel } from "@/modules/price-levels/types";
import { getPriceListItemsBatchAction } from "@/modules/price-lists/actions/get-price-list-items-batch.action";
import type { PriceListItemBasic } from "@/modules/price-lists/service/price-lists.service";
import { getSaleProductsByWarehouseAction } from "@/modules/sales/actions/get-sale-products-by-warehouse.action";
import { usePreSaleMutation } from "@/modules/sales/hooks/use-pre-sale-mutation";
import { INVOICE_TYPE_OPTIONS } from "@/modules/sales/invoice-type-utils";
import type {
  InvoiceType,
  SaleItemType,
  SaleProduct,
} from "@/modules/sales/types";
import {
  buildPriceLevelAssignment,
  buildProductPriceMap,
  type PriceLevelAssignment,
  resolveAssignment,
} from "@/modules/sales/utils/customer-pre-sale-pricing";
import {
  addDays,
  computeDueDate,
  toDateOnlyString,
} from "@/modules/sales/utils/date";
import { repriceSaleItem } from "@/modules/sales/utils/reprice-sale-item";
import {
  convertToBaseUnits,
  getAvailableUnits,
  getPricePerKg,
  getUnitLabel,
  type InputUnit,
} from "@/modules/sales/utils/sale-calculations";
import { useSalesPriceLists } from "@/modules/sales-price-lists/hooks/use-sales-price-lists";
import {
  buildItemizedTaxPlan,
  type ItemTaxInput,
  removeVatTaxes,
  toFallbackItemTaxes,
} from "@/modules/taxes/item-tax-calculations";
import type { Tax } from "@/modules/taxes/types";
import {
  normalizePreSaleSearch,
  searchPreSaleCustomers,
} from "./pre-sale-customer-search";

type PreSaleFormProps = {
  orgSlug: string;
  canEditUnitPrice?: boolean;
  canReadCollections?: boolean;
  organization: {
    name: string;
    cuit: string | null;
  };
  initialSellerId?: string;
  initialCustomerId?: string;
  initialWarehouseId?: string;
  customers: Customer[];
  sellers: OrganizationMember[];
  products: SaleProduct[];
  taxes: Tax[];
  priceLevels: PriceLevel[];
  warehouses: WarehouseOption[];
};

type ItemState = {
  id: string;
  type: SaleItemType;
  productId: string | null;
  description?: string | null;
  name: string;
  sku: string;
  brand?: string | null;
  quantity: number;
  unitQuantity?: number;
  unitPrice: number;
  // Precio de lista de base, usado solo como referencia
  basePrice: number;
  unitOfMeasure: SaleProduct["unitOfMeasure"];
  tracksStockUnits: boolean;
  unitsPerBox?: number | null;
  averageQuantityPerUnit: number | null;
  weightPerUnit?: number | null;
  totalWeightKg?: number | null;
  pricePerKg?: number;
  discountPercent: number;
  taxes?: ItemTaxInput[];
};

const WEIGHT_AUTO_TOLERANCE = 0.0001;

const isWeightOrVolumeUnit = (
  unitOfMeasure: SaleProduct["unitOfMeasure"]
): boolean =>
  unitOfMeasure === "KG" || unitOfMeasure === "LT" || unitOfMeasure === "MT";

const getMeasurePerUnit = (item: {
  weightPerUnit?: number | null;
  averageQuantityPerUnit?: number | null;
}): number | null => {
  const configuredWeight = item.weightPerUnit;
  if (configuredWeight !== null && configuredWeight !== undefined) {
    return configuredWeight > 0 ? configuredWeight : null;
  }

  const averageQuantity = item.averageQuantityPerUnit;
  if (averageQuantity !== null && averageQuantity !== undefined) {
    return averageQuantity > 0 ? averageQuantity : null;
  }

  return null;
};

const resolveUpdatedMeasureQuantities = (
  item: ItemState,
  validatedQuantity: number
): Pick<ItemState, "unitQuantity" | "totalWeightKg"> => {
  const isWeightOrVolume = isWeightOrVolumeUnit(item.unitOfMeasure);

  if (!isWeightOrVolume) {
    return {
      unitQuantity: validatedQuantity,
      totalWeightKg: null,
    };
  }

  const measurePerUnit = getMeasurePerUnit(item);
  if (!measurePerUnit) {
    const totalWeightKg = item.totalWeightKg ?? null;
    return {
      unitQuantity: totalWeightKg ?? validatedQuantity,
      totalWeightKg,
    };
  }

  const previousAutoWeight = item.quantity * measurePerUnit;
  const currentWeight = item.totalWeightKg ?? null;
  const shouldAutoUpdateWeight =
    currentWeight === null ||
    Math.abs(currentWeight - previousAutoWeight) <= WEIGHT_AUTO_TOLERANCE;
  const totalWeightKg = shouldAutoUpdateWeight
    ? validatedQuantity * measurePerUnit
    : currentWeight;

  return {
    unitQuantity: totalWeightKg ?? validatedQuantity,
    totalWeightKg,
  };
};

const updateItemUnitPrice = (item: ItemState, unitPrice: number): ItemState => {
  if (item.type === "adjustment") {
    return {
      ...item,
      unitPrice,
      basePrice: unitPrice,
    };
  }

  const isWeightOrVolume = isWeightOrVolumeUnit(item.unitOfMeasure);

  return {
    ...item,
    unitPrice,
    basePrice:
      isWeightOrVolume || item.unitOfMeasure === "CAJA"
        ? unitPrice
        : item.basePrice,
    pricePerKg: isWeightOrVolume ? unitPrice : item.pricePerKg,
  };
};

const buildBudgetItem = (
  item: ItemState,
  calculateItemTotals: (entry: ItemState) => { subtotal: number }
) => ({
  sku: item.sku,
  name: item.name,
  brand: item.type === "adjustment" ? null : item.brand || null,
  quantity: item.type === "adjustment" ? 1 : item.quantity,
  unitOfMeasure:
    item.type === "adjustment"
      ? "ajuste"
      : unitOfMeasureLabels[item.unitOfMeasure] || item.unitOfMeasure,
  weightQuantity:
    item.type === "adjustment" ? null : item.totalWeightKg || null,
  unitPrice: item.unitPrice,
  subtotal: calculateItemTotals(item).subtotal,
  discountPercentage:
    item.type === "adjustment" ? null : item.discountPercent || null,
});

const buildBudgetItems = (
  items: ItemState[],
  calculateItemTotals: (item: ItemState) => { subtotal: number }
) => items.map((item) => buildBudgetItem(item, calculateItemTotals));

const formatTaxSummary = (
  taxes: Array<{ name: string; rate: number }>
): string => taxes.map((tax) => `${tax.name} (${tax.rate}%)`).join(", ");

const isIvaItemTax = (tax: ItemTaxInput) =>
  tax.taxCodeSnapshot?.trim().toUpperCase().startsWith("IVA_") ?? false;

const isIvaTax = (tax: Tax) =>
  tax.code?.trim().toUpperCase().startsWith("IVA_") ?? false;

const toManualItemTax = (tax: Tax): ItemTaxInput => ({
  taxId: tax.id,
  name: tax.name,
  rate: tax.rate,
  taxCodeSnapshot: tax.code ?? null,
  source: "manual",
});

const getItemTaxIndicator = (
  item: ItemState,
  fallbackTaxes: Tax[],
  isVatExempt = false
): {
  label: string;
  summary: string;
  variant: "product" | "manual" | "fallback" | "none";
} | null => {
  if (item.type === "adjustment") {
    return null;
  }

  const itemTaxes = isVatExempt
    ? removeVatTaxes(item.taxes ?? [])
    : (item.taxes ?? []);
  const applicableFallbackTaxes = isVatExempt
    ? fallbackTaxes.filter((tax) => !isIvaTax(tax))
    : fallbackTaxes;

  if (itemTaxes.length > 0) {
    const isManualOverride = itemTaxes.some((tax) => tax.source === "manual");

    return {
      label: isManualOverride ? "Impuesto línea" : "Impuesto producto",
      summary: formatTaxSummary(itemTaxes),
      variant: isManualOverride ? "manual" : "product",
    };
  }

  if (applicableFallbackTaxes.length > 0) {
    return {
      label: "Impuesto venta",
      summary: formatTaxSummary(applicableFallbackTaxes),
      variant: "fallback",
    };
  }

  return {
    label: isVatExempt ? "Operación exenta de IVA" : "Sin impuesto",
    summary: "",
    variant: "none",
  };
};

const clampPercentage = (value: number) => Math.min(Math.max(0, value), 100);

const resolveItemWeightQuantity = (item: ItemState): number | null => {
  if (item.type === "adjustment") {
    return null;
  }

  const isWeightOrVolume = isWeightOrVolumeUnit(item.unitOfMeasure);

  if (!isWeightOrVolume) {
    return null;
  }

  const rawWeightQuantity = item.totalWeightKg ?? item.unitQuantity ?? null;
  if (
    rawWeightQuantity === null ||
    !Number.isFinite(rawWeightQuantity) ||
    rawWeightQuantity <= 0
  ) {
    return null;
  }

  return rawWeightQuantity;
};

const buildPreSaleItemPayload = (
  item: ItemState,
  calculateItemTotals: (entry: ItemState) => { discount: number }
) => {
  const isAdjustment = item.type === "adjustment";
  const { discount } = calculateItemTotals(item);

  return {
    type: item.type,
    productId: isAdjustment ? null : item.productId,
    description: isAdjustment ? item.name : null,
    quantity: isAdjustment ? 1 : item.quantity,
    weightQuantity: resolveItemWeightQuantity(item),
    unitPrice: item.unitPrice,
    unitOfMeasure: isAdjustment ? "UN" : item.unitOfMeasure,
    basePrice: item.basePrice,
    discountAmount: isAdjustment ? 0 : Math.max(0, discount),
    discountPercentage: isAdjustment
      ? 0
      : clampPercentage(item.discountPercent),
    taxes:
      !isAdjustment && item.taxes?.length
        ? item.taxes.map((tax) => ({
            taxId: tax.taxId,
            name: tax.name,
            rate: tax.rate,
            taxCodeSnapshot: tax.taxCodeSnapshot ?? null,
            source: tax.source ?? "product",
          }))
        : undefined,
  };
};

const invoiceTypeOptions: { value: InvoiceType; label: string }[] =
  INVOICE_TYPE_OPTIONS;
const paymentMethodOptions: {
  value: Exclude<PaymentMethod, "cheque_endosado">;
  label: string;
}[] = [
  { value: "efectivo", label: "Efectivo" },
  { value: "tarjeta_de_credito", label: "Tarjeta de crédito" },
  { value: "tarjeta_de_debito", label: "Tarjeta de débito" },
  { value: "transferencia", label: "Transferencia" },
  { value: "cheque", label: "Cheque" },
  { value: "deposito", label: "Depósito" },
  { value: "e-cheq", label: "E-Cheq" },
];

const textareaBaseClasses =
  "min-h-[64px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50";

const finishSectionButtonClasses =
  "h-11 w-full border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 hover:text-blue-900 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-200 dark:hover:bg-blue-900";

function scrollToSectionTop(sectionId: string) {
  // Wait for the collapsed layout before calculating the section position.
  requestAnimationFrame(() => {
    document.getElementById(sectionId)?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "start",
    });
  });
}

const unitOfMeasureLabels: Record<SaleProduct["unitOfMeasure"], string> = {
  UN: "unidad",
  KG: "kg",
  LT: "lt",
  MT: "m",
  CAJA: "caja",
};

const formatPriceByMeasure = (
  price: number,
  unitOfMeasure: SaleProduct["unitOfMeasure"],
  unitsPerBox: number | null = null
): string => {
  if (unitOfMeasure === "CAJA" && unitsPerBox && unitsPerBox > 0) {
    return `${formatCurrency(getPricePerIndividualUnit(price, unitsPerBox))} x unidad`;
  }

  return `${formatCurrency(price)} x ${unitOfMeasureLabels[unitOfMeasure]}`;
};

const formatStockQuantity = (value: number): string =>
  value.toLocaleString("es-AR", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  });

const formatProductStock = (product: SaleProduct): string => {
  const totalQuantity = product.totalQuantity ?? 0;
  const unitLabel = unitOfMeasureLabels[product.unitOfMeasure];

  if (product.unitOfMeasure === "CAJA" && product.unitsPerBox) {
    const quantity = splitCaseUnitQuantity(totalQuantity, product.unitsPerBox);
    return `Stock ${quantity.boxes} caja(s) · ${quantity.units} un.`;
  }

  if (product.tracksStockUnits && product.totalUnitQuantity !== null) {
    return `Stock ${formatStockQuantity(product.totalUnitQuantity)} un. · ${formatStockQuantity(totalQuantity)} ${unitLabel}`;
  }

  return `Stock ${formatStockQuantity(totalQuantity)} ${unitLabel}`;
};

const getModifierKey = (): string => {
  if (typeof window !== "undefined") {
    return navigator.platform.toUpperCase().includes("MAC") ? "⌘" : "Ctrl";
  }
  return "Ctrl";
};

function buildSellerLabel(member: OrganizationMember): string {
  if (member.user?.name) {
    return member.user.name;
  }

  if (member.user?.email) {
    return member.user.email;
  }

  return "Usuario sin nombre";
}

function composePaymentObservations(
  observations: string,
  options: Array<{ value: string; label: string }>,
  paymentMethod: string
): string {
  const paymentLabel =
    options.find((option) => option.value === paymentMethod)?.label ??
    paymentMethod;
  const paymentHint = `[Método de pago sugerido: ${paymentLabel}]`;
  const normalizedObservations = observations.trim();
  return normalizedObservations
    ? `${paymentHint}\n${normalizedObservations}`
    : paymentHint;
}

const toSearchTokens = (value: string) => {
  const normalized = normalizePreSaleSearch(value);
  if (!normalized) {
    return [];
  }
  return normalized.split(" ").filter(Boolean);
};

const matchesProductSearch = (product: SaleProduct, searchTokens: string[]) => {
  if (searchTokens.length === 0) {
    return true;
  }

  const nameTokens = toSearchTokens(product.name);
  const sku = normalizePreSaleSearch(product.sku);

  return searchTokens.every((token) => {
    if (sku.includes(token)) {
      return true;
    }
    return nameTokens.some((word) => word.startsWith(token));
  });
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: UI form composition requires several hooks and handlers
export function PreSaleForm({
  orgSlug,
  canEditUnitPrice = false,
  canReadCollections = false,
  organization,
  initialSellerId,
  initialCustomerId,
  initialWarehouseId,
  customers,
  sellers,
  products: initialProducts,
  taxes,
  priceLevels,
  warehouses,
}: PreSaleFormProps) {
  const router = useRouter();
  const productGoalAlerts = useProductGoalAlerts(orgSlug, "sale");
  const [customerId, setCustomerId] = useState<string>(initialCustomerId ?? "");
  const [warehouseId, setWarehouseId] = useState<string>(
    initialWarehouseId ?? warehouses[0]?.id ?? ""
  );
  const [products, setProducts] = useState<SaleProduct[]>(initialProducts);
  const [isLoadingWarehouseStock, setIsLoadingWarehouseStock] = useState(false);
  const warehouseRequestRef = useRef(0);
  const [sellerId, setSellerId] = useState<string>("");
  const [selectedPriceLevelId, setSelectedPriceLevelId] = useState<string>("");
  const [productPrices, setProductPrices] = useState<Map<string, number>>(
    new Map()
  );
  const [_isLoadingPrices, setIsLoadingPrices] = useState(false);
  const [customerAssignments, setCustomerAssignments] = useState<
    CustomerSupplierAssignment[]
  >([]);
  const [supplierPriceListItems, setSupplierPriceListItems] = useState<
    Map<string, Map<string, PriceListItemBasic>>
  >(new Map());
  const [inputUnit, setInputUnit] = useState<InputUnit>("UNITS");
  const [selectedCaseTotalUnits, setSelectedCaseTotalUnits] = useState(0);
  const [saleDate, setSaleDate] = useState<Date>(new Date());
  const [expirationDays, setExpirationDays] = useState<number | null>(null);
  const [invoiceType, setInvoiceType] = useState<InvoiceType>("NOTA_DE_VENTA");
  const [isVatExempt, setIsVatExempt] = useState(false);
  const [hasAdvance, setHasAdvance] = useState(false);
  const [advancePercentage, setAdvancePercentage] = useState<number | null>(
    null
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("efectivo");
  const [observations, setObservations] = useState<string>("");

  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [selectedQuantity, setSelectedQuantity] = useState<number>(0);
  const [isProductPickerOpen, setIsProductPickerOpen] = useState(false);
  const [productSearch, setProductSearch] = useState<string>("");
  const [supplierFilter, setSupplierFilter] = useState<string>("");
  const [brandFilter, setBrandFilter] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [isSupplierFilterOpen, setIsSupplierFilterOpen] = useState(false);
  const [isBrandFilterOpen, setIsBrandFilterOpen] = useState(false);
  const [isCategoryFilterOpen, setIsCategoryFilterOpen] = useState(false);
  const [isCustomerPickerOpen, setIsCustomerPickerOpen] = useState(false);
  const [isSellerPickerOpen, setIsSellerPickerOpen] = useState(false);
  const [isTaxesPickerOpen, setIsTaxesPickerOpen] = useState(false);
  const [openItemTaxPickerId, setOpenItemTaxPickerId] = useState<string | null>(
    null
  );
  const [selectedTaxIds, setSelectedTaxIds] = useState<string[]>([]);
  const [didInitializeFavoriteTaxes, setDidInitializeFavoriteTaxes] =
    useState(false);
  const [globalDiscountPercent, setGlobalDiscountPercent] = useState<number>(0);

  const [items, setItems] = useState<ItemState[]>([]);
  const [collapsedItemIds, setCollapsedItemIds] = useState<Set<string>>(
    () => new Set()
  );
  const [customerDetailsCollapsed, setCustomerDetailsCollapsed] =
    useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [showSaveConfirmation, setShowSaveConfirmation] = useState(false);
  const [showSessionExpiredDialog, setShowSessionExpiredDialog] =
    useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const { createPreSale } = usePreSaleMutation(orgSlug);

  const sellerOptions = useMemo(
    () =>
      sellers
        .filter(
          (member) =>
            Boolean(member.user_id) && member.is_active && !member.disabled_at
        )
        .map((member) => ({
          id: member.user_id,
          label: buildSellerLabel(member),
        })),
    [sellers]
  );

  const filteredCustomers = useMemo(() => {
    if (!sellerId) {
      return customers;
    }

    return customers.filter((customer) => {
      if (customer.assigned_seller_id === sellerId) {
        return true;
      }
      if (
        customer.assigned_seller_id === null ||
        customer.assigned_seller_id === undefined
      ) {
        return true;
      }
      return false;
    });
  }, [customers, sellerId]);

  const customerSearchResults = useMemo(
    () => searchPreSaleCustomers(filteredCustomers, customerSearch),
    [customerSearch, filteredCustomers]
  );

  useEffect(() => {
    if (sellerId || sellerOptions.length === 0) {
      return;
    }

    const preferredSellerId =
      initialSellerId &&
      sellerOptions.some((sellerOption) => sellerOption.id === initialSellerId)
        ? initialSellerId
        : sellerOptions[0].id;

    setSellerId(preferredSellerId);
  }, [initialSellerId, sellerId, sellerOptions]);

  const { data: salesPriceLists = [] } = useSalesPriceLists(orgSlug);
  const { data: orgSettings } = useOrgSettings(orgSlug);
  const featureEnabled = orgSettings?.configurable_price_lists_enabled ?? false;
  const enabledPaymentMethodOptions = useMemo(() => {
    const enabled = orgSettings?.sales_enabled_payment_methods ?? [];
    if (enabled.length === 0) {
      return paymentMethodOptions;
    }
    return paymentMethodOptions.filter((method) =>
      enabled.includes(method.value)
    );
  }, [orgSettings?.sales_enabled_payment_methods]);

  useEffect(() => {
    if (!orgSettings?.due_days_enabled) {
      return;
    }
    const customer = customers.find((c) => c.id === customerId);
    const days =
      typeof customer?.due_days === "number"
        ? customer.due_days
        : (orgSettings.due_days_default ?? null);
    if (days !== null) {
      setExpirationDays(days);
    }
  }, [customerId, orgSettings, customers]);

  const selectedCustomer = customers.find(
    (customer) => customer.id === customerId
  );
  const selectedCustomerLabel =
    selectedCustomer?.fantasy_name ||
    selectedCustomer?.business_name ||
    "Sin cliente";
  const customerLevel = useMemo(() => {
    if (!selectedCustomer?.price_level_id) {
      return null;
    }
    return (
      priceLevels.find(
        (level) => level.id === selectedCustomer.price_level_id
      ) ?? null
    );
  }, [selectedCustomer, priceLevels]);

  const customerAdjustment = useMemo(() => {
    if (!selectedCustomer?.sales_price_list_id) {
      return null;
    }
    return (
      salesPriceLists.find(
        (list) => list.id === selectedCustomer.sales_price_list_id
      ) ?? null
    );
  }, [selectedCustomer, salesPriceLists]);

  // Per-supplier level + adjustment map derived from customer assignments (only when feature enabled)
  const supplierAssignmentMap = useMemo(() => {
    const map = new Map<string, PriceLevelAssignment>();
    for (const assignment of customerAssignments) {
      if (!(assignment.price_level_id || assignment.sales_price_list_id)) {
        continue;
      }
      map.set(
        assignment.supplier_id,
        resolveAssignment(assignment, priceLevels, salesPriceLists)
      );
    }
    return map;
  }, [customerAssignments, priceLevels, salesPriceLists]);

  // Fetch assignments + purchase price list items when customer changes
  useEffect(() => {
    setCustomerAssignments([]);
    setSupplierPriceListItems(new Map());
    if (!(customerId && featureEnabled)) {
      return;
    }

    let cancelled = false;

    getAssignmentsByCustomerAction(orgSlug, customerId)
      .then((fetched) => {
        if (cancelled) {
          return;
        }
        setCustomerAssignments(fetched);

        const priceListIds = fetched
          .map((a) => a.price_list_id)
          .filter((id): id is string => id != null);

        if (priceListIds.length === 0) {
          return;
        }

        getPriceListItemsBatchAction(orgSlug, priceListIds)
          .then((itemsByListId) => {
            if (cancelled) {
              return;
            }
            const supplierMap = new Map<
              string,
              Map<string, PriceListItemBasic>
            >();
            for (const row of fetched) {
              if (!row.price_list_id) {
                continue;
              }
              const listItems = itemsByListId[row.price_list_id] ?? [];
              supplierMap.set(
                row.supplier_id,
                new Map(listItems.map((it) => [it.productId, it]))
              );
            }
            setSupplierPriceListItems(supplierMap);
          })
          .catch(() => {
            if (!cancelled) {
              setSupplierPriceListItems(new Map());
            }
          });
      })
      .catch(() => {
        if (!cancelled) {
          setCustomerAssignments([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [orgSlug, customerId, featureEnabled]);

  // Calculate product prices when customer or price level changes
  useEffect(() => {
    if (products.length === 0) {
      setProductPrices(new Map());
      return;
    }

    setIsLoadingPrices(true);
    try {
      // If the customer has an explicitly-assigned level and/or adjustment, use it
      // regardless of is_active or valid_from — same principle as supplier assignments.
      const fallback: PriceLevelAssignment = buildPriceLevelAssignment(
        customerLevel,
        customerAdjustment
      );

      const overrideLevel = selectedPriceLevelId
        ? (priceLevels.find((pl) => pl.id === selectedPriceLevelId) ?? null)
        : null;

      setProductPrices(
        buildProductPriceMap({
          products,
          supplierAssignmentMap,
          supplierPriceListItems,
          fallback,
          overrideLevel,
        })
      );
    } catch (priceError) {
      console.error("Error calculating product prices:", priceError);
      // Fallback to base prices
      const fallbackMap = new Map(products.map((p) => [p.id, p.price]));
      setProductPrices(fallbackMap);
    } finally {
      setIsLoadingPrices(false);
    }
  }, [
    products,
    customerLevel,
    customerAdjustment,
    supplierAssignmentMap,
    supplierPriceListItems,
    selectedPriceLevelId,
    priceLevels,
  ]);

  // Update items when product prices change
  useEffect(() => {
    if (items.length === 0 || productPrices.size === 0) {
      return;
    }

    setItems((prevItems) =>
      prevItems.map((item) => {
        if (item.type !== "product" || !item.productId) {
          return item;
        }

        const adjustedPrice = productPrices.get(item.productId);
        if (adjustedPrice === undefined) {
          return item;
        }

        return repriceSaleItem(item, adjustedPrice);
      })
    );
  }, [productPrices, items.length]);

  const supplierOptions = useMemo(() => {
    const options = new Map<string, string>();

    for (const product of products) {
      if (product.supplierId && product.supplierName) {
        options.set(product.supplierId, product.supplierName);
      }
    }

    return Array.from(options.entries())
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [products]);

  const categoryOptions = useMemo(() => {
    const options = new Map<string, string>();

    for (const product of products) {
      if (product.categoryId && product.categoryName) {
        options.set(product.categoryId, product.categoryName);
      }
    }

    return Array.from(options.entries())
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [products]);

  const brandOptions = useMemo(() => {
    const brands = new Set<string>();
    const baseFilteredProducts = supplierFilter
      ? products.filter((p) => p.supplierId === supplierFilter)
      : products;

    for (const product of baseFilteredProducts) {
      const brand = product.brand?.trim();
      if (brand) {
        brands.add(brand);
      }
    }

    return Array.from(brands).sort((a, b) => a.localeCompare(b));
  }, [products, supplierFilter]);

  const filteredProducts = useMemo(
    () =>
      products.filter((product) => {
        const normalizedBrand = product.brand?.trim() ?? "";

        if (supplierFilter && product.supplierId !== supplierFilter) {
          return false;
        }

        if (brandFilter && normalizedBrand !== brandFilter) {
          return false;
        }

        if (categoryFilter && product.categoryId !== categoryFilter) {
          return false;
        }

        return true;
      }),
    [brandFilter, categoryFilter, products, supplierFilter]
  );

  const productSearchTokens = useMemo(
    () => toSearchTokens(productSearch),
    [productSearch]
  );

  const searchedProducts = useMemo(
    () =>
      filteredProducts.filter((product) =>
        matchesProductSearch(product, productSearchTokens)
      ),
    [filteredProducts, productSearchTokens]
  );

  const selectedProduct = products.find((p) => p.id === selectedProductId);
  const availableUnits = useMemo(
    () => getAvailableUnits(selectedProduct),
    [selectedProduct]
  );

  useEffect(() => {
    if (selectedProduct?.unitOfMeasure === "CAJA") {
      if (inputUnit !== "UNITS") {
        setInputUnit("UNITS");
      }
      return;
    }
    if (selectedProduct && !availableUnits.includes(inputUnit)) {
      setInputUnit(availableUnits[0] ?? "UNITS");
    }
  }, [selectedProduct, availableUnits, inputUnit]);

  const supplierFilterLabel = useMemo(() => {
    if (!supplierFilter) {
      return "Todos";
    }
    return supplierOptions.find((option) => option.id === supplierFilter)
      ?.label;
  }, [supplierFilter, supplierOptions]);

  const brandFilterLabel = useMemo(() => {
    if (!brandFilter) {
      return "Todas";
    }
    return brandOptions.find((brand) => brand === brandFilter) ?? "Todas";
  }, [brandFilter, brandOptions]);

  const categoryFilterLabel = useMemo(() => {
    if (!categoryFilter) {
      return "Todas";
    }
    return categoryOptions.find((option) => option.id === categoryFilter)
      ?.label;
  }, [categoryFilter, categoryOptions]);

  const selectedTaxes = useMemo(
    () =>
      taxes
        .filter(
          (tax) =>
            selectedTaxIds.includes(tax.id) && !(isVatExempt && isIvaTax(tax))
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [isVatExempt, selectedTaxIds, taxes]
  );

  useEffect(() => {
    if (didInitializeFavoriteTaxes || taxes.length === 0) {
      return;
    }

    const settingsTaxIds = orgSettings?.sales_default_tax_ids ?? [];
    const validSettingsTaxIds = settingsTaxIds.filter((taxId) =>
      taxes.some((tax) => tax.id === taxId)
    );

    if (validSettingsTaxIds.length > 0) {
      setSelectedTaxIds(validSettingsTaxIds);
      setDidInitializeFavoriteTaxes(true);
      return;
    }

    const favoriteSalesTaxIds = taxes
      .filter((tax) => Boolean(tax.is_favorite_sales))
      .map((tax) => tax.id);

    if (favoriteSalesTaxIds.length > 0) {
      setSelectedTaxIds(favoriteSalesTaxIds);
    }

    setDidInitializeFavoriteTaxes(true);
  }, [didInitializeFavoriteTaxes, taxes, orgSettings?.sales_default_tax_ids]);

  useEffect(() => {
    const defaultInvoiceType = orgSettings?.sales_default_invoice_type;
    if (defaultInvoiceType) {
      setInvoiceType(defaultInvoiceType);
    }
  }, [orgSettings?.sales_default_invoice_type]);

  useEffect(() => {
    const defaultPaymentMethod = orgSettings?.sales_default_payment_method;
    if (defaultPaymentMethod && defaultPaymentMethod !== "qr") {
      setPaymentMethod(defaultPaymentMethod);
    }
  }, [orgSettings?.sales_default_payment_method]);

  useEffect(() => {
    if (
      enabledPaymentMethodOptions.some(
        (method) => method.value === paymentMethod
      )
    ) {
      return;
    }
    setPaymentMethod(enabledPaymentMethodOptions[0]?.value ?? "efectivo");
  }, [enabledPaymentMethodOptions, paymentMethod]);

  const calculateItemTotals = useCallback((item: ItemState) => {
    if (item.type === "adjustment") {
      const subtotal = Number(item.unitPrice) || 0;
      return { gross: subtotal, discount: 0, subtotal };
    }

    const isWeightOrVolume = isWeightOrVolumeUnit(item.unitOfMeasure);

    let gross: number;
    if (item.totalWeightKg && item.pricePerKg && isWeightOrVolume) {
      gross = item.totalWeightKg * item.pricePerKg;
    } else {
      gross = (item.unitQuantity ?? item.quantity) * item.unitPrice;
    }

    const discount = Math.min(
      Math.max(0, (item.discountPercent / 100) * gross),
      Math.max(0, gross)
    );
    const subtotal = Math.max(0, gross - discount);

    return { gross, discount, subtotal };
  }, []);

  const totals = useMemo(() => {
    const aggregated = items.reduce(
      (acc, item) => {
        const { discount, subtotal } = calculateItemTotals(item);
        const isProduct = item.type === "product";
        return {
          subtotal: acc.subtotal + subtotal,
          totalUnits: acc.totalUnits + (isProduct ? item.quantity : 0),
          lineDiscountAmount:
            acc.lineDiscountAmount + (isProduct ? discount : 0),
          totalItems: acc.totalItems + (isProduct ? 1 : 0),
          adjustmentsTotal: acc.adjustmentsTotal + (isProduct ? 0 : subtotal),
        };
      },
      {
        subtotal: 0,
        totalUnits: 0,
        lineDiscountAmount: 0,
        totalItems: 0,
        adjustmentsTotal: 0,
      }
    );

    // Apply global discount to subtotal (before taxes)
    const globalDiscountAmount = Math.min(
      Math.max(0, (globalDiscountPercent / 100) * aggregated.subtotal),
      Math.max(0, aggregated.subtotal)
    );
    const subtotalAfterDiscount = Math.max(
      0,
      aggregated.subtotal - globalDiscountAmount
    );

    const taxPlan = buildItemizedTaxPlan({
      lines: items.map((item) => {
        const itemTaxes = item.type === "product" ? item.taxes : undefined;
        return {
          lineId: item.id,
          productId: item.type === "product" ? item.productId : null,
          netAmount: calculateItemTotals(item).subtotal,
          taxes:
            isVatExempt && itemTaxes ? removeVatTaxes(itemTaxes) : itemTaxes,
        };
      }),
      globalDiscountAmount,
      fallbackTaxes: toFallbackItemTaxes(
        selectedTaxes.map((tax) => ({
          taxId: tax.id,
          name: tax.name,
          rate: tax.rate,
          taxCodeSnapshot: tax.code ?? null,
        }))
      ),
    });

    const taxDetails = taxPlan.aggregateTaxes.map((tax) => ({
      tax: {
        id: tax.taxId ?? `${tax.name}-${tax.rate}`,
        name: tax.name,
        rate: tax.rate,
      },
      amount: tax.taxAmount,
    }));

    const totalTaxAmount = taxPlan.totalTaxAmount;

    const total = subtotalAfterDiscount + totalTaxAmount;
    const totalDiscountAmount =
      aggregated.lineDiscountAmount + globalDiscountAmount;

    return {
      totalUnits: aggregated.totalUnits,
      subtotal: aggregated.subtotal,
      subtotalAfterDiscount,
      totalItems: aggregated.totalItems,
      adjustmentsTotal: aggregated.adjustmentsTotal,
      taxDetails,
      totalTaxAmount,
      lineDiscountAmount: aggregated.lineDiscountAmount,
      globalDiscountAmount,
      totalDiscountAmount,
      total,
    };
  }, [
    items,
    selectedTaxes,
    globalDiscountPercent,
    calculateItemTotals,
    isVatExempt,
  ]);

  const saleDateString = useMemo(() => toDateOnlyString(saleDate), [saleDate]);
  const normalizedExpirationDays =
    typeof expirationDays === "number" && !Number.isNaN(expirationDays)
      ? expirationDays
      : null;
  const expirationDateString = useMemo(() => {
    if (normalizedExpirationDays !== null) {
      return addDays(saleDateString, normalizedExpirationDays);
    }
    return null;
  }, [saleDateString, normalizedExpirationDays]);

  const dueDate = useMemo(
    () =>
      computeDueDate(
        saleDateString,
        expirationDateString || null,
        normalizedExpirationDays
      ),
    [saleDateString, expirationDateString, normalizedExpirationDays]
  );

  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Supports normal, measured and box-based product additions in the shared form.
  const handleAddItem = () => {
    if (!selectedProductId) {
      setError("Selecciona un producto para agregarlo");
      return;
    }

    const product = products.find((p) => p.id === selectedProductId);

    if (!product) {
      setError("Producto no encontrado");
      return;
    }

    const isCaseProduct = product.unitOfMeasure === "CAJA";
    const invalidCaseQuantity =
      !Number.isSafeInteger(selectedCaseTotalUnits) ||
      selectedCaseTotalUnits <= 0 ||
      !Number.isSafeInteger(product.unitsPerBox) ||
      (product.unitsPerBox ?? 0) <= 0;
    const invalidQuantity = isCaseProduct
      ? invalidCaseQuantity
      : !selectedQuantity || selectedQuantity <= 0;
    if (invalidQuantity) {
      setError("La cantidad debe ser mayor a 0");
      return;
    }

    const listedPrice = productPrices.get(product.id) ?? product.price;
    const baseQuantity = isCaseProduct
      ? selectedCaseTotalUnits
      : convertToBaseUnits(selectedQuantity, inputUnit, product);
    const adjustedPrice = isCaseProduct
      ? getPricePerIndividualUnit(listedPrice, product.unitsPerBox ?? 0)
      : listedPrice;

    const unitOfMeasure = product.unitOfMeasure;
    const measurePerUnit = getMeasurePerUnit(product);
    const isWeightOrVolume = isWeightOrVolumeUnit(unitOfMeasure);

    let unitQuantity: number;
    let totalWeight: number | null = null;

    if (isWeightOrVolume && measurePerUnit) {
      unitQuantity = baseQuantity * measurePerUnit;
      totalWeight = unitQuantity;
    } else {
      unitQuantity = baseQuantity;
    }

    const pricePerKg = getPricePerKg(unitOfMeasure, adjustedPrice);
    const unitPrice = adjustedPrice;

    setCollapsedItemIds((current) => {
      const next = new Set(current);
      next.delete(product.id);
      return next;
    });
    setItems((prev) => {
      const exists = prev.find(
        (item) => item.type === "product" && item.productId === product.id
      );

      if (exists) {
        const existingQuantity = exists.quantity;
        const newQuantity = existingQuantity + baseQuantity;
        let newUnitQuantity: number;
        let newTotalWeight: number | null = null;

        if (isWeightOrVolume && measurePerUnit) {
          const previousAutoWeight = existingQuantity * measurePerUnit;
          const existingWeight = exists.totalWeightKg ?? null;
          const existingWeightValue = existingWeight ?? 0;
          const shouldAutoUpdateWeight =
            existingWeight === null ||
            Math.abs(existingWeight - previousAutoWeight) <=
              WEIGHT_AUTO_TOLERANCE;

          newTotalWeight = shouldAutoUpdateWeight
            ? newQuantity * measurePerUnit
            : existingWeightValue + baseQuantity * measurePerUnit;
          newUnitQuantity = newTotalWeight;
        } else {
          newUnitQuantity = newQuantity;
        }

        return prev.map((item) =>
          item.id === exists.id
            ? {
                ...item,
                quantity: newQuantity,
                unitQuantity: newUnitQuantity,
                unitPrice,
                basePrice: adjustedPrice,
                totalWeightKg: newTotalWeight,
                pricePerKg,
                unitOfMeasure: product.unitOfMeasure,
                tracksStockUnits: product.tracksStockUnits,
                unitsPerBox: product.unitsPerBox,
                weightPerUnit: product.weightPerUnit,
                taxes: product.taxes ?? [],
              }
            : item
        );
      }

      return [
        ...prev,
        {
          id: product.id,
          type: "product",
          productId: product.id,
          description: null,
          name: product.name,
          sku: product.sku,
          brand: product.brand,
          quantity: baseQuantity,
          unitQuantity,
          unitPrice,
          basePrice: adjustedPrice,
          unitOfMeasure: product.unitOfMeasure,
          tracksStockUnits: product.tracksStockUnits,
          unitsPerBox: product.unitsPerBox,
          averageQuantityPerUnit: product.averageQuantityPerUnit,
          weightPerUnit: product.weightPerUnit,
          totalWeightKg: totalWeight,
          pricePerKg,
          discountPercent: 0,
          taxes: product.taxes ?? [],
        },
      ];
    });

    setSelectedProductId("");
    setSelectedQuantity(0);
    setSelectedCaseTotalUnits(0);
    setInputUnit("UNITS");
    setError(null);
  };

  const handleAddAdjustment = () => {
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `adjustment-${Date.now()}`;

    setItems((prev) => [
      ...prev,
      {
        id,
        type: "adjustment",
        productId: null,
        description: "Ajuste manual",
        name: "Ajuste manual",
        sku: "AJUSTE",
        brand: null,
        quantity: 1,
        unitQuantity: 1,
        unitPrice: 0,
        basePrice: 0,
        unitOfMeasure: "UN",
        tracksStockUnits: false,
        averageQuantityPerUnit: null,
        weightPerUnit: null,
        totalWeightKg: null,
        pricePerKg: undefined,
        discountPercent: 0,
      },
    ]);
  };

  const handleAdjustmentNameChange = (itemId: string, value: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? {
              ...item,
              name: value,
              description: value,
            }
          : item
      )
    );
  };

  const handleRemoveItem = (itemId: string) => {
    setItems((prev) => prev.filter((item) => item.id !== itemId));
    setCollapsedItemIds((current) => {
      const next = new Set(current);
      next.delete(itemId);
      return next;
    });
  };

  const handleUpdateItemQuantity = (itemId: string, quantity: number) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId || item.type === "adjustment") {
          return item;
        }

        const validatedQuantity = Math.max(0, quantity);
        const { unitQuantity, totalWeightKg } = resolveUpdatedMeasureQuantities(
          item,
          validatedQuantity
        );

        return {
          ...item,
          quantity: validatedQuantity,
          unitQuantity,
          totalWeightKg,
        };
      })
    );
  };

  const handleUpdateItemMeasure = (
    itemId: string,
    measureQuantity: number | null
  ) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId || item.type === "adjustment") {
          return item;
        }

        if (!isWeightOrVolumeUnit(item.unitOfMeasure)) {
          return item;
        }

        const validatedMeasure =
          measureQuantity === null ? null : Math.max(0, measureQuantity);

        return {
          ...item,
          unitQuantity: validatedMeasure ?? item.quantity,
          totalWeightKg: validatedMeasure,
        };
      })
    );
  };

  const handleUpdateItemUnitPrice = (itemId: string, unitPrice: number) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId ? updateItemUnitPrice(item, unitPrice) : item
      )
    );
  };

  const handleUpdateItemDiscountPercent = (
    itemId: string,
    discountPercent: number
  ) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId || item.type === "adjustment") {
          return item;
        }

        const validatedDiscount = Math.min(Math.max(0, discountPercent), 100);

        return {
          ...item,
          discountPercent: validatedDiscount,
        };
      })
    );
  };

  const handleQuantityInputChange = (itemId: string, value: string) => {
    const parsed = Number.parseFloat(value);
    const nextQuantity = Number.isNaN(parsed) || parsed < 0 ? 0 : parsed;

    handleUpdateItemQuantity(itemId, nextQuantity);
  };

  const handleMeasureInputChange = (itemId: string, value: string) => {
    const parsed = Number.parseFloat(value);
    const nextMeasure = Number.isNaN(parsed) ? null : parsed;

    handleUpdateItemMeasure(itemId, nextMeasure);
  };

  const handleUnitPriceInputChange = (itemId: string, value: string) => {
    const parsed = Number.parseFloat(value);
    const item = items.find((entry) => entry.id === itemId);
    const allowNegative = item?.type === "adjustment";
    let nextPrice = 0;
    if (!Number.isNaN(parsed)) {
      nextPrice = allowNegative ? parsed : Math.max(0, parsed);
    }

    if (item?.unitOfMeasure === "CAJA" && item.unitsPerBox) {
      nextPrice /= item.unitsPerBox;
    }

    handleUpdateItemUnitPrice(itemId, nextPrice);
  };

  const handleDiscountInputChange = (itemId: string, value: string) => {
    const parsed = Number.parseFloat(value);
    const nextDiscount = Number.isNaN(parsed) || parsed < 0 ? 0 : parsed;

    handleUpdateItemDiscountPercent(itemId, nextDiscount);
  };

  const canSubmit =
    Boolean(customerId) &&
    Boolean(sellerId) &&
    Boolean(warehouseId) &&
    !isLoadingWarehouseStock &&
    items.length > 0;
  const isSaving = createPreSale.isPending;

  const ensureActiveSessionForSave = async () => {
    const hasSession = await hasActiveBrowserSession().catch(() => false);

    if (!hasSession) {
      setShowSaveConfirmation(false);
      setShowSessionExpiredDialog(true);
      return false;
    }

    return true;
  };

  const handleSaveRequest = async () => {
    if (!canSubmit) {
      setError("Completa los datos requeridos antes de guardar");
      return;
    }

    setError(null);
    setIsCheckingSession(true);

    try {
      if (await ensureActiveSessionForSave()) {
        setShowSaveConfirmation(true);
      }
    } finally {
      setIsCheckingSession(false);
    }
  };

  const resolvedAdvancePaymentPercentage =
    invoiceType === "NOTA_DE_VENTA" && hasAdvance ? advancePercentage : null;

  const onSubmit = async () => {
    if (!canSubmit) {
      setError("Completa los datos requeridos antes de guardar");
      return;
    }

    try {
      setError(null);
      setSuccessMessage(null);

      if (!(await ensureActiveSessionForSave())) {
        return;
      }

      const payload = {
        customerId,
        sellerId,
        warehouseId,
        saleDate: saleDateString,
        expirationDate: expirationDateString || null,
        creditDays: normalizedExpirationDays,
        invoiceType,
        isVatExempt,
        advancePaymentPercentage: resolvedAdvancePaymentPercentage,
        observations: composePaymentObservations(
          observations,
          paymentMethodOptions,
          paymentMethod
        ),
        priceLevelId: selectedPriceLevelId || null,
        items: items.map((item) =>
          buildPreSaleItemPayload(item, calculateItemTotals)
        ),
        globalDiscountPercentage: Math.min(
          Math.max(0, globalDiscountPercent),
          100
        ),
        globalDiscountAmount: totals.globalDiscountAmount,
        taxes: selectedTaxes.length
          ? selectedTaxes.map((tax) => ({
              taxId: tax.id,
              name: tax.name,
              rate: tax.rate,
            }))
          : undefined,
      };

      const result = await createPreSale.mutateAsync(payload);
      if (!result.salesOrderId) {
        throw new Error("No se pudo abrir la preventa creada");
      }

      setSuccessMessage("Preventa creada correctamente");
      setItems([]);
      setCollapsedItemIds(new Set());
      setIsVatExempt(false);
      setObservations("");
      router.push(`/org/${orgSlug}/ventas/${result.salesOrderId}`);
    } catch (mutationError) {
      setError(
        mutationError instanceof Error
          ? mutationError.message
          : "No se pudo guardar la preventa, intenta nuevamente"
      );
    }
  };

  const selectedSeller = sellerOptions.find((seller) => seller.id === sellerId);
  const saveButtonContent = (() => {
    if (isCheckingSession) {
      return "Validando sesión...";
    }

    if (isSaving) {
      return "Guardando...";
    }

    return (
      <>
        <div className="flex items-center">
          <FloppyDiskIcon className="mr-2 h-4 w-4" weight="duotone" />
          Guardar preventa
        </div>
        <KbdGroup>
          <Kbd>{getModifierKey()}</Kbd>
          <Kbd>Enter</Kbd>
        </KbdGroup>
      </>
    );
  })();

  const handleCustomerSelect = (id: string) => {
    setCustomerId(id);
    setSelectedPriceLevelId("");
    setIsCustomerPickerOpen(false);
    // Prices will be recalculated in the useEffect above
  };

  const handleSellerSelect = (id: string) => {
    setSellerId(id);
    setIsSellerPickerOpen(false);

    if (customerId) {
      const customer = customers.find((c) => c.id === customerId);
      if (
        customer &&
        customer.assigned_seller_id !== null &&
        customer.assigned_seller_id !== id
      ) {
        setCustomerId("");
        setSelectedPriceLevelId("");
      }
    }
  };

  const handleWarehouseSelect = async (nextWarehouseId: string) => {
    const requestId = warehouseRequestRef.current + 1;
    warehouseRequestRef.current = requestId;
    setWarehouseId(nextWarehouseId);
    setError(null);
    setIsLoadingWarehouseStock(true);

    try {
      const nextProducts = await getSaleProductsByWarehouseAction(
        orgSlug,
        nextWarehouseId
      );
      if (warehouseRequestRef.current !== requestId) {
        return;
      }
      setProducts(nextProducts);
    } catch (warehouseError) {
      if (warehouseRequestRef.current !== requestId) {
        return;
      }
      setProducts([]);
      setError(
        warehouseError instanceof Error
          ? warehouseError.message
          : "No se pudo cargar el stock del depósito"
      );
    } finally {
      if (warehouseRequestRef.current === requestId) {
        setIsLoadingWarehouseStock(false);
      }
    }
  };

  const handleTaxToggle = (taxId: string) => {
    const tax = taxes.find((entry) => entry.id === taxId);
    if (isVatExempt && tax && isIvaTax(tax)) {
      return;
    }
    setSelectedTaxIds((prev) =>
      prev.includes(taxId)
        ? prev.filter((id) => id !== taxId)
        : [...prev, taxId]
    );
  };

  const handleVatExemptChange = (checked: boolean) => {
    setIsVatExempt(checked);
  };

  const handleUseSaleTaxesForItem = (itemId: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId && item.type === "product"
          ? {
              ...item,
              taxes: [],
            }
          : item
      )
    );
  };

  const handleItemTaxToggle = (itemId: string, tax: Tax) => {
    if (isVatExempt && isIvaTax(tax)) {
      return;
    }
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId || item.type === "adjustment") {
          return item;
        }

        const currentTaxes = item.taxes ?? [];
        const isSelected = currentTaxes.some(
          (itemTax) => itemTax.taxId === tax.id
        );
        const nextTaxes = isSelected
          ? currentTaxes.filter((itemTax) => itemTax.taxId !== tax.id)
          : [
              ...(isIvaTax(tax)
                ? currentTaxes.filter((itemTax) => !isIvaItemTax(itemTax))
                : currentTaxes),
              toManualItemTax(tax),
            ];

        return {
          ...item,
          taxes: nextTaxes,
        };
      })
    );
  };

  const handleGenerateBudget = async () => {
    if (!selectedCustomer || items.length === 0) {
      setError(
        "Selecciona un cliente y agrega productos para generar el presupuesto"
      );
      return;
    }

    setIsGeneratingPDF(true);
    setError(null);

    try {
      // Import the generator and PDF functions dynamically
      const [{ generatePreSaleBudgetHTML }, { generatePDFFromHTML }] =
        await Promise.all([
          import("@/modules/sales/service/budget-generator.service"),
          import("@/lib/pdf-generator"),
        ]);

      const budgetData = {
        issuer: {
          businessName: organization.name,
          cuit: organization.cuit,
        },
        currency: "ARS",
        date: saleDateString,
        expirationDate: expirationDateString || null,
        customer: {
          businessName: selectedCustomer.business_name,
          fantasyName: selectedCustomer.fantasy_name || null,
          cuit: selectedCustomer.cuit || null,
          phone: selectedCustomer.phone || null,
          address: [selectedCustomer.address, selectedCustomer.city]
            .filter(Boolean)
            .join(", "),
          taxCondition: selectedCustomer.tax_condition || null,
        },
        seller: {
          name: selectedSeller?.label || "Sin asignar",
          email:
            sellers.find((member) => member.user_id === sellerId)?.user
              ?.email ?? undefined,
        },
        items: buildBudgetItems(items, calculateItemTotals),
        subtotal: totals.subtotal,
        taxesTotal: totals.totalTaxAmount,
        discountTotal: totals.globalDiscountAmount,
        total: totals.total,
        observations: observations || null,
      };

      const html = generatePreSaleBudgetHTML(budgetData);

      // Generate PDF
      const customerName =
        selectedCustomer.fantasy_name || selectedCustomer.business_name;
      const filename = `presupuesto-${customerName.toLowerCase().replace(/\s+/g, "-")}.pdf`;
      await generatePDFFromHTML(html, filename);

      setSuccessMessage("Presupuesto generado exitosamente");
      setTimeout(() => setSuccessMessage(null), 3000);
    } catch (err) {
      console.error("Error generating budget:", err);
      setError("Error al generar el presupuesto");
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link href={`/org/${orgSlug}/ventas?estado=DRAFT`}>
          <Button size="sm" variant="ghost">
            <ArrowLeft className="h-4 w-4" />
            Volver a Preventas
          </Button>
        </Link>
        <Button
          disabled={!selectedCustomer || items.length === 0 || isGeneratingPDF}
          onClick={handleGenerateBudget}
          size="sm"
          type="button"
          variant="outline"
        >
          <FileText className="mr-2 h-4 w-4" />
          {isGeneratingPDF ? "Generando..." : "Generar Presupuesto"}
        </Button>
      </div>

      <div className="space-y-1">
        <h1 className="font-heading text-3xl">Nueva preventa</h1>
        <p className="text-muted-foreground">
          Completa los datos de la preventa y agrega los productos.
        </p>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row">
        <div className="flex-1 space-y-6">
          <Card className="scroll-mt-28" id="pre-sale-details-card">
            <CardHeader
              className={cn(
                "p-5 md:hidden",
                !customerDetailsCollapsed && "pb-0"
              )}
            >
              <button
                aria-controls="pre-sale-customer-details"
                aria-expanded={!customerDetailsCollapsed}
                className="flex min-h-11 w-full items-start justify-between gap-3 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() =>
                  setCustomerDetailsCollapsed((current) => !current)
                }
                type="button"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-base">
                    Datos de la preventa
                  </span>
                  {customerDetailsCollapsed && (
                    <span className="mt-2 flex min-w-0 flex-col gap-1">
                      <span className="truncate font-medium text-sm">
                        {selectedCustomerLabel}
                      </span>
                      <span className="truncate text-muted-foreground text-xs">
                        {selectedSeller?.label ?? "Sin vendedor"} ·{" "}
                        {warehouses.find(
                          (warehouse) => warehouse.id === warehouseId
                        )?.name ?? "Sin depósito"}
                      </span>
                    </span>
                  )}
                </span>
                <span
                  aria-hidden="true"
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted"
                >
                  <ChevronDown
                    className={cn(
                      "size-5 text-muted-foreground transition-transform",
                      !customerDetailsCollapsed && "rotate-180"
                    )}
                  />
                </span>
              </button>
            </CardHeader>
            <CardContent
              className={cn(
                "space-y-6 pt-6",
                customerDetailsCollapsed && "hidden md:block"
              )}
              id="pre-sale-customer-details"
            >
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="customer">Cliente *</Label>
                  <Popover
                    onOpenChange={(open) => {
                      setIsCustomerPickerOpen(open);
                      if (!open) {
                        setCustomerSearch("");
                      }
                    }}
                    open={isCustomerPickerOpen}
                  >
                    <PopoverTrigger asChild>
                      <Button
                        aria-expanded={isCustomerPickerOpen}
                        className="w-full justify-between text-left font-normal"
                        id="customer"
                        role="combobox"
                        variant="outline"
                      >
                        <span className="truncate">
                          {selectedCustomer
                            ? selectedCustomer.fantasy_name ||
                              selectedCustomer.business_name
                            : "Selecciona un cliente"}
                        </span>
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-[320px] max-w-[90vw] p-0"
                      sideOffset={8}
                    >
                      <Command disablePointerSelection shouldFilter={false}>
                        <CommandInput
                          onValueChange={setCustomerSearch}
                          placeholder="Buscar cliente..."
                          value={customerSearch}
                        />
                        {/* Remount the scroll container for each query: cmdk can otherwise retain its previous scroll position. */}
                        <CommandList key={customerSearch}>
                          {customerSearchResults.length === 0 && (
                            <p className="py-6 text-center text-sm">
                              Sin resultados.
                            </p>
                          )}
                          <CommandGroup>
                            {customerSearchResults.map((customer) => {
                              const primaryLabel =
                                customer.fantasy_name ||
                                customer.business_name ||
                                "Cliente sin nombre";
                              const businessName =
                                customer.business_name?.trim() ?? "";
                              const city = customer.city?.trim() ?? "";
                              const address = customer.address?.trim() ?? "";
                              const metadataParts = [
                                businessName &&
                                businessName !== primaryLabel &&
                                businessName !== "Cliente sin nombre"
                                  ? businessName
                                  : "",
                                city,
                                address,
                              ].filter(Boolean);
                              const metadataLabel =
                                metadataParts.join(" · ") || "Sin ubicación";
                              return (
                                <CommandItem
                                  className="items-start"
                                  key={customer.id}
                                  onSelect={() =>
                                    handleCustomerSelect(customer.id)
                                  }
                                  value={customer.id}
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate font-medium">
                                      {primaryLabel}
                                    </p>
                                    <p className="truncate text-muted-foreground text-xs">
                                      {metadataLabel}
                                    </p>
                                  </div>
                                  <Check
                                    className={cn(
                                      "h-4 w-4 shrink-0 text-primary transition-opacity",
                                      customerId === customer.id
                                        ? "opacity-100"
                                        : "opacity-0"
                                    )}
                                  />
                                </CommandItem>
                              );
                            })}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <div className="space-y-1">
                    <p className="text-muted-foreground text-xs">
                      Selecciona el cliente de esta preventa.
                    </p>
                    {customerLevel && (
                      <p className="text-muted-foreground text-xs">
                        <span className="font-medium">Nivel de lista:</span>{" "}
                        {customerLevel.name} ({customerLevel.margin}% de margen)
                      </p>
                    )}
                    {customerAdjustment && (
                      <p className="text-muted-foreground text-xs">
                        <span className="font-medium">Lista de precios:</span>{" "}
                        {customerAdjustment.name} (
                        {customerAdjustment.percentage > 0 ? "+" : ""}
                        {customerAdjustment.percentage}%)
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="seller">Vendedor *</Label>
                  <Popover
                    onOpenChange={setIsSellerPickerOpen}
                    open={isSellerPickerOpen}
                  >
                    <PopoverTrigger asChild>
                      <Button
                        aria-expanded={isSellerPickerOpen}
                        className="w-full justify-between text-left font-normal"
                        id="seller"
                        role="combobox"
                        variant="outline"
                      >
                        <span className="truncate">
                          {selectedSeller
                            ? selectedSeller.label
                            : "Selecciona un vendedor"}
                        </span>
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-[320px] max-w-[90vw] p-0"
                      sideOffset={8}
                    >
                      <Command>
                        <CommandInput placeholder="Buscar vendedor..." />
                        <CommandList>
                          <CommandEmpty>Sin resultados.</CommandEmpty>
                          <CommandGroup>
                            {sellerOptions.map((seller) => (
                              <CommandItem
                                key={seller.id}
                                keywords={[seller.label]}
                                onSelect={() => handleSellerSelect(seller.id)}
                                value={seller.id}
                              >
                                <span className="flex-1 truncate">
                                  {seller.label}
                                </span>
                                <Check
                                  className={cn(
                                    "h-4 w-4 shrink-0 text-primary transition-opacity",
                                    sellerId === seller.id
                                      ? "opacity-100"
                                      : "opacity-0"
                                  )}
                                />
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <p className="text-muted-foreground text-xs">
                    Usamos los usuarios de la organización como vendedores.
                  </p>
                </div>

                <OperationalWarehouseField
                  description={
                    isLoadingWarehouseStock
                      ? "Actualizando stock del depósito..."
                      : "El stock mostrado corresponde a este depósito."
                  }
                  disabled={isSaving || isLoadingWarehouseStock}
                  id="warehouse"
                  onValueChange={handleWarehouseSelect}
                  required
                  value={warehouseId}
                  warehouses={warehouses}
                />
              </div>

              {priceLevels.length > 0 && (
                <div className="space-y-2">
                  <Label htmlFor="priceLevel">Nivel de lista</Label>
                  <Select
                    onValueChange={(value) =>
                      setSelectedPriceLevelId(value === "none" ? "" : value)
                    }
                    value={selectedPriceLevelId || "none"}
                  >
                    <SelectTrigger className="w-full" id="priceLevel">
                      <SelectValue placeholder="Elegir nivel de lista" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">
                        {customerLevel
                          ? `Por defecto del cliente (${customerLevel.name})`
                          : "Lista base (margen del producto)"}
                      </SelectItem>
                      {priceLevels
                        .filter((level) => level.is_active)
                        .map((level) => (
                          <SelectItem key={level.id} value={level.id}>
                            {level.name} — {level.margin}% de margen
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  <p className="text-muted-foreground text-xs">
                    El nivel define el margen al que se vende y la comisión del
                    vendedor. Por defecto usa el nivel asignado al cliente.
                  </p>
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="saleDate">Fecha de venta *</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        className={cn(
                          "w-full justify-start text-left font-normal",
                          !saleDate && "text-muted-foreground"
                        )}
                        id="saleDate"
                        variant="outline"
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {saleDate ? (
                          format(saleDate, "PPP", { locale: es })
                        ) : (
                          <span>Seleccione una fecha</span>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-auto p-0">
                      <Calendar
                        initialFocus
                        locale={es}
                        mode="single"
                        onSelect={(date) => setSaleDate(date ?? new Date())}
                        selected={saleDate}
                      />
                    </PopoverContent>
                  </Popover>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="expirationDays">Días de vencimiento</Label>
                  <Input
                    id="expirationDays"
                    inputMode="numeric"
                    min={0}
                    onChange={(event) => {
                      const parsed = Number.parseInt(event.target.value, 10);
                      setExpirationDays(
                        Number.isNaN(parsed) ? null : Math.max(0, parsed)
                      );
                    }}
                    placeholder="Días hasta el vencimiento"
                    step="1"
                    type="number"
                    value={normalizedExpirationDays ?? ""}
                  />
                  <p className="text-muted-foreground text-xs">
                    {expirationDateString ? (
                      <>
                        Vence el {formatDateOnly(expirationDateString)}
                        {normalizedExpirationDays !== null
                          ? ` (fecha de venta + ${normalizedExpirationDays} días)`
                          : ""}
                        .
                      </>
                    ) : (
                      "Si lo dejas vacío, usamos la fecha de venta."
                    )}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="invoiceType">Tipo de comprobante</Label>
                  <Select
                    onValueChange={(value) =>
                      setInvoiceType(value as InvoiceType)
                    }
                    value={invoiceType}
                  >
                    <SelectTrigger className="w-full" id="invoiceType">
                      <SelectValue placeholder="Tipo" />
                    </SelectTrigger>
                    <SelectContent>
                      {invoiceTypeOptions.map((option) => (
                        <SelectItem
                          disabled={isVatExempt && option.value === "FACTURA_C"}
                          key={option.value}
                          value={option.value}
                        >
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {invoiceType === "NOTA_DE_VENTA" ? (
                  <div className="space-y-2">
                    <Label htmlFor="hasAdvance">Anticipo</Label>
                    <div className="flex items-center justify-between gap-4 rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <label
                          className="flex cursor-pointer items-center gap-2 font-medium text-sm"
                          htmlFor="hasAdvance"
                        >
                          <input
                            checked={hasAdvance}
                            className="size-4 accent-primary"
                            id="hasAdvance"
                            onChange={(event) => {
                              setHasAdvance(event.target.checked);
                              if (!event.target.checked) {
                                setAdvancePercentage(null);
                              }
                            }}
                            type="checkbox"
                          />
                          Pago anticipado
                        </label>
                        <p className="text-muted-foreground text-xs">
                          Se registra automáticamente una cuenta por cobrar por
                          el porcentaje elegido al guardar la preventa.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Input
                          className="w-20"
                          disabled={!hasAdvance}
                          id="advancePercentage"
                          inputMode="numeric"
                          max={100}
                          min={1}
                          onChange={(event) => {
                            const parsed = Number.parseInt(
                              event.target.value,
                              10
                            );
                            setAdvancePercentage(
                              Number.isNaN(parsed)
                                ? null
                                : Math.min(Math.max(parsed, 1), 100)
                            );
                          }}
                          step="1"
                          type="number"
                          value={advancePercentage ?? ""}
                        />
                        <span className="text-muted-foreground text-sm">%</span>
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* Keep the configured payment method in the submitted payload, without exposing an editor. */}
                <div className="hidden">
                  <Label htmlFor="paymentMethod">Método de pago</Label>
                  <Select
                    onValueChange={(value) =>
                      setPaymentMethod(value as PaymentMethod)
                    }
                    value={paymentMethod}
                  >
                    <SelectTrigger className="w-full" id="paymentMethod">
                      <SelectValue placeholder="Método de pago" />
                    </SelectTrigger>
                    <SelectContent>
                      {enabledPaymentMethodOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="isVatExempt">
                    <span className="flex items-center gap-2">
                      <input
                        checked={isVatExempt}
                        className="size-4 accent-primary"
                        disabled={invoiceType === "FACTURA_C"}
                        id="isVatExempt"
                        onChange={(event) =>
                          handleVatExemptChange(event.target.checked)
                        }
                        type="checkbox"
                      />
                      Operación exenta de IVA
                    </span>
                  </Label>
                  <p className="text-muted-foreground text-xs">
                    ARCA la declarará como importe exento. El IVA no se aplica
                    mientras la opción esté marcada; otros tributos se
                    conservan.
                  </p>
                </div>
              </div>

              {/* Taxes still come from product/organization settings and remain in totals. */}
              <div className="hidden">
                <div>
                  <Label htmlFor="taxes">Impuestos</Label>
                  <Popover
                    onOpenChange={setIsTaxesPickerOpen}
                    open={isTaxesPickerOpen}
                  >
                    <PopoverTrigger asChild>
                      <Button
                        aria-expanded={isTaxesPickerOpen}
                        className="h-auto min-h-9 w-full justify-between text-left font-normal"
                        id="taxes"
                        role="combobox"
                        variant="outline"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 pr-2.5">
                          {selectedTaxes.length > 0 ? (
                            selectedTaxes.map((tax) => (
                              <Badge
                                className="rounded-sm"
                                key={tax.id}
                                variant="outline"
                              >
                                {tax.name} ({tax.rate}%)
                                <span
                                  aria-hidden="true"
                                  className="ml-1 flex h-5 w-5 items-center justify-center rounded-sm transition-colors hover:bg-muted"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    handleTaxToggle(tax.id);
                                  }}
                                >
                                  <X className="h-3 w-3" />
                                </span>
                              </Badge>
                            ))
                          ) : (
                            <span className="text-muted-foreground">
                              Seleccione impuestos (opcional)
                            </span>
                          )}
                        </div>
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-(--radix-popover-trigger-width) p-0"
                      sideOffset={8}
                    >
                      <Command>
                        <CommandInput placeholder="Buscar impuesto..." />
                        <CommandList>
                          <CommandEmpty>
                            No se encontraron impuestos.
                          </CommandEmpty>
                          <CommandGroup>
                            {taxes.map((tax) => (
                              <CommandItem
                                disabled={isVatExempt && isIvaTax(tax)}
                                key={tax.id}
                                onSelect={() => handleTaxToggle(tax.id)}
                                value={tax.name}
                              >
                                <span className="flex-1 truncate">
                                  {tax.name} ({tax.rate}%)
                                </span>
                                {selectedTaxIds.includes(tax.id) ? (
                                  <Check className="h-4 w-4 shrink-0 text-primary" />
                                ) : null}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <p className="text-muted-foreground text-xs">
                    Se aplican a los productos sin impuesto propio.
                    {isVatExempt
                      ? " El IVA no se aplica durante esta operación."
                      : ""}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="observations">Observaciones</Label>
                <textarea
                  className={textareaBaseClasses}
                  id="observations"
                  onChange={(event) => setObservations(event.target.value)}
                  placeholder="Notas internas o comentarios del cliente"
                  value={observations}
                />
              </div>
              <div className="border-t pt-4 md:hidden">
                <Button
                  className={finishSectionButtonClasses}
                  onClick={() => {
                    setCustomerDetailsCollapsed(true);
                    scrollToSectionTop("pre-sale-details-card");
                  }}
                  type="button"
                  variant="outline"
                >
                  <Check className="size-4" />
                  Listo
                </Button>
              </div>
            </CardContent>
          </Card>

          <PreSaleCustomerAccount
            canReadCollections={canReadCollections}
            customerId={customerId}
            customerName={selectedCustomerLabel}
            orgSlug={orgSlug}
          />

          <Card className="scroll-mt-28" id="pre-sale-products-card">
            <CardHeader>
              <CardTitle className="text-lg">
                Productos de la preventa
              </CardTitle>
              <CardDescription>
                Agrega los productos y cantidades de esta preventa.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {productGoalAlerts.alert}
              <div className="grid gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="supplierFilter">Proveedor</Label>
                  <Popover
                    onOpenChange={setIsSupplierFilterOpen}
                    open={isSupplierFilterOpen}
                  >
                    <PopoverTrigger asChild>
                      <Button
                        aria-expanded={isSupplierFilterOpen}
                        className="w-full justify-between text-left font-normal"
                        id="supplierFilter"
                        role="combobox"
                        variant="outline"
                      >
                        <span className="truncate">
                          {supplierFilterLabel || "Todos"}
                        </span>
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-[280px] max-w-[90vw] p-0"
                      sideOffset={8}
                    >
                      <Command>
                        <CommandInput placeholder="Buscar proveedor..." />
                        <CommandList>
                          <CommandEmpty>Sin resultados.</CommandEmpty>
                          <CommandGroup>
                            <CommandItem
                              key="all"
                              onSelect={() => {
                                setSupplierFilter("");
                                setIsSupplierFilterOpen(false);
                              }}
                              value="Todos"
                            >
                              <span className="flex-1 truncate">Todos</span>
                              <Check
                                className={cn(
                                  "h-4 w-4 shrink-0 text-primary transition-opacity",
                                  supplierFilter ? "opacity-0" : "opacity-100"
                                )}
                              />
                            </CommandItem>
                            {supplierOptions.map((supplier) => (
                              <CommandItem
                                key={supplier.id}
                                onSelect={() => {
                                  setSupplierFilter(supplier.id);
                                  productGoalAlerts.notify({
                                    source: "supplier",
                                    supplierId: supplier.id,
                                    categoryId: categoryFilter || undefined,
                                  });
                                  setIsSupplierFilterOpen(false);
                                }}
                                value={supplier.label}
                              >
                                <span className="flex-1 truncate">
                                  {supplier.label}
                                </span>
                                <Check
                                  className={cn(
                                    "h-4 w-4 shrink-0 text-primary transition-opacity",
                                    supplierFilter === supplier.id
                                      ? "opacity-100"
                                      : "opacity-0"
                                  )}
                                />
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>

                <div className="hidden">
                  <Label htmlFor="brandFilter">Marca</Label>
                  <Popover
                    onOpenChange={setIsBrandFilterOpen}
                    open={isBrandFilterOpen}
                  >
                    <PopoverTrigger asChild>
                      <Button
                        aria-expanded={isBrandFilterOpen}
                        className="w-full justify-between text-left font-normal"
                        id="brandFilter"
                        role="combobox"
                        variant="outline"
                      >
                        <span className="truncate">
                          {brandFilterLabel || "Todas"}
                        </span>
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-[280px] max-w-[90vw] p-0"
                      sideOffset={8}
                    >
                      <Command>
                        <CommandInput placeholder="Buscar marca..." />
                        <CommandList>
                          <CommandEmpty>Sin resultados.</CommandEmpty>
                          <CommandGroup>
                            <CommandItem
                              key="all"
                              onSelect={() => {
                                setBrandFilter("");
                                setIsBrandFilterOpen(false);
                              }}
                              value="Todas"
                            >
                              <span className="flex-1 truncate">Todas</span>
                              <Check
                                className={cn(
                                  "h-4 w-4 shrink-0 text-primary transition-opacity",
                                  brandFilter ? "opacity-0" : "opacity-100"
                                )}
                              />
                            </CommandItem>
                            {brandOptions.map((brand) => (
                              <CommandItem
                                key={brand}
                                onSelect={() => {
                                  setBrandFilter(brand);
                                  setIsBrandFilterOpen(false);
                                }}
                                value={brand}
                              >
                                <span className="flex-1 truncate">{brand}</span>
                                <Check
                                  className={cn(
                                    "h-4 w-4 shrink-0 text-primary transition-opacity",
                                    brandFilter === brand
                                      ? "opacity-100"
                                      : "opacity-0"
                                  )}
                                />
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>

                <div>
                  <Label htmlFor="categoryFilter">Categoría</Label>
                  <Popover
                    onOpenChange={setIsCategoryFilterOpen}
                    open={isCategoryFilterOpen}
                  >
                    <PopoverTrigger asChild>
                      <Button
                        aria-expanded={isCategoryFilterOpen}
                        className="w-full justify-between text-left font-normal"
                        id="categoryFilter"
                        role="combobox"
                        variant="outline"
                      >
                        <span className="truncate">
                          {categoryFilterLabel || "Todas"}
                        </span>
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-[280px] max-w-[90vw] p-0"
                      sideOffset={8}
                    >
                      <Command>
                        <CommandInput placeholder="Buscar categoría..." />
                        <CommandList>
                          <CommandEmpty>Sin resultados.</CommandEmpty>
                          <CommandGroup>
                            <CommandItem
                              key="all"
                              onSelect={() => {
                                setCategoryFilter("");
                                setIsCategoryFilterOpen(false);
                              }}
                              value="Todas"
                            >
                              <span className="flex-1 truncate">Todas</span>
                              <Check
                                className={cn(
                                  "h-4 w-4 shrink-0 text-primary transition-opacity",
                                  categoryFilter ? "opacity-0" : "opacity-100"
                                )}
                              />
                            </CommandItem>
                            {categoryOptions.map((category) => (
                              <CommandItem
                                key={category.id}
                                onSelect={() => {
                                  setCategoryFilter(category.id);
                                  productGoalAlerts.notify({
                                    source: "category",
                                    categoryId: category.id,
                                    supplierId: supplierFilter || undefined,
                                  });
                                  setIsCategoryFilterOpen(false);
                                }}
                                value={category.label}
                              >
                                <span className="flex-1 truncate">
                                  {category.label}
                                </span>
                                <Check
                                  className={cn(
                                    "h-4 w-4 shrink-0 text-primary transition-opacity",
                                    categoryFilter === category.id
                                      ? "opacity-100"
                                      : "opacity-0"
                                  )}
                                />
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="product">Producto</Label>
                  <Popover
                    onOpenChange={setIsProductPickerOpen}
                    open={isProductPickerOpen}
                  >
                    <PopoverTrigger asChild>
                      <Button
                        aria-expanded={isProductPickerOpen}
                        className="w-full justify-between px-2 py-6 text-left font-normal"
                        id="product"
                        role="combobox"
                        variant="outline"
                      >
                        {selectedProduct ? (
                          <div className="flex min-w-0 flex-1 flex-col text-left leading-tight">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="truncate font-medium">
                                {selectedProduct.name}
                              </span>
                              {(selectedProduct.totalQuantity === null ||
                                selectedProduct.totalQuantity <= 0) && (
                                <span className="shrink-0 rounded bg-amber-100 px-1 py-0.5 font-semibold text-[10px] text-amber-700">
                                  Sin stock
                                </span>
                              )}
                            </div>
                            <span className="truncate text-muted-foreground text-xs">
                              SKU {selectedProduct.sku} ·{" "}
                              {formatPriceByMeasure(
                                productPrices.get(selectedProduct.id) ??
                                  selectedProduct.price,
                                selectedProduct.unitOfMeasure,
                                selectedProduct.unitsPerBox
                              )}
                            </span>
                            <span className="truncate text-muted-foreground text-xs">
                              {formatProductStock(selectedProduct)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">
                            Selecciona un producto
                          </span>
                        )}
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-[520px] max-w-[90vw] p-0"
                      sideOffset={8}
                    >
                      <Command shouldFilter={false}>
                        <CommandInput
                          onValueChange={setProductSearch}
                          placeholder="Buscar producto por nombre o SKU..."
                          value={productSearch}
                        />
                        <CommandList>
                          {searchedProducts.length === 0 ? (
                            <CommandEmpty>
                              No se encontraron productos para los filtros
                              aplicados.
                            </CommandEmpty>
                          ) : (
                            <CommandGroup>
                              {searchedProducts.map((product) => {
                                const adjustedPrice =
                                  productPrices.get(product.id) ??
                                  product.price;
                                return (
                                  <CommandItem
                                    key={product.id}
                                    keywords={[product.name, product.sku]}
                                    onSelect={() => {
                                      setSelectedProductId(product.id);
                                      productGoalAlerts.notify({
                                        source: "product",
                                        productId: product.id,
                                      });
                                      setSelectedQuantity(0);
                                      setSelectedCaseTotalUnits(0);
                                      setIsProductPickerOpen(false);
                                    }}
                                    value={product.id}
                                  >
                                    <div className="flex w-full items-start gap-3">
                                      <div className="min-w-0 flex-1">
                                        <div className="flex min-w-0 flex-wrap items-start gap-x-2 gap-y-1">
                                          <p className="min-w-0 flex-1 whitespace-normal break-words font-medium leading-snug">
                                            {product.name}
                                          </p>
                                          {(product.totalQuantity === null ||
                                            product.totalQuantity <= 0) && (
                                            <span className="shrink-0 rounded bg-amber-100 px-1 py-0.5 font-semibold text-[10px] text-amber-700">
                                              Sin stock
                                            </span>
                                          )}
                                        </div>
                                        <p className="text-muted-foreground text-xs">
                                          SKU {product.sku} ·{" "}
                                          {formatPriceByMeasure(
                                            adjustedPrice,
                                            product.unitOfMeasure,
                                            product.unitsPerBox
                                          )}
                                        </p>
                                        <p className="text-muted-foreground text-xs">
                                          {formatProductStock(product)}
                                        </p>
                                      </div>
                                      <Check
                                        className={cn(
                                          "h-4 w-4 shrink-0 text-primary transition-opacity",
                                          selectedProductId === product.id
                                            ? "opacity-100"
                                            : "opacity-0"
                                        )}
                                      />
                                    </div>
                                  </CommandItem>
                                );
                              })}
                            </CommandGroup>
                          )}
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>

                <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
                  {selectedProduct &&
                    selectedProduct.unitOfMeasure !== "CAJA" &&
                    availableUnits.length > 1 && (
                      <div className="w-full space-y-2 sm:flex-1">
                        <Label htmlFor="inputUnit">Unidad</Label>
                        <Select
                          onValueChange={(value) =>
                            setInputUnit(value as InputUnit)
                          }
                          value={inputUnit}
                        >
                          <SelectTrigger className="w-full" id="inputUnit">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {availableUnits.map((unit) => (
                              <SelectItem key={unit} value={unit}>
                                {getUnitLabel(unit)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                  {selectedProduct?.unitOfMeasure === "CAJA" ? (
                    <div className="w-full space-y-2 sm:w-64">
                      {selectedProduct.unitsPerBox ? (
                        <>
                          <CaseUnitQuantityFields
                            onChange={setSelectedCaseTotalUnits}
                            showTotalUnitsInput
                            totalUnits={selectedCaseTotalUnits}
                            unitsPerBox={selectedProduct.unitsPerBox}
                          />
                          <p className="text-muted-foreground text-xs">
                            {formatCaseUnitQuantityCompact(
                              selectedCaseTotalUnits,
                              selectedProduct.unitsPerBox
                            )}
                          </p>
                        </>
                      ) : (
                        <p className="text-destructive text-sm">
                          Este producto no tiene unidades por caja válidas.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="w-full space-y-2 sm:flex-1">
                      <Label htmlFor="quantity">
                        {selectedProduct ? getUnitLabel(inputUnit) : "Cantidad"}
                      </Label>
                      <Input
                        id="quantity"
                        inputMode="decimal"
                        min={0}
                        onChange={(event) => {
                          const parsed = Number.parseFloat(event.target.value);
                          setSelectedQuantity(
                            Number.isNaN(parsed) ? 0 : parsed
                          );
                        }}
                        placeholder="0"
                        step="0.01"
                        type="number"
                        value={
                          !selectedQuantity || Number.isNaN(selectedQuantity)
                            ? ""
                            : selectedQuantity
                        }
                      />
                    </div>
                  )}

                  <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-shrink-0">
                    <Button
                      className="w-full whitespace-nowrap"
                      disabled={!canEditUnitPrice}
                      onClick={handleAddAdjustment}
                      title={
                        canEditUnitPrice
                          ? undefined
                          : "Se requiere permiso para editar precios"
                      }
                      type="button"
                      variant="outline"
                    >
                      <PlusMinus className="mr-2 h-4 w-4" />
                      Agregar ajuste manual
                    </Button>
                    <Button
                      className="w-full whitespace-nowrap"
                      onClick={handleAddItem}
                      type="button"
                    >
                      <Plus className="mr-2 h-4 w-4" />
                      Agregar
                    </Button>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border">
                {items.length === 0 ? (
                  <Empty className="rounded-none border-none bg-transparent">
                    <EmptyContent>
                      <EmptyTitle>Sin productos agregados</EmptyTitle>
                      <EmptyDescription>
                        Selecciona un producto y cantidad para sumarlo a la
                        preventa.
                      </EmptyDescription>
                    </EmptyContent>
                  </Empty>
                ) : (
                  <div className="divide-y">
                    {/* biome-ignore lint/complexity/noExcessiveCognitiveComplexity: render logic for item rows */}
                    {items.map((item) => {
                      const isAdjustment = item.type === "adjustment";
                      const unitLabel =
                        unitOfMeasureLabels[item.unitOfMeasure] ||
                        item.unitOfMeasure;

                      const itemIsWeightOrVolume = isWeightOrVolumeUnit(
                        item.unitOfMeasure
                      );
                      const caseQuantity =
                        item.unitOfMeasure === "CAJA" && item.unitsPerBox
                          ? splitCaseUnitQuantity(
                              item.quantity,
                              item.unitsPerBox
                            )
                          : null;

                      let measureLabel = "Medida";
                      if (itemIsWeightOrVolume) {
                        if (item.unitOfMeasure === "KG") {
                          measureLabel = "Peso (kg)";
                        } else if (item.unitOfMeasure === "LT") {
                          measureLabel = "Volumen (lt)";
                        } else if (item.unitOfMeasure === "MT") {
                          measureLabel = "Longitud (m)";
                        }
                      }

                      let measureValue: number | undefined;
                      if (itemIsWeightOrVolume) {
                        if (item.unitOfMeasure === "KG") {
                          measureValue = item.totalWeightKg ?? undefined;
                        } else {
                          measureValue = item.unitQuantity ?? undefined;
                        }
                      }
                      const taxIndicator = getItemTaxIndicator(
                        item,
                        selectedTaxes,
                        isVatExempt
                      );
                      const currentItemTaxIds = new Set(
                        item.taxes?.map((tax) => tax.taxId) ?? []
                      );
                      const displayedUnitPrice =
                        item.unitOfMeasure === "CAJA" && item.unitsPerBox
                          ? truncateMoney(item.unitPrice * item.unitsPerBox)
                          : item.unitPrice;
                      const unitPriceValue =
                        displayedUnitPrice && !Number.isNaN(displayedUnitPrice)
                          ? displayedUnitPrice
                          : "";

                      if (isAdjustment) {
                        const subtotal = calculateItemTotals(item).subtotal;
                        return (
                          <div
                            className="grid gap-3 bg-amber-50/60 px-4 py-3 sm:grid-cols-[minmax(0,2fr)_140px_120px_auto] sm:items-center"
                            key={item.id}
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 text-amber-600 text-xs">
                                <PlusMinus className="h-4 w-4" />
                                Ajuste manual
                              </div>
                              <Input
                                className="h-8"
                                onChange={(event) =>
                                  handleAdjustmentNameChange(
                                    item.id,
                                    event.target.value
                                  )
                                }
                                placeholder="Descripción del ajuste"
                                value={item.name}
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <span className="text-muted-foreground text-xs">
                                Monto
                              </span>
                              <Input
                                className="h-8 w-full"
                                disabled={!canEditUnitPrice}
                                inputMode="decimal"
                                onChange={(event) =>
                                  handleUnitPriceInputChange(
                                    item.id,
                                    event.target.value
                                  )
                                }
                                placeholder="0"
                                step="0.01"
                                title={
                                  canEditUnitPrice
                                    ? undefined
                                    : "Se requiere permiso para editar precios"
                                }
                                type="number"
                                value={
                                  !item.unitPrice ||
                                  Number.isNaN(item.unitPrice)
                                    ? ""
                                    : item.unitPrice
                                }
                              />
                            </div>
                            <div className="flex items-center justify-between sm:justify-end">
                              <div className="flex flex-col items-start gap-1 sm:items-end">
                                <span className="text-muted-foreground text-xs">
                                  Subtotal
                                </span>
                                <p
                                  className={cn(
                                    "font-medium",
                                    subtotal < 0 ? "text-destructive" : ""
                                  )}
                                >
                                  {formatCurrency(subtotal)}
                                </p>
                              </div>
                              <Button
                                onClick={() => handleRemoveItem(item.id)}
                                size="icon"
                                type="button"
                                variant="ghost"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </div>
                        );
                      }

                      const isCollapsed = collapsedItemIds.has(item.id);
                      const itemSubtotal = calculateItemTotals(item).subtotal;
                      return (
                        <div key={item.id}>
                          {isCollapsed && (
                            <button
                              aria-controls={`pre-sale-item-${item.id}`}
                              aria-expanded={false}
                              aria-label={`Editar ${item.name}`}
                              className="flex min-h-16 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
                              onClick={() =>
                                setCollapsedItemIds((current) => {
                                  const next = new Set(current);
                                  next.delete(item.id);
                                  return next;
                                })
                              }
                              type="button"
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-medium">
                                  {item.name}
                                </span>
                                <span className="block truncate text-muted-foreground text-xs">
                                  SKU {item.sku}
                                </span>
                                {item.unitOfMeasure === "CAJA" &&
                                  item.unitsPerBox && (
                                    <span className="block text-muted-foreground text-xs">
                                      {formatCaseUnitQuantityCompact(
                                        item.quantity,
                                        item.unitsPerBox
                                      )}
                                    </span>
                                  )}
                              </span>
                              <span className="flex shrink-0 items-center gap-1 font-semibold text-sm">
                                {formatCurrency(itemSubtotal)}
                                <ChevronDown
                                  aria-hidden="true"
                                  className="size-4 text-muted-foreground"
                                />
                              </span>
                            </button>
                          )}
                          <div
                            className={cn(
                              "min-w-0 gap-3 px-4 py-3 md:grid-cols-[minmax(0,1fr)_80px_110px_100px_80px_120px_auto] md:items-center",
                              isCollapsed
                                ? "hidden md:grid"
                                : "grid grid-cols-2"
                            )}
                            id={`pre-sale-item-${item.id}`}
                          >
                            {/*
                        Layout:
                        - Product info
                        - Quantity input
                        - Measure (kg/lt/m)
                        - Unit price input
                        - Discount input
                        - Subtotal
                        - Remove action
                      */}
                            <div className="col-span-2 min-w-0 overflow-hidden md:col-span-1">
                              <div className="min-w-0 space-y-1">
                                <p className="break-words font-medium leading-snug">
                                  {item.name}
                                </p>
                                {item.brand ? (
                                  <p className="break-words text-muted-foreground text-xs">
                                    {item.brand}
                                  </p>
                                ) : null}
                              </div>
                              <p className="break-all text-muted-foreground text-sm">
                                SKU {item.sku}
                              </p>
                            </div>

                            <div className="flex flex-col gap-1">
                              <span className="text-muted-foreground text-xs">
                                Cantidad
                              </span>
                              {caseQuantity && item.unitsPerBox ? (
                                <CaseUnitQuantityFields
                                  compact
                                  onChange={(quantity) =>
                                    handleUpdateItemQuantity(item.id, quantity)
                                  }
                                  showTotalUnitsInput
                                  totalUnits={item.quantity}
                                  unitsPerBox={item.unitsPerBox}
                                />
                              ) : (
                                <Input
                                  className="h-8 w-full"
                                  inputMode="decimal"
                                  min={0}
                                  onChange={(event) =>
                                    handleQuantityInputChange(
                                      item.id,
                                      event.target.value
                                    )
                                  }
                                  placeholder="0"
                                  step="0.01"
                                  type="number"
                                  value={
                                    !item.quantity ||
                                    Number.isNaN(item.quantity)
                                      ? ""
                                      : item.quantity
                                  }
                                />
                              )}
                              {caseQuantity && item.unitsPerBox && (
                                <span className="text-muted-foreground text-xs">
                                  {formatCaseUnitQuantityCompact(
                                    item.quantity,
                                    item.unitsPerBox
                                  )}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-col gap-1">
                              <span className="text-muted-foreground text-xs">
                                {measureLabel}
                              </span>
                              {itemIsWeightOrVolume ? (
                                <Input
                                  className="h-8 w-full"
                                  inputMode="decimal"
                                  min={0}
                                  onChange={(event) =>
                                    handleMeasureInputChange(
                                      item.id,
                                      event.target.value
                                    )
                                  }
                                  placeholder="0"
                                  step="0.01"
                                  type="number"
                                  value={
                                    !measureValue || Number.isNaN(measureValue)
                                      ? ""
                                      : measureValue
                                  }
                                />
                              ) : (
                                <span className="text-sm">{unitLabel}</span>
                              )}
                            </div>

                            <div className="flex flex-col gap-1">
                              <span className="text-muted-foreground text-xs">
                                {item.unitOfMeasure === "CAJA"
                                  ? "Precio por caja"
                                  : "Precio unitario"}
                              </span>
                              <Input
                                className="h-8 w-full"
                                disabled={!canEditUnitPrice}
                                inputMode="decimal"
                                min={0}
                                onChange={(event) =>
                                  handleUnitPriceInputChange(
                                    item.id,
                                    event.target.value
                                  )
                                }
                                placeholder="0"
                                step="0.01"
                                title={
                                  canEditUnitPrice
                                    ? undefined
                                    : "Se requiere permiso para editar precios"
                                }
                                type="number"
                                value={unitPriceValue}
                              />
                            </div>

                            <div className="flex flex-col gap-1">
                              <span className="text-muted-foreground text-xs">
                                Descuento %
                              </span>
                              <Input
                                className="h-8 w-full"
                                inputMode="decimal"
                                max={100}
                                min={0}
                                onChange={(event) =>
                                  handleDiscountInputChange(
                                    item.id,
                                    event.target.value
                                  )
                                }
                                step="0.01"
                                type="number"
                                value={
                                  Number.isNaN(item.discountPercent) ||
                                  item.discountPercent === 0
                                    ? ""
                                    : item.discountPercent
                                }
                              />
                            </div>

                            <div className="flex flex-col items-start gap-1 md:items-end">
                              <span className="text-muted-foreground text-xs">
                                Subtotal
                              </span>
                              <p className="font-medium">
                                {formatCurrency(itemSubtotal)}
                              </p>
                            </div>

                            <div className="flex items-center justify-end">
                              <Button
                                aria-label={`Quitar ${item.name}`}
                                onClick={() => handleRemoveItem(item.id)}
                                size="icon"
                                type="button"
                                variant="ghost"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>

                            {taxIndicator ? (
                              <div className="col-span-2 flex w-full items-start justify-between gap-3 border-t pt-2 md:col-span-7">
                                <p
                                  className={cn(
                                    "min-w-0 flex-1 text-xs leading-relaxed",
                                    taxIndicator.variant === "product" ||
                                      taxIndicator.variant === "manual"
                                      ? "text-primary"
                                      : "text-muted-foreground"
                                  )}
                                >
                                  <span className="font-medium">
                                    {taxIndicator.label}
                                  </span>
                                  {taxIndicator.summary
                                    ? `: ${taxIndicator.summary}`
                                    : null}
                                </p>
                                <Popover
                                  onOpenChange={(open) =>
                                    setOpenItemTaxPickerId(
                                      open ? item.id : null
                                    )
                                  }
                                  open={openItemTaxPickerId === item.id}
                                >
                                  <PopoverTrigger asChild>
                                    <Button
                                      aria-label={`Cambiar impuestos de ${item.name}`}
                                      className="hidden"
                                      size="icon"
                                      type="button"
                                      variant="ghost"
                                    >
                                      <MoreHorizontal className="h-4 w-4" />
                                    </Button>
                                  </PopoverTrigger>
                                  <PopoverContent
                                    align="end"
                                    className="w-80 p-0"
                                    sideOffset={6}
                                  >
                                    <Command>
                                      <CommandInput placeholder="Buscar impuesto..." />
                                      <CommandList>
                                        <CommandEmpty>
                                          No se encontraron impuestos.
                                        </CommandEmpty>
                                        <CommandGroup>
                                          <CommandItem
                                            onSelect={() =>
                                              handleUseSaleTaxesForItem(item.id)
                                            }
                                            value={`default-${item.id}`}
                                          >
                                            <span className="flex-1 truncate">
                                              Usar impuesto de venta
                                            </span>
                                            {currentItemTaxIds.size === 0 ? (
                                              <Check className="h-4 w-4 shrink-0 text-primary" />
                                            ) : null}
                                          </CommandItem>
                                          {taxes.map((tax) => (
                                            <CommandItem
                                              disabled={
                                                isVatExempt && isIvaTax(tax)
                                              }
                                              key={tax.id}
                                              onSelect={() =>
                                                handleItemTaxToggle(
                                                  item.id,
                                                  tax
                                                )
                                              }
                                              value={`${tax.name} ${tax.rate}`}
                                            >
                                              <span className="flex-1 truncate">
                                                {tax.name} ({tax.rate}%)
                                              </span>
                                              {currentItemTaxIds.has(tax.id) ? (
                                                <Check className="h-4 w-4 shrink-0 text-primary" />
                                              ) : null}
                                            </CommandItem>
                                          ))}
                                        </CommandGroup>
                                      </CommandList>
                                    </Command>
                                  </PopoverContent>
                                </Popover>
                              </div>
                            ) : null}
                            <Button
                              className={cn(
                                finishSectionButtonClasses,
                                "col-span-2 md:hidden"
                              )}
                              onClick={() => {
                                setCollapsedItemIds((current) =>
                                  new Set(current).add(item.id)
                                );
                                scrollToSectionTop("pre-sale-products-card");
                              }}
                              type="button"
                              variant="outline"
                            >
                              <Check className="size-4" />
                              Listo
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="w-full lg:w-80 lg:max-w-xs xl:max-w-sm">
          <div className="sticky top-6 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Resumen de preventa</CardTitle>
                <CardDescription>
                  Totales y detalle de los productos agregados.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">
                      Productos ({totals.totalItems})
                    </span>
                    <span>{totals.totalItems}</span>
                  </div>
                  <CaseUnitQuantitySummary
                    items={items
                      .filter((item) => item.type === "product")
                      .map((item) => ({
                        productId: item.productId ?? item.id,
                        name: item.name,
                        quantity: item.quantity,
                        unitOfMeasure: item.unitOfMeasure,
                        unitsPerBox: item.unitsPerBox,
                      }))}
                  />
                  <Separator />
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span>{formatCurrency(totals.subtotal)}</span>
                  </div>
                  {totals.adjustmentsTotal !== 0 ? (
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">
                        Ajustes manuales
                      </span>
                      <span
                        className={cn(
                          totals.adjustmentsTotal < 0 ? "text-destructive" : ""
                        )}
                      >
                        {formatCurrency(totals.adjustmentsTotal)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between">
                    <div className="flex flex-col">
                      <span className="text-muted-foreground">
                        Descuento{" "}
                        {globalDiscountPercent
                          ? `(orden ${globalDiscountPercent}%)`
                          : "(prod. + orden)"}
                      </span>
                      {totals.lineDiscountAmount > 0 ||
                      totals.globalDiscountAmount > 0 ? (
                        <span className="text-muted-foreground text-xs">
                          {totals.lineDiscountAmount > 0
                            ? `Prod: -${formatCurrency(totals.lineDiscountAmount)}`
                            : ""}
                          {totals.lineDiscountAmount > 0 &&
                          totals.globalDiscountAmount > 0
                            ? " · "
                            : ""}
                          {totals.globalDiscountAmount > 0
                            ? `Orden: -${formatCurrency(totals.globalDiscountAmount)}`
                            : ""}
                        </span>
                      ) : null}
                    </div>
                    <span className="font-medium">
                      -{formatCurrency(totals.totalDiscountAmount)}
                    </span>
                  </div>
                  {totals.taxDetails.map(({ tax, amount }) => (
                    <div
                      className="flex items-center justify-between"
                      key={tax.id}
                    >
                      <span className="text-muted-foreground">
                        {tax.name} ({tax.rate}%)
                      </span>
                      <span>{formatCurrency(amount)}</span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between font-semibold text-base">
                    <span>Total</span>
                    <span>{formatCurrency(totals.total)}</span>
                  </div>
                  <p className="text-muted-foreground text-xs">
                    Vence el {formatDateOnly(dueDate)}
                  </p>
                </div>

                {error ? (
                  <div className="rounded-md bg-destructive/10 px-3 py-2 text-destructive text-sm">
                    {error}
                  </div>
                ) : null}

                {successMessage ? (
                  <div className="rounded-md bg-emerald-50 px-3 py-2 text-emerald-700 text-sm">
                    {successMessage}
                  </div>
                ) : null}
              </CardContent>
              <CardFooter>
                <Button
                  className="w-full justify-between"
                  disabled={!canSubmit || isSaving || isCheckingSession}
                  onClick={handleSaveRequest}
                  type="button"
                >
                  {saveButtonContent}
                </Button>
              </CardFooter>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  Descuento de la orden
                </CardTitle>
                <CardDescription>
                  Aplica un descuento global sobre subtotal antes de impuestos.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-3">
                <div className="flex flex-col">
                  <span className="text-muted-foreground text-sm">
                    Descuento %
                  </span>
                  <Input
                    className="h-9 w-28"
                    inputMode="decimal"
                    max={100}
                    min={0}
                    onChange={(event) => {
                      const parsed = Number.parseFloat(event.target.value);
                      setGlobalDiscountPercent(
                        Number.isNaN(parsed)
                          ? 0
                          : Math.min(Math.max(0, parsed), 100)
                      );
                    }}
                    step="0.01"
                    type="number"
                    value={
                      Number.isNaN(globalDiscountPercent) ||
                      globalDiscountPercent === 0
                        ? ""
                        : globalDiscountPercent
                    }
                  />
                </div>
                <div className="text-right">
                  <span className="block text-muted-foreground text-xs">
                    Descuento aplicado
                  </span>
                  <span className="font-semibold">
                    -{formatCurrency(totals.totalDiscountAmount)}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      <AlertDialog
        onOpenChange={setShowSaveConfirmation}
        open={showSaveConfirmation}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Guardar preventa?</AlertDialogTitle>
            <AlertDialogDescription>
              Se creará una preventa en borrador con los datos cargados.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-3 rounded-md border bg-muted/30 p-3 text-sm">
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Cliente</span>
              <span className="text-right font-medium">
                {selectedCustomerLabel}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Vendedor</span>
              <span className="text-right font-medium">
                {selectedSeller?.label ?? "Sin vendedor"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-muted-foreground">Productos</span>
              <span className="font-medium">{totals.totalItems}</span>
            </div>
            {invoiceType === "NOTA_DE_VENTA" &&
            hasAdvance &&
            advancePercentage ? (
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Anticipo</span>
                <span className="text-right font-medium">
                  {advancePercentage}% —{" "}
                  {formatCurrency(
                    truncateMoney((totals.total * advancePercentage) / 100)
                  )}
                </span>
              </div>
            ) : null}
            <Separator />
            <div className="flex items-center justify-between gap-4 text-base">
              <span className="font-medium">Total</span>
              <span className="font-semibold">
                {formatCurrency(totals.total)}
              </span>
            </div>
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSaving}>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={isSaving} onClick={onSubmit}>
              {isSaving ? "Guardando..." : "Confirmar y guardar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        onOpenChange={setShowSessionExpiredDialog}
        open={showSessionExpiredDialog}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Necesitás reingresar</AlertDialogTitle>
            <AlertDialogDescription>
              Tu sesión venció. La preventa cargada queda en esta pestaña, pero
              no se puede guardar hasta que vuelvas a ingresar.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="rounded-md border bg-muted/30 p-3 text-muted-foreground text-sm">
            Abrí el login en otra pestaña, iniciá sesión y después volvé acá
            para guardar la preventa.
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel>Seguir revisando</AlertDialogCancel>
            <AlertDialogAction onClick={openLoginForCurrentPage}>
              Reingresar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
