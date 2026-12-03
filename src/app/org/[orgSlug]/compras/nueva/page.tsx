"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  DirectReceiveCard,
  type DirectReceiveValues,
  defaultDirectReceive,
} from "@/components/purchases/forms/direct-receive-card";
import {
  PurchaseForm,
  type PurchaseFormValues,
} from "@/components/purchases/forms/purchase-form";
import {
  type PurchaseItem,
  PurchaseItemsList,
} from "@/components/purchases/forms/purchase-items-list";
import {
  type AppliedInvoiceImport,
  InvoiceImportCard,
} from "@/components/purchases/invoice-import/invoice-import-card";
import { PurchaseSummary } from "@/components/purchases/shared/purchase-summary";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useCategories } from "@/modules/categories/hooks/use-categories";
import { finishPurchaseInvoiceImportAction } from "@/modules/purchases/actions/import-purchase-invoice.action";
import { receivePurchaseNowAction } from "@/modules/purchases/actions/receive-purchase-now.action";
import { useProductTaxes } from "@/modules/purchases/hooks/use-product-taxes";
import { useProductsBySupplier } from "@/modules/purchases/hooks/use-products-by-supplier";
import { usePurchaseMutations } from "@/modules/purchases/hooks/use-purchase-mutations";
import { useSuppliers } from "@/modules/suppliers/hooks/use-suppliers";
import { useTaxes } from "@/modules/taxes/hooks/use-taxes";
import { toFallbackItemTaxes } from "@/modules/taxes/item-tax-calculations";
import type { Tax } from "@/modules/taxes/types";

type PendingInvoiceImport = AppliedInvoiceImport["finish"] & {
  supplierId: string;
};

/** Después de guardar: registra la factura con el PDF y recuerda equivalencias. */
async function finishInvoiceImport(
  orgSlug: string,
  purchaseOrderId: string | undefined,
  pending: PendingInvoiceImport | null
) {
  if (!(pending && purchaseOrderId)) {
    return;
  }
  const finished = await finishPurchaseInvoiceImportAction({
    orgSlug,
    purchaseOrderId,
    supplierId: pending.supplierId,
    path: pending.path,
    filename: pending.filename,
    registerInvoice: pending.registerInvoice,
    invoice: pending.invoice,
    aliases: pending.aliases,
  });
  if (!finished.success && finished.error) {
    toast.warning(finished.error);
  }
}

function directReceiveError(value: DirectReceiveValues): string | null {
  if (!value.enabled) {
    return null;
  }
  if (!value.expirationDate) {
    return "Indicá el vencimiento de la mercadería para recibirla ahora";
  }
  return null;
}

/** Pido y recibo: la recibe completa apenas se guarda. */
async function receiveNow(
  orgSlug: string,
  purchaseOrderId: string,
  value: DirectReceiveValues,
  router: ReturnType<typeof useRouter>
) {
  const today = new Date().toLocaleDateString("es-AR");
  const received = await receivePurchaseNowAction({
    orgSlug,
    purchaseOrderId,
    warehouseId: value.warehouseId || undefined,
    lotNumber: value.invoiceNumber.trim() || `Compra ${today}`,
    expirationDate: value.expirationDate,
  });
  if (received.success) {
    toast.success("Compra registrada y recibida: ya está en el stock.");
    router.push(`/org/${orgSlug}/compras`);
    return;
  }
  toast.error(received.error);
  router.push(`/org/${orgSlug}/compras/${purchaseOrderId}`);
}

/** Después de guardar: si es "pido y recibo", la recibe; si no, al listado. */
async function afterCreate(
  orgSlug: string,
  purchaseId: string | undefined,
  value: DirectReceiveValues,
  router: ReturnType<typeof useRouter>
) {
  if (value.enabled && purchaseId) {
    await receiveNow(orgSlug, purchaseId, value, router);
    return;
  }
  router.push(`/org/${orgSlug}/compras`);
}

function NewPurchaseContent() {
  const params = useParams();
  const router = useRouter();
  const orgSlug = params.orgSlug as string;

  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(
    null
  );
  const [purchaseItems, setPurchaseItems] = useState<PurchaseItem[]>([]);
  const [formValues, setFormValues] = useState<Partial<PurchaseFormValues>>({
    purchase_date: new Date(),
    payable_origin: "PURCHASE_NOTE",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [globalDiscountPercent, setGlobalDiscountPercent] = useState<number>(0);
  const [selectedTaxIds, setSelectedTaxIds] = useState<string[]>([]);
  const [importedValues, setImportedValues] = useState<{
    version: number;
    purchase_date: Date;
    expiration_days: number | null;
  }>();
  const [pendingImport, setPendingImport] =
    useState<PendingInvoiceImport | null>(null);
  const [directReceive, setDirectReceive] =
    useState<DirectReceiveValues>(defaultDirectReceive);

  const { data: suppliers = [], isLoading: isLoadingSuppliers } =
    useSuppliers(orgSlug);
  const { data: products = [], isLoading: isLoadingProducts } =
    useProductsBySupplier(orgSlug, selectedSupplierId);
  const { data: categories = [] } = useCategories(orgSlug);
  const { data: taxes = [] } = useTaxes(orgSlug);

  const productIds = useMemo(
    () => Array.from(new Set(purchaseItems.map((item) => item.product_id))),
    [purchaseItems]
  );

  const { data: productTaxes = new Map() } = useProductTaxes(
    orgSlug,
    productIds
  );

  const selectedTaxes = useMemo(
    () => taxes.filter((tax) => selectedTaxIds.includes(tax.id)),
    [taxes, selectedTaxIds]
  );

  const fallbackTaxes = useMemo(
    () =>
      selectedTaxes.length > 0
        ? toFallbackItemTaxes(
            selectedTaxes.map((tax: Tax) => ({
              taxId: tax.id,
              name: tax.name,
              rate: tax.rate,
            }))
          )
        : [],
    [selectedTaxes]
  );

  const { createPurchase } = usePurchaseMutations(orgSlug);

  const handleAddItem = (item: PurchaseItem) => {
    setPurchaseItems((prev) => [...prev, item]);
  };

  const handleUpdateItem = (index: number, item: PurchaseItem) => {
    setPurchaseItems((prev) => {
      const newItems = [...prev];
      newItems[index] = item;
      return newItems;
    });
  };

  const handleRemoveItem = (index: number) => {
    setPurchaseItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleInvoiceImport = (imported: AppliedInvoiceImport) => {
    const purchaseDate = new Date(`${imported.purchaseDate}T12:00:00`);
    setSelectedSupplierId(imported.supplierId);
    setFormValues((prev) => ({
      ...prev,
      supplier_id: imported.supplierId,
      purchase_date: purchaseDate,
      expiration_days: imported.expirationDays,
    }));
    setImportedValues((prev) => ({
      version: (prev?.version ?? 0) + 1,
      purchase_date: purchaseDate,
      expiration_days: imported.expirationDays,
    }));
    setPurchaseItems(imported.items);
    setGlobalDiscountPercent(imported.globalDiscountPercent);
    const vatTaxIds = taxes
      .filter(
        (tax) =>
          tax.name.toLowerCase().includes("iva") &&
          imported.vatRates.includes(Number(tax.rate))
      )
      .map((tax) => tax.id);
    setSelectedTaxIds(vatTaxIds);
    setPendingImport({ ...imported.finish, supplierId: imported.supplierId });
  };

  const handleFormChange = (values: Partial<PurchaseFormValues>) => {
    setFormValues((prev) => ({ ...prev, ...values }));
  };

  const purchaseCurrency = useMemo(() => {
    const productCurrencyById = new Map(
      products.map((p) => [p.id, p.currency ?? "ARS"])
    );
    return purchaseItems.length > 0 && purchaseItems[0].product_id
      ? (productCurrencyById.get(purchaseItems[0].product_id) ?? "ARS")
      : "ARS";
  }, [products, purchaseItems]);

  const validateForm = useCallback((): string | null => {
    if (!selectedSupplierId) {
      return "Debe seleccionar un proveedor";
    }
    if (purchaseItems.length === 0) {
      return "Debe agregar al menos un producto a la compra";
    }
    if (!formValues.purchase_date) {
      return "Debe seleccionar una fecha de compra";
    }
    return null;
  }, [selectedSupplierId, purchaseItems.length, formValues.purchase_date]);

  const preparePurchaseData = useCallback(() => {
    const purchaseDateStr = formValues.purchase_date
      ?.toISOString()
      .split("T")[0];

    if (!purchaseDateStr) {
      throw new Error("Fecha de compra inválida");
    }

    // A note of purchase always creates a payable. With no explicit term its
    // due date is the purchase date, matching the form's displayed fallback.
    let expirationDateStr: string | undefined = purchaseDateStr;
    if (
      formValues.expiration_days &&
      formValues.expiration_days > 0 &&
      formValues.purchase_date
    ) {
      const expirationDate = new Date(formValues.purchase_date);
      expirationDate.setDate(
        expirationDate.getDate() + formValues.expiration_days
      );
      expirationDateStr = expirationDate.toISOString().split("T")[0];
    }

    const invoiceNumber = directReceive.enabled
      ? directReceive.invoiceNumber.trim()
      : "";
    return {
      orgSlug,
      supplier_id: selectedSupplierId ?? "",
      purchase_date: purchaseDateStr,
      expiration_date: expirationDateStr,
      remittance_number: invoiceNumber || undefined,
      currency: purchaseCurrency,
      payable_origin: formValues.payable_origin ?? "PURCHASE_NOTE",
      items: purchaseItems.map((item) => {
        const isWeightOrVolume =
          item.unit_of_measure === "KG" ||
          item.unit_of_measure === "LT" ||
          item.unit_of_measure === "MT";

        let unitQuantity: number;
        if (
          isWeightOrVolume &&
          item.weight_per_unit &&
          item.weight_per_unit > 0
        ) {
          unitQuantity = item.quantity * item.weight_per_unit;
        } else {
          unitQuantity = item.quantity;
        }

        return {
          product_id: item.product_id,
          quantity: item.quantity,
          unit_quantity: unitQuantity,
          unit_cost: item.unit_cost,
          subtotal: item.subtotal,
          discount_percentage: item.discount_percent ?? 0,
          unit_of_measure: item.unit_of_measure,
          variant_stocks: item.has_variants ? item.variant_stocks : undefined,
          taxes: item.taxes,
        };
      }),
      taxes: selectedTaxIds.length > 0 ? fallbackTaxes : undefined,
      global_discount_percentage:
        globalDiscountPercent > 0 ? globalDiscountPercent : undefined,
    };
  }, [
    orgSlug,
    selectedSupplierId,
    formValues,
    purchaseItems,
    globalDiscountPercent,
    purchaseCurrency,
    selectedTaxIds,
    fallbackTaxes,
    directReceive,
  ]);

  const handleSubmit = useCallback(async () => {
    setError(null);

    const validationError = validateForm() ?? directReceiveError(directReceive);
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);

    try {
      const purchaseData = preparePurchaseData();
      const result = await createPurchase.mutateAsync(purchaseData);

      if (result.success) {
        const purchaseId = (result.data as { id?: string } | undefined)?.id;
        await finishInvoiceImport(
          orgSlug,
          purchaseId,
          pendingImport?.supplierId === selectedSupplierId
            ? pendingImport
            : null
        );
        await afterCreate(orgSlug, purchaseId, directReceive, router);
      } else {
        setError(result.error ?? "Error al crear la compra");
      }
    } catch (err) {
      const errorMessage =
        err instanceof Error
          ? err.message
          : "Error desconocido al crear la compra";
      setError(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  }, [
    validateForm,
    preparePurchaseData,
    createPurchase,
    router,
    orgSlug,
    pendingImport,
    selectedSupplierId,
    directReceive,
  ]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key === "Enter" &&
        selectedSupplierId &&
        purchaseItems.length > 0 &&
        !isSubmitting
      ) {
        e.preventDefault();
        handleSubmit();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [selectedSupplierId, purchaseItems.length, isSubmitting, handleSubmit]);

  if (isLoadingSuppliers) {
    return <LoadingState />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href={`/org/${orgSlug}/compras`}>
            <Button size="sm" variant="ghost">
              <ArrowLeft className="h-4 w-4" />
              Volver a Compras
            </Button>
          </Link>
        </div>
      </div>

      <div className="space-y-2">
        <h1 className="font-heading text-3xl">Nueva compra</h1>
        <p className="text-muted-foreground">
          Complete los datos de la orden de compra y agregue los productos
        </p>
      </div>

      {/* Error Message */}
      {error && (
        <Card className="border-destructive">
          <CardContent className="pt-6">
            <p className="text-destructive text-sm">{error}</p>
          </CardContent>
        </Card>
      )}

      {/* Main Content */}
      <div className="flex flex-col gap-6 lg:flex-row">
        <div className="flex-1 space-y-6">
          <InvoiceImportCard
            onApply={handleInvoiceImport}
            orgSlug={orgSlug}
            supplierProducts={products}
            suppliers={suppliers}
          />

          {/* Purchase Form */}
          <Card>
            <CardContent className="pt-6">
              <PurchaseForm
                importedValues={importedValues}
                onFormChange={handleFormChange}
                onSupplierChange={setSelectedSupplierId}
                onTaxesChange={setSelectedTaxIds}
                orgSlug={orgSlug}
                selectedSupplierId={selectedSupplierId}
                selectedTaxIds={selectedTaxIds}
                suppliers={suppliers}
                taxes={taxes}
              />
            </CardContent>
          </Card>

          <DirectReceiveCard
            onChange={setDirectReceive}
            orgSlug={orgSlug}
            value={directReceive}
          />

          {/* Purchase Items */}
          <PurchaseItemsList
            categories={categories}
            fallbackTaxes={fallbackTaxes}
            globalDiscountPercent={globalDiscountPercent}
            isLoadingProducts={isLoadingProducts}
            items={purchaseItems}
            onAddItem={handleAddItem}
            onRemoveItem={handleRemoveItem}
            onUpdateItem={handleUpdateItem}
            orgSlug={orgSlug}
            products={products}
            productTaxes={productTaxes}
            taxes={taxes}
          />
        </div>

        {/* Summary Sidebar */}
        <div className="w-full lg:w-72 xl:w-80">
          <PurchaseSummary
            currency={purchaseCurrency}
            disabled={
              isSubmitting || !selectedSupplierId || purchaseItems.length === 0
            }
            fallbackTaxes={fallbackTaxes}
            globalDiscountPercent={globalDiscountPercent}
            isSubmitting={isSubmitting}
            items={purchaseItems}
            onGlobalDiscountChange={setGlobalDiscountPercent}
            onSubmit={handleSubmit}
            productTaxes={productTaxes}
          />
        </div>
      </div>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-10 w-48" />
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96" />
      </div>
      <div className="flex gap-6">
        <div className="flex-1 space-y-6">
          <Skeleton className="h-64" />
          <Skeleton className="h-96" />
        </div>
        <Skeleton className="h-96 w-80" />
      </div>
    </div>
  );
}

export default function NewPurchasePage() {
  return <NewPurchaseContent />;
}
