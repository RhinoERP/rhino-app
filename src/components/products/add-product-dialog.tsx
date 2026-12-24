"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CaretUpDownIcon, CheckIcon, PlusIcon, X } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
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
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useCategoryMutations } from "@/modules/categories/hooks/use-categories-mutations";
import {
  createProductAction,
  getProductVariantsAction,
  updateProductAction,
} from "@/modules/inventory/actions/product.actions";
import { getProductPresentations } from "@/modules/inventory/actions/product-presentations";
import { stockMetricsQueryKey } from "@/modules/inventory/queries/query-keys";
import type { Product } from "@/modules/inventory/types";
import {
  catalogChanges,
  type ProductCatalog,
} from "@/modules/inventory/utils/product-catalog";
import {
  normalizeTalleValue,
  normalizeVariantValue,
} from "@/modules/inventory/utils/variant-utils";
import { useOrgSettings } from "@/modules/organizations/hooks/use-org-settings";
import type { Tax } from "@/modules/taxes/types";
import { ProductCatalogFields } from "./product-catalog-fields";
import {
  discardProductImage,
  ProductImage,
  uploadProductImage,
} from "./product-image";
import { VariantCombinationPreview } from "./variant-combination-preview";

const productSchema = z
  .object({
    name: z.string().min(1, "El nombre del producto es obligatorio"),
    sku: z.string().min(1, "El SKU es obligatorio"),
    barcode: z.string().optional(),
    description: z.string().optional(),
    brand: z.string().optional(),
    profit_margin: z
      .number()
      .min(0, "El margen debe ser mayor o igual a 0")
      .optional(),
    min_stock: z
      .number()
      .min(0, "El stock mínimo debe ser mayor o igual a 0")
      .optional(),
    category_id: z.string().optional(),
    supplier_id: z.string().optional(),
    unit_of_measure: z.enum(["UN", "KG", "LT", "MT", "CAJA"]),
    units_per_box: z.number().optional(),
    boxes_per_pallet: z.number().optional(),
    weight_per_unit: z.number().optional(),
    tracks_stock_units: z.boolean().optional(),
    accounting_account_code: z.string().optional(),
    has_variants: z.boolean().optional(),
    talles: z.array(z.string().min(1)).optional(),
    colores: z.array(z.string().min(1)).optional(),
    tax_ids: z.array(z.string()).optional(),
  })
  .superRefine((values, context) => {
    if (
      values.unit_of_measure === "CAJA" &&
      (!Number.isSafeInteger(values.units_per_box) ||
        (values.units_per_box ?? 0) <= 0)
    ) {
      context.addIssue({
        code: "custom",
        path: ["units_per_box"],
        message: "Indica cuántas unidades contiene cada caja",
      });
    }
    if (values.unit_of_measure === "CAJA" && values.has_variants) {
      context.addIssue({
        code: "custom",
        path: ["has_variants"],
        message: "Los productos por caja no admiten variantes",
      });
    }
  });

type ProductFormValues = z.infer<typeof productSchema>;

type AddProductDialogProps = {
  orgSlug: string;
  onCreated?: () => void;
  onUpdated?: () => void;
  product?: Product | null;
  trigger?: ReactNode;
  categories?: Array<{ id: string; name: string }>;
  suppliers?: Array<{ id: string; name: string }>;
  isProductionEnabled?: boolean;
  isAccountingEnabled?: boolean;
  taxes?: Tax[];
  selectedProductTaxIds?: string[];
};

const EMPTY_SELECTED_TAX_IDS: string[] = [];

const getButtonText = (isSubmitting: boolean, isEditing: boolean): string => {
  if (isSubmitting) {
    return isEditing ? "Actualizando..." : "Guardando...";
  }
  return isEditing ? "Actualizar producto" : "Guardar producto";
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Complex form with multiple fields and validations
export function AddProductDialog({
  orgSlug,
  onCreated,
  onUpdated,
  product,
  trigger,
  categories: categoriesProp = [],
  suppliers = [],
  isProductionEnabled = false,
  taxes = [],
  selectedProductTaxIds = EMPTY_SELECTED_TAX_IDS,
  isAccountingEnabled = false,
}: AddProductDialogProps) {
  const { data: orgSettings } = useOrgSettings(orgSlug);
  const caseUnitsEnabled = orgSettings?.case_units_enabled ?? false;
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [catalog, setCatalog] = useState<ProductCatalog>({});
  const [photo, setPhoto] = useState<File | null | undefined>();
  const options = useQuery({
    queryKey: ["product-presentations", orgSlug],
    queryFn: () => getProductPresentations(orgSlug),
    enabled: open,
  });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categorySearch, setCategorySearch] = useState("");
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);

  const { createCategory } = useCategoryMutations(orgSlug);

  // Prefer provided categories over fetching from API to avoid SSR issues
  const categories = categoriesProp;

  const isEditing = Boolean(product);

  const defaultValues = useMemo(
    () => ({
      name: product?.name || "",
      sku: product?.sku || "",
      barcode: product?.barcode || "",
      description: product?.description || "",
      brand: product?.brand || "",
      profit_margin:
        (product as unknown as { profit_margin?: number })?.profit_margin ??
        undefined,
      min_stock:
        (product as unknown as { min_stock?: number })?.min_stock ?? undefined,
      category_id: product?.category_id || "",
      supplier_id: product?.supplier_id || "",
      unit_of_measure: (product?.unit_of_measure ||
        "UN") as ProductFormValues["unit_of_measure"],
      units_per_box: product?.units_per_box ?? undefined,
      boxes_per_pallet: product?.boxes_per_pallet ?? undefined,
      weight_per_unit:
        (product as unknown as { weight_per_unit?: number })?.weight_per_unit ??
        undefined,
      tracks_stock_units: Boolean(product?.tracks_stock_units),
      accounting_account_code:
        (product as unknown as { accounting_account_code?: string })
          ?.accounting_account_code ?? "",
      has_variants: Boolean(product?.has_variants),
      talles: [],
      colores: [],
      tax_ids: selectedProductTaxIds,
    }),
    [product, selectedProductTaxIds]
  );

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema as never),
    defaultValues,
  });

  const selectedUnitOfMeasure = watch("unit_of_measure");
  const trackingUnitsEnabled = watch("tracks_stock_units");
  const hasVariantsEnabled = watch("has_variants");

  const [talleInput, setTalleInput] = useState("");
  const [colorInput, setColorInput] = useState("");
  const [talles, setTalles] = useState<string[]>([]);
  const [colores, setColores] = useState<string[]>([]);
  const selectedTaxIds = watch("tax_ids") ?? [];

  useEffect(() => {
    if (open) {
      reset(defaultValues);
    }
  }, [open, reset, defaultValues]);

  useEffect(() => {
    if (selectedUnitOfMeasure !== "KG" && selectedUnitOfMeasure !== "LT") {
      setValue("tracks_stock_units", false);
    }
  }, [selectedUnitOfMeasure, setValue]);

  useEffect(() => {
    if (open && product?.has_variants) {
      getProductVariantsAction(orgSlug, product.id).then((variants) => {
        const uniqueTalles = [...new Set(variants.map((v) => v.talle))];
        const uniqueColores = [...new Set(variants.map((v) => v.color))];
        setTalles(uniqueTalles);
        setColores(uniqueColores);
      });
    } else if (open && !product?.has_variants) {
      setTalles([]);
      setColores([]);
    }
  }, [open, product?.id, product?.has_variants, orgSlug]);

  const resetForm = () => {
    setCatalog({});
    setPhoto(undefined);
    setErrorMessage(null);
    setTalles([]);
    setColores([]);
    setTalleInput("");
    setColorInput("");
    reset();
  };

  const handleClose = () => {
    setOpen(false);
    resetForm();
  };

  const handleSuccess = () => {
    queryClient.invalidateQueries({ queryKey: stockMetricsQueryKey(orgSlug) });
    handleClose();
    if (isEditing) {
      if (onUpdated) {
        onUpdated();
      } else {
        router.refresh();
      }
    } else if (onCreated) {
      onCreated();
    } else {
      router.refresh();
    }
  };

  const handleError = (error: unknown) => {
    const message =
      error instanceof Error
        ? error.message
        : `Error desconocido al ${isEditing ? "actualizar" : "crear"} el producto`;
    setErrorMessage(message);
  };

  const handleCreateNewCategory = async (categoryName: string) => {
    setIsCreatingCategory(true);
    try {
      const result = await createCategory.mutateAsync({
        name: categoryName,
        parent_id: null,
      });

      if (result?.category?.id) {
        setValue("category_id", result.category.id);
        setCategoryOpen(false);
        setCategorySearch("");
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Error al crear la categoría";
      setErrorMessage(message);
    } finally {
      setIsCreatingCategory(false);
    }
  };

  const normalizeOptionalNumber = (value?: number) =>
    typeof value === "number" && !Number.isNaN(value) ? value : undefined;

  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: keeps submit logic together for clarity
  const onSubmit = async (values: ProductFormValues) => {
    setErrorMessage(null);

    const shouldTrackUnits =
      (values.unit_of_measure === "KG" || values.unit_of_measure === "LT") &&
      Boolean(values.tracks_stock_units);

    const details = catalogChanges(catalog, product, values.units_per_box);
    const payload = {
      ...values,
      barcode: values.barcode?.trim() ?? "",
      profit_margin: normalizeOptionalNumber(values.profit_margin),
      min_stock: normalizeOptionalNumber(values.min_stock),
      category_id: values.category_id || undefined,
      supplier_id: values.supplier_id || undefined,
      brand: values.brand?.trim() || undefined,
      description: values.description?.trim() || undefined,
      catalog: Object.keys(details).length ? details : undefined,
      units_per_box: normalizeOptionalNumber(values.units_per_box),
      boxes_per_pallet: normalizeOptionalNumber(values.boxes_per_pallet),
      weight_per_unit: normalizeOptionalNumber(values.weight_per_unit),
      tracks_stock_units: shouldTrackUnits,
      accounting_account_code:
        values.accounting_account_code?.trim() || undefined,
      talles: values.has_variants ? talles : undefined,
      colores: values.has_variants ? colores : undefined,
      tax_ids: values.tax_ids ?? [],
    };

    const orgId = options.data?.orgId ?? product?.organization_id;
    let uploaded: string | undefined;
    try {
      if (isEditing && !product) {
        throw new Error("Producto no encontrado para actualizar");
      }

      const productId = product?.id;
      if (isEditing && !productId) {
        throw new Error("ID de producto faltante");
      }

      if (photo) {
        if (!orgId) {
          throw new Error(
            "No se pudo identificar la organización de la imagen."
          );
        }
        uploaded = await uploadProductImage(orgId, photo);
      }
      const image_url = photo === null ? "" : uploaded;
      const actionResult = isEditing
        ? await updateProductAction({
            ...payload,
            image_url,
            orgSlug,
            productId: productId ?? "",
          })
        : await createProductAction({
            ...payload,
            image_url,
            orgSlug,
          });

      if (!actionResult.success) {
        const action = isEditing ? "actualizar" : "crear";
        throw new Error(
          actionResult.error || `No se pudo ${action} el producto`
        );
      }

      if (orgId && photo !== undefined) {
        await discardProductImage(orgId, product?.image_url);
      }
      handleSuccess();
    } catch (error) {
      if (orgId && uploaded) {
        await discardProductImage(orgId, uploaded);
      }
      handleError(error);
    }
  };

  return (
    <Dialog
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) {
          resetForm();
        }
      }}
      open={open}
    >
      <DialogTrigger asChild>
        {trigger || (
          <Button className="w-full md:w-auto">
            <PlusIcon className="mr-2 h-4 w-4" />
            Nuevo Producto
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[800px]">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? "Editar Producto" : "Agregar Nuevo Producto"}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Actualiza la información del producto."
              : "Completa los datos del producto para agregarlo al inventario."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)}>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2 sm:grid-cols-2 sm:gap-4">
              <div className="grid gap-2">
                <Label htmlFor="name">
                  Nombre del Producto{" "}
                  <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="name"
                  placeholder="Arroz Largo Fino"
                  {...register("name")}
                  disabled={isSubmitting}
                />
                {errors.name && (
                  <p className="text-destructive text-sm">
                    {errors.name.message}
                  </p>
                )}
              </div>

              <div className="grid gap-2">
                <Label htmlFor="sku">
                  Código SKU <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="sku"
                  placeholder="ARR-001"
                  {...register("sku")}
                  disabled={isSubmitting}
                />
                {errors.sku && (
                  <p className="text-destructive text-sm">
                    {errors.sku.message}
                  </p>
                )}
              </div>
            </div>

            {taxes.length > 0 ? (
              <div className="grid gap-2">
                <Label>Impuestos del producto</Label>
                <div className="grid gap-2 rounded-md border p-3">
                  {taxes.map((tax) => {
                    const checked = selectedTaxIds.includes(tax.id);
                    const checkboxId = `product-tax-${tax.id}`;
                    return (
                      <div
                        className="flex items-center justify-between gap-3 text-sm"
                        key={tax.id}
                      >
                        <Label className="cursor-pointer" htmlFor={checkboxId}>
                          {tax.name} ({tax.rate}%)
                        </Label>
                        <Checkbox
                          checked={checked}
                          disabled={isSubmitting}
                          id={checkboxId}
                          onCheckedChange={(value) => {
                            const nextChecked = value === true;
                            setValue(
                              "tax_ids",
                              nextChecked
                                ? Array.from(
                                    new Set([...selectedTaxIds, tax.id])
                                  )
                                : selectedTaxIds.filter((id) => id !== tax.id)
                            );
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="grid gap-2">
              <Label htmlFor="description">Descripción</Label>
              <Input
                id="description"
                placeholder="Descripción detallada del producto..."
                {...register("description")}
                disabled={isSubmitting}
              />
              {errors.description && (
                <p className="text-destructive text-sm">
                  {errors.description.message}
                </p>
              )}
            </div>

            <div className="grid gap-2 sm:grid-cols-3 sm:gap-4">
              <div className="grid gap-2">
                <Label htmlFor="brand">Marca</Label>
                <Input
                  id="brand"
                  placeholder="Ej: Marolio"
                  {...register("brand")}
                  disabled={isSubmitting}
                />
                {errors.brand && (
                  <p className="text-destructive text-sm">
                    {errors.brand.message}
                  </p>
                )}
              </div>

              {isAccountingEnabled && (
                <div className="grid gap-2">
                  <Label htmlFor="accounting_account_code">
                    Cuenta contable
                  </Label>
                  <Input
                    id="accounting_account_code"
                    placeholder="Ej: VENTAS_CALZADO"
                    {...register("accounting_account_code")}
                    disabled={isSubmitting}
                  />
                </div>
              )}

              <div className="grid gap-2">
                <Label htmlFor="category_id">Categoría</Label>
                <Popover onOpenChange={setCategoryOpen} open={categoryOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      aria-expanded={categoryOpen}
                      className="w-full justify-between"
                      disabled={isSubmitting || isCreatingCategory}
                      role="combobox"
                      variant="outline"
                    >
                      {watch("category_id")
                        ? categories.find(
                            (category) => category.id === watch("category_id")
                          )?.name
                        : "Seleccionar"}
                      <CaretUpDownIcon className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-full p-0">
                    <Command>
                      <CommandInput
                        onValueChange={setCategorySearch}
                        placeholder="Buscar o crear..."
                        value={categorySearch}
                      />
                      <CommandList>
                        <CommandEmpty>
                          {categorySearch.trim() ? (
                            <Button
                              className="w-full"
                              disabled={isCreatingCategory}
                              onClick={() =>
                                handleCreateNewCategory(categorySearch.trim())
                              }
                              size="sm"
                              variant="ghost"
                            >
                              <PlusIcon className="mr-2 h-4 w-4" />
                              Crear "{categorySearch.trim()}"
                            </Button>
                          ) : (
                            "No se encontraron categorías"
                          )}
                        </CommandEmpty>
                        <CommandGroup>
                          <CommandItem
                            onSelect={() => {
                              setValue("category_id", "");
                              setCategoryOpen(false);
                              setCategorySearch("");
                            }}
                            value="none"
                          >
                            <CheckIcon
                              className={cn(
                                "mr-2 h-4 w-4",
                                watch("category_id")
                                  ? "opacity-0"
                                  : "opacity-100"
                              )}
                            />
                            Sin categoría
                          </CommandItem>
                          {categories.map((category) => (
                            <CommandItem
                              key={category.id}
                              onSelect={() => {
                                setValue("category_id", category.id);
                                setCategoryOpen(false);
                                setCategorySearch("");
                              }}
                              value={category.name}
                            >
                              <CheckIcon
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  watch("category_id") === category.id
                                    ? "opacity-100"
                                    : "opacity-0"
                                )}
                              />
                              {category.name}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="supplier_id">Proveedor</Label>
                <Select
                  disabled={isSubmitting}
                  onValueChange={(value) => {
                    setValue("supplier_id", value === "none" ? "" : value);
                  }}
                  value={watch("supplier_id") || ""}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Seleccionar" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sin proveedor</SelectItem>
                    {suppliers.map((supplier) => (
                      <SelectItem key={supplier.id} value={supplier.id}>
                        {supplier.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 sm:gap-4">
              <div className="grid gap-2">
                <Label htmlFor="profit_margin">Margen de Ganancia (%)</Label>
                <Input
                  id="profit_margin"
                  inputMode="decimal"
                  placeholder="Ej: 25"
                  {...register("profit_margin", {
                    setValueAs: (v) =>
                      v === "" || v === null || v === undefined
                        ? undefined
                        : Number(v),
                  })}
                  disabled={isSubmitting}
                />
                {errors.profit_margin && (
                  <p className="text-destructive text-sm">
                    {errors.profit_margin.message}
                  </p>
                )}
              </div>

              <div className="grid gap-2">
                <Label htmlFor="min_stock">Stock Mínimo</Label>
                <Input
                  id="min_stock"
                  inputMode="numeric"
                  placeholder="Ej: 10"
                  {...register("min_stock", {
                    setValueAs: (v) =>
                      v === "" || v === null || v === undefined
                        ? undefined
                        : Number(v),
                  })}
                  disabled={isSubmitting}
                />
                {errors.min_stock && (
                  <p className="text-destructive text-sm">
                    {errors.min_stock.message}
                  </p>
                )}
              </div>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="unit_of_measure">
                Unidad de Medida (unidad de facturación)
              </Label>
              <Select
                disabled={isSubmitting}
                onValueChange={(value) => {
                  setValue(
                    "unit_of_measure",
                    value as ProductFormValues["unit_of_measure"]
                  );
                }}
                value={selectedUnitOfMeasure}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="UN">Unidad</SelectItem>
                  <SelectItem value="KG">Kilogramo</SelectItem>
                  <SelectItem value="LT">Litro</SelectItem>
                  <SelectItem value="MT">Metro</SelectItem>
                  {(caseUnitsEnabled ||
                    product?.unit_of_measure === "CAJA") && (
                    <SelectItem
                      disabled={Boolean(hasVariantsEnabled)}
                      value="CAJA"
                    >
                      Caja
                    </SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>

            {(selectedUnitOfMeasure === "KG" ||
              selectedUnitOfMeasure === "LT") && (
              <div className="rounded-md border bg-muted/30 px-3 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <Label className="font-medium text-sm">
                      Seguimiento de unidades
                    </Label>
                    <p className="text-muted-foreground text-xs">
                      Guarda cuántas unidades representan los{" "}
                      {selectedUnitOfMeasure === "KG" ? "kg" : "litros"} en
                      stock.
                    </p>
                  </div>
                  <Switch
                    aria-label="Habilitar seguimiento de unidades"
                    checked={trackingUnitsEnabled ?? false}
                    disabled={isSubmitting}
                    onCheckedChange={(checked) =>
                      setValue("tracks_stock_units", checked)
                    }
                  />
                </div>
              </div>
            )}

            <div className="grid gap-2 sm:grid-cols-2 sm:gap-4">
              <div className="grid gap-2">
                <Label htmlFor="units_per_box">Unidades por Caja</Label>
                <Input
                  id="units_per_box"
                  inputMode="numeric"
                  placeholder="Ej: 12"
                  {...register("units_per_box", {
                    setValueAs: (v) =>
                      v === "" || v === null || v === undefined
                        ? undefined
                        : Number(v),
                  })}
                  disabled={isSubmitting}
                />
                {errors.units_per_box && (
                  <p className="text-destructive text-sm">
                    {errors.units_per_box.message}
                  </p>
                )}
              </div>

              <div className="grid gap-2">
                <Label htmlFor="boxes_per_pallet">Cajas por Pallet</Label>
                <Input
                  id="boxes_per_pallet"
                  inputMode="numeric"
                  placeholder="Ej: 48"
                  {...register("boxes_per_pallet", {
                    setValueAs: (v) =>
                      v === "" || v === null || v === undefined
                        ? undefined
                        : Number(v),
                  })}
                  disabled={isSubmitting}
                />
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 sm:gap-4">
              <div className="grid gap-2">
                <Label htmlFor="weight_per_unit">Peso por Unidad</Label>
                <Input
                  id="weight_per_unit"
                  inputMode="decimal"
                  placeholder="Ej: 0.5"
                  {...register("weight_per_unit", {
                    setValueAs: (v) =>
                      v === "" || v === null || v === undefined
                        ? undefined
                        : Number(v),
                  })}
                  disabled={isSubmitting}
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="barcode">Código de barras</Label>
                <Input
                  id="barcode"
                  placeholder="7791234567890"
                  {...register("barcode")}
                  disabled={isSubmitting}
                />
                {errors.barcode && (
                  <p className="text-destructive text-sm">
                    {errors.barcode.message}
                  </p>
                )}
              </div>
            </div>

            {isProductionEnabled && (
              <>
                <div className="rounded-md border bg-muted/30 px-3 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <Label className="font-medium text-sm">
                        ¿Este producto tiene variantes?
                      </Label>
                      <p className="text-muted-foreground text-xs">
                        Permite crear múltiples versiones (ej. talles, colores).
                      </p>
                    </div>
                    <Switch
                      checked={hasVariantsEnabled ?? false}
                      disabled={
                        isSubmitting ||
                        selectedUnitOfMeasure === "CAJA" ||
                        (isEditing && Boolean(product?.has_variants))
                      }
                      onCheckedChange={(checked) => {
                        setValue("has_variants", checked);
                        if (!checked) {
                          setTalles([]);
                          setColores([]);
                          setTalleInput("");
                          setColorInput("");
                        }
                      }}
                    />
                  </div>
                </div>

                {hasVariantsEnabled && (
                  <div className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label className="text-xs">Talles</Label>
                        <div className="flex gap-2">
                          <Input
                            className="h-8 text-sm"
                            disabled={isSubmitting}
                            onChange={(e) => setTalleInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && talleInput.trim()) {
                                e.preventDefault();
                                const v = normalizeTalleValue(talleInput);
                                if (v && !talles.includes(v)) {
                                  setTalles([...talles, v]);
                                }
                                setTalleInput("");
                              }
                            }}
                            placeholder="Agregar talle..."
                            value={talleInput}
                          />
                          <Button
                            disabled={isSubmitting || !talleInput.trim()}
                            onClick={() => {
                              const v = normalizeTalleValue(talleInput);
                              if (v && !talles.includes(v)) {
                                setTalles([...talles, v]);
                              }
                              setTalleInput("");
                            }}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            <PlusIcon className="size-3" />
                          </Button>
                        </div>
                        {talles.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {talles.map((talle) => (
                              <Badge
                                className="pr-0.5"
                                key={talle}
                                variant="secondary"
                              >
                                {talle}
                                <Button
                                  aria-label={`Eliminar talle ${talle}`}
                                  className="ml-0.5 size-5 p-0 hover:bg-transparent"
                                  disabled={isSubmitting}
                                  onClick={() =>
                                    setTalles(talles.filter((t) => t !== talle))
                                  }
                                  size="icon"
                                  type="button"
                                  variant="ghost"
                                >
                                  <X className="size-3" />
                                </Button>
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="space-y-2">
                        <Label className="text-xs">Colores</Label>
                        <div className="flex gap-2">
                          <Input
                            className="h-8 text-sm"
                            disabled={isSubmitting}
                            onChange={(e) => setColorInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && colorInput.trim()) {
                                e.preventDefault();
                                const v = normalizeVariantValue(colorInput);
                                if (v && !colores.includes(v)) {
                                  setColores([...colores, v]);
                                }
                                setColorInput("");
                              }
                            }}
                            placeholder="Agregar color..."
                            value={colorInput}
                          />
                          <Button
                            disabled={isSubmitting || !colorInput.trim()}
                            onClick={() => {
                              const v = normalizeVariantValue(colorInput);
                              if (v && !colores.includes(v)) {
                                setColores([...colores, v]);
                              }
                              setColorInput("");
                            }}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            <PlusIcon className="size-3" />
                          </Button>
                        </div>
                        {colores.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {colores.map((color) => (
                              <Badge
                                className="pr-0.5"
                                key={color}
                                variant="secondary"
                              >
                                {color}
                                <Button
                                  aria-label={`Eliminar color ${color}`}
                                  className="ml-0.5 size-5 p-0 hover:bg-transparent"
                                  disabled={isSubmitting}
                                  onClick={() =>
                                    setColores(
                                      colores.filter((c) => c !== color)
                                    )
                                  }
                                  size="icon"
                                  type="button"
                                  variant="ghost"
                                >
                                  <X className="size-3" />
                                </Button>
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {talles.length > 0 && colores.length > 0 && (
                      <VariantCombinationPreview
                        colores={colores}
                        talles={talles}
                      />
                    )}
                  </div>
                )}
              </>
            )}

            <fieldset
              className="grid gap-4 border-t pt-4"
              disabled={isSubmitting}
            >
              <legend className="pr-2 font-medium">
                Imagen y datos opcionales
              </legend>
              <ProductImage
                file={photo}
                name={product?.name ?? "Vista previa del producto"}
                path={photo === null ? null : product?.image_url}
              />
              <label className="grid gap-2 text-sm" htmlFor="product-image">
                Imagen del producto (JPG, PNG o WebP, hasta 5 MB)
                <Input
                  accept="image/jpeg,image/png,image/webp"
                  id="product-image"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setPhoto(file);
                    }
                    e.target.value = "";
                  }}
                  type="file"
                />
              </label>
              {(photo || (photo !== null && product?.image_url)) && (
                <Button
                  className="justify-self-start"
                  onClick={() => setPhoto(null)}
                  type="button"
                  variant="outline"
                >
                  Quitar imagen
                </Button>
              )}
              {photo !== undefined && product?.image_url && (
                <Button
                  className="justify-self-start"
                  onClick={() => setPhoto(undefined)}
                  type="button"
                  variant="ghost"
                >
                  Restaurar imagen original
                </Button>
              )}
              <ProductCatalogFields
                changes={catalog}
                onChange={setCatalog}
                options={options.data?.presentations}
                orgSlug={orgSlug}
                product={product}
                refresh={options.refetch}
                suppliers={suppliers}
                units={watch("units_per_box")}
              />
            </fieldset>
            {errorMessage && (
              <div className="rounded-md bg-red-50 p-3 text-red-800 text-sm dark:bg-red-900/20 dark:text-red-400">
                {errorMessage}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              disabled={isSubmitting}
              onClick={handleClose}
              type="button"
              variant="outline"
            >
              Cancelar
            </Button>
            <Button disabled={isSubmitting} type="submit">
              {getButtonText(isSubmitting, isEditing)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
