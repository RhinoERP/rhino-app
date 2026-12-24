"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { normalizeData, parseExcelFile } from "@/lib/excel-parser";
import { productImportColumns } from "@/lib/product-import-columns";
import { createClient } from "@/lib/supabase/server";
import { parseCustomerPaymentDays } from "@/modules/customers/utils/customer-payment-days";
import { createProductForOrg } from "@/modules/inventory/service/inventory.service";
import { setWarehouseStockBalance } from "@/modules/inventory/service/stock-maintenance.service";
import { getAvailableWarehouses } from "@/modules/inventory/service/warehouse-stock.service";
import { parseProductCatalog } from "@/modules/inventory/utils/product-catalog";
import {
  resolveProductImportSupplier,
  resolveProductImportVariants,
} from "@/modules/inventory/utils/product-import-validation";
import {
  resolveImportVariant,
  resolveImportWarehouse,
} from "@/modules/inventory/utils/stock-import-identity";
import { getOrganizationMembersBySlug } from "@/modules/organizations/service/members.service";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";
import { createHistoricalCredits } from "@/modules/sales/service/historical-credit.service";
import { createHistoricalDebts } from "@/modules/sales/service/historical-debt.service";
import type { Database } from "@/types/supabase";

type ImportResult = {
  success: boolean;
  message: string;
  imported?: number;
  errors?: string[];
};

type Category = { id: string; name: string };
type Supplier = { id: string; name: string };
type Tax = { id: string; name: string };
const DDMMYYYY_REGEX = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const YYYYMMDD_REGEX = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const NUMERIC_STRING_REGEX = /^\d+(\.\d+)?$/;
const UNIT_MAP: Record<
  string,
  Database["public"]["Enums"]["unit_of_measure_type"]
> = {
  // Unidades
  UN: "UN",
  U: "UN",
  UNIDAD: "UN",
  UNIDADES: "UN",
  // Kilos
  KG: "KG",
  KGS: "KG",
  KILO: "KG",
  KILOS: "KG",
  KILOGRAMO: "KG",
  KILOGRAMOS: "KG",
  // Litros
  LT: "LT",
  LTS: "LT",
  L: "LT",
  LITRO: "LT",
  LITROS: "LT",
  // Presentation by case
  CAJA: "CAJA",
  CAJAS: "CAJA",
};

function toIsoDateString(date: Date): string | null {
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseExcelSerialDate(serial: number): string | null {
  if (!Number.isFinite(serial) || serial <= 0) {
    return null;
  }
  const excelEpoch = Date.UTC(1899, 11, 30);
  const millis = Math.round(serial * 86_400_000);
  return toIsoDateString(new Date(excelEpoch + millis));
}

function getRequiredColumnErrorMessage(columnName: string, rowIndex: number) {
  return `La columna '${columnName}' es obligatoria y está vacía en la fila ${rowIndex + 3}.`;
}

function findCategoryId(
  categoryName: string | undefined,
  categories: Category[] | null
): string | undefined {
  if (!categoryName || typeof categoryName !== "string") {
    return;
  }
  const normalizedName = categoryName.trim().toLowerCase();
  return categories?.find(
    (cat) => cat.name.trim().toLowerCase() === normalizedName
  )?.id;
}

function parseNumericField(value: unknown): number | undefined {
  if (value === null || value === undefined) {
    return;
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }

  let normalized = String(value).trim();
  if (!normalized) {
    return;
  }

  if (normalized.includes(",") && normalized.includes(".")) {
    normalized = normalized.replace(/\./g, "").replace(",", ".");
  } else {
    normalized = normalized.replace(",", ".");
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function isEmptyField(value: unknown): boolean {
  if (value === null || value === undefined) {
    return true;
  }

  if (typeof value === "string") {
    return value.trim().length === 0;
  }

  return false;
}

function normalizeBarcodeKey(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }

  const normalized = String(value).trim().toLowerCase();
  return normalized ? normalized : null;
}

function getUnitOfMeasure(
  unit: unknown
): Database["public"]["Enums"]["unit_of_measure_type"] {
  if (!unit) {
    return "UN";
  }

  const sanitizedUnit = String(unit)
    .toUpperCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  return UNIT_MAP[sanitizedUnit] || "UN";
}

type PresentationMap = Map<string, string>;

function importCatalog(
  row: Record<string, unknown>,
  presentations: PresentationMap,
  units?: number,
  supplierId?: string
) {
  const text = (key: string) => String(row[key] ?? "").trim();
  if (!productImportColumns.some(([key]) => text(key))) {
    return;
  }
  function flag(key: string) {
    const value = text(key).toUpperCase();
    if (!value) {
      return null;
    }
    if (["SI", "SÍ", "TRUE", "1"].includes(value)) {
      return true;
    }
    if (["NO", "FALSE", "0"].includes(value)) {
      return false;
    }
    throw new Error(`Valor inválido en ${key}. Usá Sí o No.`);
  }
  function amount(key: string) {
    if (!text(key)) {
      return;
    }
    const n = parseNumericField(row[key]);
    if (n === undefined || n < 0) {
      throw new Error(`Medida inválida en ${key}.`);
    }
    return n;
  }
  function presentation(key: string) {
    if (!text(key)) {
      return null;
    }
    const id = presentations.get(text(key).toUpperCase());
    if (!id) {
      throw new Error(`No existe la presentación "${text(key)}".`);
    }
    return id;
  }
  const code = text("supplier_product_code");
  if (code && !supplierId) {
    throw new Error("Falta el proveedor para el código indicado.");
  }
  let date: string | null = null;
  if (text("original_created_at")) {
    try {
      date = normalizeSaleDate(row.original_created_at);
    } catch {
      throw new Error("Fecha de alta original inválida.");
    }
  }
  const unit = text("content_unit").toUpperCase();
  if (unit !== "" && unit !== "LT" && unit !== "KG" && unit !== "UN") {
    throw new Error("Unidad de contenido inválida. Usá LT, KG o UN.");
  }
  return parseProductCatalog(
    {
      is_alcoholic: flag("is_alcoholic"),
      is_mobile_enabled: flag("is_mobile_enabled"),
      box_barcode: text("box_barcode") === "0" ? null : text("box_barcode"),
      unit_presentation_id: presentation("unit_presentation"),
      box_presentation_id: presentation("box_presentation"),
      content_unit: unit || null,
      content_per_box: amount("content_per_box"),
      content_per_unit: amount("content_per_unit"),
      weight_per_box: amount("weight_per_box"),
      original_created_at: date,
      supplier_codes:
        code && supplierId
          ? [{ supplier_id: supplierId, supplier_product_code: code }]
          : [],
    },
    units
  );
}

type ProcessProductRowOptions = {
  presentations: PresentationMap;
  row: Record<string, unknown>;
  index: number;
  orgSlug: string;
  categories: Category[] | null;
  suppliers: Supplier[] | null;
  taxes: Tax[] | null;
  existingCombinations: Set<string>;
  existingBarcodes: Set<string>;
  importingCombinations: Set<string>;
  importingBarcodes: Set<string>;
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: merges row-level import validations for SKU, barcode, and pricing in one place.
async function processProductRow(
  options: ProcessProductRowOptions
): Promise<{ success: boolean; error?: string }> {
  const {
    row,
    index,
    orgSlug,
    categories,
    suppliers,
    taxes,
    existingCombinations,
    existingBarcodes,
    importingCombinations,
    importingBarcodes,
  } = options;
  if (!row.name) {
    return {
      success: false,
      error: getRequiredColumnErrorMessage("Nombre", index),
    };
  }

  if (!row.sku) {
    return {
      success: false,
      error: getRequiredColumnErrorMessage("Código SKU", index),
    };
  }

  const category_id = findCategoryId(
    row.category as string | undefined,
    categories
  );
  const supplier = resolveProductImportSupplier(row.supplier, suppliers ?? []);
  if ("error" in supplier) {
    return { success: false, error: `Fila ${index + 3}: ${supplier.error}` };
  }
  const supplier_id = supplier.supplierId;

  const skuLower = String(row.sku).toLowerCase();
  const combinationKey = `${supplier_id || "null"}:${skuLower}`;

  if (existingCombinations.has(combinationKey)) {
    return {
      success: false,
      error: `Fila ${index + 3}: SKU "${row.sku}" ya existe en la base de datos`,
    };
  }

  if (importingCombinations.has(combinationKey)) {
    return {
      success: false,
      error: `Fila ${index + 3}: SKU "${row.sku}" está duplicado en este archivo`,
    };
  }

  const rawBarcode = row.barcode;
  const resolvedBarcode =
    normalizeBarcodeKey(rawBarcode) ?? normalizeBarcodeKey(row.sku);

  if (!resolvedBarcode) {
    return {
      success: false,
      error: `Fila ${index + 3}: No se pudo resolver un código de barras válido.`,
    };
  }

  if (existingBarcodes.has(resolvedBarcode)) {
    return {
      success: false,
      error: `Fila ${index + 3}: Código de barras "${resolvedBarcode}" ya existe en la base de datos`,
    };
  }

  if (importingBarcodes.has(resolvedBarcode)) {
    return {
      success: false,
      error: `Fila ${index + 3}: Código de barras "${resolvedBarcode}" está duplicado en este archivo`,
    };
  }

  const rawProfitMargin = row.profit_margin;
  const parsedProfitMargin = parseNumericField(rawProfitMargin);
  const profitMarginIsEmpty = isEmptyField(rawProfitMargin);

  if (!profitMarginIsEmpty && parsedProfitMargin === undefined) {
    return {
      success: false,
      error: `Fila ${index + 3}: El margen de ganancia no es válido`,
    };
  }

  const profit_margin = profitMarginIsEmpty ? 0 : parsedProfitMargin;
  if (typeof profit_margin === "number" && profit_margin < 0) {
    return {
      success: false,
      error: `Fila ${index + 3}: El margen debe ser mayor o igual a 0`,
    };
  }
  const units_per_box = parseNumericField(row.units_per_box);
  const boxes_per_pallet = parseNumericField(row.boxes_per_pallet);
  const weight_per_unit = parseNumericField(row.weight_per_unit);
  const unit_of_measure = getUnitOfMeasure(row.unit);

  const variants = resolveProductImportVariants(row.talles, row.colores);
  if ("error" in variants) {
    return { success: false, error: `Fila ${index + 3}: ${variants.error}` };
  }
  const { hasVariants: hasVariantInput, talles, colores } = variants;

  let tax_ids: string[] | undefined;

  const taxesRaw = row.taxes ? String(row.taxes).trim() : "";
  if (taxesRaw.length > 0 && taxes && taxes.length > 0) {
    const taxNames = [
      ...new Set(
        taxesRaw
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      ),
    ];

    const taxMap = new Map(taxes.map((t) => [t.name.toLowerCase(), t.id]));
    const resolved: string[] = [];

    for (const name of taxNames) {
      const id = taxMap.get(name.toLowerCase());
      if (id) {
        resolved.push(id);
      }
    }

    if (resolved.length > 0 || taxNames.length > 0) {
      tax_ids = resolved;
    }
  }

  await createProductForOrg({
    orgSlug,
    name: String(row.name),
    sku: String(row.sku),
    barcode:
      rawBarcode === undefined || rawBarcode === null
        ? undefined
        : String(rawBarcode),
    description: row.description ? String(row.description) : undefined,
    brand: row.brand ? String(row.brand) : undefined,
    profit_margin,
    category_id,
    supplier_id,
    unit_of_measure,
    units_per_box,
    boxes_per_pallet,
    weight_per_unit,
    catalog: importCatalog(
      row,
      options.presentations,
      units_per_box,
      supplier_id
    ),
    has_variants: hasVariantInput,
    talles: hasVariantInput ? talles : undefined,
    colores: hasVariantInput ? colores : undefined,
    tax_ids,
  });

  importingCombinations.add(combinationKey);
  importingBarcodes.add(resolvedBarcode);
  return { success: true };
}

async function fetchProductImportReferencePages<Row>(
  label: string,
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: Row[] | null; error: unknown }>
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let offset = 0; ; offset += 1000) {
    const result = await fetchPage(offset, offset + 999);
    if (result.error || !result.data) {
      throw new Error(
        `No se pudieron consultar ${label} para validar la importación`
      );
    }
    rows.push(...result.data);
    if (result.data.length < 1000) {
      return rows;
    }
  }
}

async function prepareProductImportData(
  orgId: string,
  includePresentations: boolean
) {
  const supabase = await createClient();

  const [categories, suppliers, products, taxes, presentations] =
    await Promise.all([
      fetchProductImportReferencePages("las categorías", (from, to) =>
        supabase
          .from("categories")
          .select("id, name")
          .eq("organization_id", orgId)
          .order("id")
          .range(from, to)
      ),
      fetchProductImportReferencePages("los proveedores", (from, to) =>
        supabase
          .from("suppliers")
          .select("id, name")
          .eq("organization_id", orgId)
          .order("id")
          .range(from, to)
      ),
      fetchProductImportReferencePages("los productos", (from, to) =>
        supabase
          .from("products")
          .select("sku, supplier_id, barcode")
          .eq("organization_id", orgId)
          .order("id")
          .range(from, to)
      ),
      fetchProductImportReferencePages("los impuestos", (from, to) =>
        supabase
          .from("taxes")
          .select("id, name")
          .eq("organization_id", orgId)
          .eq("is_active", true)
          .order("id")
          .range(from, to)
      ),
      includePresentations
        ? fetchProductImportReferencePages("las presentaciones", (from, to) =>
            supabase
              .from("product_presentations")
              .select("id, code")
              .eq("organization_id", orgId)
              .order("id")
              .range(from, to)
          )
        : [],
    ]);

  const existingCombinations = new Set(
    products.map((p) => `${p.supplier_id || "null"}:${p.sku.toLowerCase()}`)
  );

  const existingBarcodes = new Set(
    products
      .map((product) => normalizeBarcodeKey(product.barcode))
      .filter((barcode): barcode is string => Boolean(barcode))
  );

  return {
    presentations: new Map(presentations.map((p) => [p.code, p.id])),
    categories,
    suppliers,
    taxes,
    existingCombinations,
    existingBarcodes,
  };
}

type ProcessProductRowsOptions = {
  presentations: PresentationMap;
  normalizedData: Record<string, unknown>[];
  orgSlug: string;
  categories: Category[] | null;
  suppliers: Supplier[] | null;
  taxes: Tax[] | null;
  existingCombinations: Set<string>;
  existingBarcodes: Set<string>;
};

async function processProductRows(options: ProcessProductRowsOptions) {
  const {
    normalizedData,
    orgSlug,
    categories,
    suppliers,
    taxes,
    existingCombinations,
    existingBarcodes,
  } = options;
  const importingCombinations = new Set<string>();
  const importingBarcodes = new Set<string>();
  const errors: string[] = [];
  const skipped: string[] = [];
  let imported = 0;

  for (const [index, row] of normalizedData.entries()) {
    try {
      const result = await processProductRow({
        presentations: options.presentations,
        row,
        index,
        orgSlug,
        categories,
        suppliers,
        taxes,
        existingCombinations,
        existingBarcodes,
        importingCombinations,
        importingBarcodes,
      });

      if (!result.success) {
        if (result.error) {
          skipped.push(result.error);
        }
        continue;
      }

      imported += 1;
    } catch (error) {
      errors.push(
        `Fila ${index + 3}: ${error instanceof Error ? error.message : "Error desconocido"}`
      );
    }
  }

  return { imported, errors, skipped };
}

/**
 * Server action to import products from Excel file
 */
export async function importProducts(
  formData: FormData,
  orgSlug: string
): Promise<ImportResult> {
  await ensure("inventory.manage", orgSlug);
  try {
    const file = formData.get("file") as File;

    if (!file) {
      return { success: false, message: "No se recibió ningún archivo" };
    }

    const parseResult = await parseExcelFile(file);
    if (!(parseResult.success && parseResult.data)) {
      return {
        success: false,
        message: parseResult.error || "Error al procesar el archivo",
      };
    }

    const normalizedData = normalizeData(parseResult.data);
    const org = await getOrganizationBySlug(orgSlug);
    if (!org?.id) {
      return { success: false, message: "Organización no encontrada" };
    }

    const {
      presentations,
      categories,
      suppliers,
      taxes,
      existingCombinations,
      existingBarcodes,
    } = await prepareProductImportData(
      org.id,
      normalizedData.some(
        (row) => row.box_presentation || row.unit_presentation
      )
    );

    const { imported, errors, skipped } = await processProductRows({
      presentations,
      normalizedData,
      orgSlug,
      categories,
      suppliers,
      taxes,
      existingCombinations,
      existingBarcodes,
    });

    if (imported > 0) {
      revalidatePath(`/org/${orgSlug}/stock`);
    }
    const rejected = errors.length + skipped.length;
    return {
      success: imported > 0,
      message: `Se importaron ${imported} de ${normalizedData.length} productos. Filas no importadas: ${rejected}.`,
      imported,
      errors: [...errors, ...skipped],
    };
  } catch (_error) {
    return {
      success: false,
      message: "Error inesperado al importar productos",
    };
  }
}

type ProcessStockRowOptions = {
  row: Record<string, unknown>;
  index: number;
  orgId: string;
  suppliers: Supplier[] | null;
  supabase: Awaited<ReturnType<typeof createClient>>;
  orgSlug: string;
  warehouses: Array<{ id: string; name: string }>;
};

const parseNumberValue = (value: unknown): number | null => {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  const normalized = String(value).trim();
  if (!normalized) {
    return null;
  }
  const parsed = Number(normalized.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
};

type StockProduct = {
  id: string;
  has_variants: boolean;
  unit_of_measure: Database["public"]["Enums"]["unit_of_measure_type"] | null;
  tracks_stock_units: boolean | null;
};

type StockQuantityDetails = {
  quantity: number | null;
  unitQuantity: number | null;
  unitQuantityValue: number | null;
  tracksUnits: boolean;
  error?: string;
};

function getStockRowRequiredError(
  row: Record<string, unknown>,
  index: number
): string | null {
  if (!row.sku) {
    return getRequiredColumnErrorMessage("SKU", index);
  }
  if (!row.supplier) {
    return getRequiredColumnErrorMessage("Proveedor", index);
  }
  return null;
}

function findSupplierByName(
  suppliers: Supplier[] | null,
  supplierValue: unknown
): Supplier | null {
  if (!suppliers) {
    return null;
  }
  const normalizedSupplier = String(supplierValue).trim().toLowerCase();
  const matches = suppliers.filter(
    (supplier) => supplier.name.trim().toLowerCase() === normalizedSupplier
  );
  return matches.length === 1 ? matches[0] : null;
}

async function getProductForStockRow(options: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  orgId: string;
  supplierId: string;
  sku: string;
  index: number;
}): Promise<{ product?: StockProduct; error?: string }> {
  const { supabase, orgId, supplierId, sku, index } = options;
  const { data: products, error } = await supabase
    .from("products")
    .select("id, has_variants, unit_of_measure, tracks_stock_units")
    .eq("organization_id", orgId)
    .eq("supplier_id", supplierId)
    .ilike("sku", sku);

  if (error) {
    return {
      error: `Fila ${index + 3}: No se pudo validar el producto SKU "${sku}" (${error.message})`,
    };
  }

  if (!products || products.length !== 1) {
    return {
      error: `Fila ${index + 3}: Producto SKU "${sku}" no encontrado o ambiguo`,
    };
  }

  return { product: products[0] };
}

function getStockQuantityDetails(
  row: Record<string, unknown>,
  product: StockProduct,
  index: number
): StockQuantityDetails {
  const unitOfMeasure = product.unit_of_measure ?? "UN";
  const isUnitProduct = ["UN", "CAJA"].includes(unitOfMeasure);
  const isWeightBased =
    unitOfMeasure === "KG" || unitOfMeasure === "LT" || unitOfMeasure === "MT";
  const tracksUnits =
    (unitOfMeasure === "KG" || unitOfMeasure === "LT") &&
    Boolean(product.tracks_stock_units);

  const quantityValue = parseNumberValue(row.quantity);
  const unitQuantityValue = parseNumberValue(
    row.unit_quantity ?? row.loose_units
  );

  const quantity =
    isUnitProduct && unitQuantityValue != null
      ? unitQuantityValue
      : quantityValue;

  const boxQuantityError = getBoxStockQuantityError(
    unitOfMeasure,
    quantity,
    index
  );
  if (boxQuantityError) {
    return {
      quantity,
      unitQuantity: null,
      unitQuantityValue,
      tracksUnits,
      error: boxQuantityError,
    };
  }

  if (isUnitProduct) {
    if (quantity == null) {
      return {
        quantity,
        unitQuantity: null,
        unitQuantityValue,
        tracksUnits,
        error: `Fila ${index + 3}: Falta cantidad en unidades`,
      };
    }
  } else if (isWeightBased && quantity == null) {
    return {
      quantity,
      unitQuantity: null,
      unitQuantityValue,
      tracksUnits,
      error: `Fila ${index + 3}: Falta cantidad en kg/lt`,
    };
  }

  return {
    quantity,
    unitQuantity: tracksUnits ? (unitQuantityValue ?? 0) : null,
    unitQuantityValue,
    tracksUnits,
  };
}

function getBoxStockQuantityError(
  unitOfMeasure: Database["public"]["Enums"]["unit_of_measure_type"],
  quantity: number | null,
  index: number
): string | null {
  if (
    unitOfMeasure !== "CAJA" ||
    quantity === null ||
    Number.isSafeInteger(quantity)
  ) {
    return null;
  }
  return `Fila ${index + 3}: El stock de un producto por caja debe expresarse en unidades enteras`;
}

function normalizeSaleDate(value: unknown): string {
  if (value instanceof Date) {
    const iso = toIsoDateString(value);
    if (iso) {
      return iso;
    }
    throw new Error("Fecha de Venta inválida.");
  }
  if (typeof value === "number") {
    const serialDate = parseExcelSerialDate(value);
    if (serialDate) {
      return serialDate;
    }
    throw new Error("Fecha de Venta inválida.");
  }
  const rawValue = String(value).trim();
  if (!rawValue) {
    throw new Error("Fecha de Venta inválida.");
  }
  if (NUMERIC_STRING_REGEX.test(rawValue)) {
    const serialDate = parseExcelSerialDate(Number(rawValue));
    if (serialDate) {
      return serialDate;
    }
    throw new Error("Fecha de Venta inválida.");
  }
  const ddmmyyyy = rawValue.match(DDMMYYYY_REGEX);
  if (ddmmyyyy) {
    const [, day, month, year] = ddmmyyyy;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  const yyyymmdd = rawValue.match(YYYYMMDD_REGEX);
  if (yyyymmdd) {
    const [, year, month, day] = yyyymmdd;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  throw new Error("Fecha de Venta inválida. Usá el formato DD/MM/AAAA.");
}

function normalizeExpirationDate(value: unknown): string {
  if (value instanceof Date) {
    const iso = toIsoDateString(value);
    if (iso) {
      return iso;
    }
    throw new Error("La fecha de vencimiento no es válida.");
  }

  if (typeof value === "number") {
    const serialDate = parseExcelSerialDate(value);
    if (serialDate) {
      return serialDate;
    }
    throw new Error("La fecha de vencimiento no es válida.");
  }

  const rawValue = String(value).trim();
  if (!rawValue) {
    throw new Error("La fecha de vencimiento no es válida.");
  }

  if (NUMERIC_STRING_REGEX.test(rawValue)) {
    const serialDate = parseExcelSerialDate(Number(rawValue));
    if (serialDate) {
      return serialDate;
    }
    throw new Error("La fecha de vencimiento no es válida.");
  }

  const ddmmyyyy = rawValue.match(DDMMYYYY_REGEX);
  if (ddmmyyyy) {
    const [, day, month, year] = ddmmyyyy;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }

  const yyyymmdd = rawValue.match(YYYYMMDD_REGEX);
  if (yyyymmdd) {
    const [, year, month, day] = yyyymmdd;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }

  throw new Error(
    "La fecha de vencimiento no es válida. Usá el formato DD/MM/AAAA."
  );
}

async function upsertProductLot(options: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  orgId: string;
  warehouseId: string;
  productId: string;
  productVariantId: string | null;
  lotId?: string;
  lotNumber: string;
  quantity: number;
  expirationDate: string | null;
  unitQuantity: number | null;
  orgSlug: string;
}): Promise<{ imported: boolean }> {
  let query = options.supabase
    .from("product_lots")
    .select("id")
    .eq("organization_id", options.orgId)
    .eq("warehouse_id", options.warehouseId)
    .eq("product_id", options.productId)
    .eq("lot_number", options.lotNumber);
  query = options.productVariantId
    ? query.eq("product_variant_id", options.productVariantId)
    : query.is("product_variant_id", null);
  query = options.expirationDate
    ? query.eq("expiration_date", options.expirationDate)
    : query.is("expiration_date", null);
  if (options.lotId) {
    query = query.eq("id", options.lotId);
  }
  const { data: candidates, error } = await query.limit(2);
  if (error) {
    throw new Error(`No se pudo consultar el lote: ${error.message}`);
  }
  if (candidates.length > 1) {
    throw new Error(
      "Lote ambiguo: indicá el ID de lote de la existencia a modificar"
    );
  }
  await setWarehouseStockBalance({
    ...options,
    reason: "Importación de stock",
    source: "IMPORT",
  });
  return { imported: candidates.length === 0 };
}

async function getImportProductVariantId(options: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  orgId: string;
  product: StockProduct;
  row: Record<string, unknown>;
}): Promise<string | null> {
  const { supabase, orgId, product, row } = options;
  if (!product.has_variants) {
    if (String(row.talle ?? "").trim() || String(row.color ?? "").trim()) {
      throw new Error(
        "El producto no tiene variantes; quitá talle y color de esta fila"
      );
    }
    return null;
  }
  const { data: variants, error } = await supabase
    .from("product_variants")
    .select("id, talle, color")
    .eq("organization_id", orgId)
    .eq("product_id", product.id)
    .eq("is_active", true);
  if (error) {
    throw new Error(`No se pudieron consultar las variantes: ${error.message}`);
  }
  return resolveImportVariant(variants, row);
}

async function processStockRow(
  options: ProcessStockRowOptions
): Promise<{ success: boolean; imported: boolean; error?: string }> {
  const { row, index, orgId, suppliers, supabase, orgSlug, warehouses } =
    options;
  const requiredError = getStockRowRequiredError(row, index);
  if (requiredError) {
    return { success: false, imported: false, error: requiredError };
  }

  const supplier = findSupplierByName(suppliers, row.supplier);
  if (!supplier) {
    return {
      success: false,
      imported: false,
      error: `Fila ${index + 3}: Proveedor "${row.supplier}" no encontrado o ambiguo`,
    };
  }

  const skuValue = String(row.sku).trim();
  const { product, error: productError } = await getProductForStockRow({
    supabase,
    orgId,
    supplierId: supplier.id,
    sku: skuValue,
    index,
  });

  if (!product) {
    return {
      success: false,
      imported: false,
      error: productError ?? `Fila ${index + 3}: Producto no encontrado`,
    };
  }

  const quantityDetails = getStockQuantityDetails(row, product, index);
  if (quantityDetails.error) {
    return {
      success: false,
      imported: false,
      error: quantityDetails.error,
    };
  }

  if (quantityDetails.quantity == null) {
    return {
      success: false,
      imported: false,
      error: `Fila ${index + 3}: Cantidad inválida`,
    };
  }
  const warehouseId = resolveImportWarehouse(warehouses, row);
  const productVariantId = await getImportProductVariantId({
    supabase,
    orgId,
    product,
    row,
  });
  const lotNumber =
    String(row.lot_number ?? "").trim() ||
    (product.has_variants ? "DEFAULT" : "");
  if (!lotNumber) {
    throw new Error("Indicá el número de lote");
  }

  const upsertResult = await upsertProductLot({
    supabase,
    orgId,
    productId: product.id,
    warehouseId,
    productVariantId,
    lotId: String(row.lot_id ?? "").trim() || undefined,
    lotNumber,
    quantity: quantityDetails.quantity,
    expirationDate: row.expiration_date
      ? normalizeExpirationDate(row.expiration_date)
      : null,
    unitQuantity:
      quantityDetails.tracksUnits && quantityDetails.unitQuantityValue != null
        ? quantityDetails.unitQuantity
        : null,
    orgSlug,
  });

  return { success: true, imported: upsertResult.imported };
}

/**
 * Server action to import stock
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Stock import validates multiple per-row scenarios and aggregates final status.
export async function importStock(
  formData: FormData,
  orgSlug: string
): Promise<ImportResult> {
  try {
    await ensure("inventory.manage", orgSlug);
    const file = formData.get("file") as File;
    if (!file) {
      return { success: false, message: "No se recibió archivo" };
    }

    const parseResult = await parseExcelFile(file);
    if (!(parseResult.success && parseResult.data)) {
      return { success: false, message: "Error al procesar Excel" };
    }

    const normalizedData = normalizeData(parseResult.data);
    const org = await getOrganizationBySlug(orgSlug);
    if (!org?.id) {
      return { success: false, message: "Organización no encontrada" };
    }

    const supabase = await createClient();
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      return { success: false, message: "Usuario no autenticado" };
    }
    const { data: suppliers } = await supabase
      .from("suppliers")
      .select("id, name")
      .eq("organization_id", org.id);

    const errors: string[] = [];
    const warnings: string[] = [];
    const warehouses = await getAvailableWarehouses(orgSlug);
    let imported = 0;
    let updated = 0;

    for (const [index, row] of normalizedData.entries()) {
      try {
        const result = await processStockRow({
          row,
          index,
          orgId: org.id,
          suppliers,
          supabase,
          orgSlug,
          warehouses,
        });

        if (!result.success) {
          if (result.error) {
            errors.push(result.error);
          }
          continue;
        }

        if (result.imported) {
          imported += 1;
        } else {
          updated += 1;
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Error inesperado";
        errors.push(`Fila ${index + 3}: ${message}`);
      }
    }

    const totalProcessed = imported + updated;

    revalidatePath(`/org/${orgSlug}/stock`);
    if (totalProcessed === 0 && errors.length > 0) {
      return {
        success: false,
        message: "No se importó ningún registro de stock. Revisá los errores.",
        imported: 0,
        errors: [...errors, ...warnings],
      };
    }

    return {
      success: true,
      message: `Stock actualizado: ${imported} nuevos, ${updated} actualizados`,
      imported: totalProcessed,
      errors: [...errors, ...warnings],
    };
  } catch (_err) {
    return { success: false, message: "Error crítico en importación de stock" };
  }
}

function getClientIdentity(
  cuit: string | null,
  bizName: string,
  fanName: string | null
): string {
  const cleanCuit = (cuit || "no-cuit").trim().toLowerCase();
  const cleanBiz = bizName.trim().toLowerCase();
  const cleanFan = (fanName || "").trim().toLowerCase();
  return `${cleanCuit}:${cleanBiz}:${cleanFan}`;
}

type CustomerLookup = { id: string; name: string };

type ProcessCustomerRowOptions = {
  row: Record<string, unknown>;
  index: number;
  orgId: string;
  existingKeys: Set<string>;
  importedInThisBatch: Set<string>;
  supabase: Awaited<ReturnType<typeof createClient>>;
  carriers: CustomerLookup[];
  sellers: CustomerLookup[];
};

type CustomerIdentityDetails = {
  identity: string;
  businessName: string;
  fantasyName: string | null;
};

function getCustomerIdentityDetails(
  row: Record<string, unknown>
): CustomerIdentityDetails | null {
  if (!row.business_name) {
    return null;
  }
  const businessName = String(row.business_name);
  const fantasyName = row.fantasy_name ? String(row.fantasy_name) : null;
  return {
    identity: getClientIdentity(
      row.cuit ? String(row.cuit) : null,
      businessName,
      fantasyName
    ),
    businessName,
    fantasyName,
  };
}

function findCarrierId(
  carrierName: string | undefined | null,
  carriers: CustomerLookup[]
): string | null {
  if (!carrierName) {
    return null;
  }
  const normalized = String(carrierName).trim().toLowerCase();
  return carriers.find((c) => c.name.toLowerCase() === normalized)?.id ?? null;
}

function findSellerId(
  sellerName: string | undefined | null,
  sellers: CustomerLookup[]
): string | null {
  if (!sellerName) {
    return null;
  }
  const normalized = String(sellerName).trim().toLowerCase();
  return sellers.find((s) => s.name.toLowerCase() === normalized)?.id ?? null;
}

function getDuplicateCustomerError(options: {
  index: number;
  row: Record<string, unknown>;
  identity: string;
  existingKeys: Set<string>;
  importedInThisBatch: Set<string>;
}): string | null {
  const { index, row, identity, existingKeys, importedInThisBatch } = options;
  if (existingKeys.has(identity)) {
    const fantasySuffix = row.fantasy_name ? ` - ${row.fantasy_name}` : "";
    return `Fila ${index + 3}: El cliente "${row.business_name}${fantasySuffix}" ya existe con el mismo CUIT.`;
  }
  if (importedInThisBatch.has(identity)) {
    return `Fila ${index + 3}: Registro idéntico duplicado dentro del archivo.`;
  }
  return null;
}

async function processCustomerRow(
  options: ProcessCustomerRowOptions
): Promise<{ success: boolean; error?: string }> {
  const {
    row,
    index,
    orgId,
    existingKeys,
    importedInThisBatch,
    supabase,
    carriers,
    sellers,
  } = options;
  const identityDetails = getCustomerIdentityDetails(row);
  if (!identityDetails) {
    return {
      success: false,
      error: getRequiredColumnErrorMessage("Razón social", index),
    };
  }

  const duplicateError = getDuplicateCustomerError({
    index,
    row,
    identity: identityDetails.identity,
    existingKeys,
    importedInThisBatch,
  });
  if (duplicateError) {
    return {
      success: false,
      error: duplicateError,
    };
  }

  const preferredCarrierId = findCarrierId(
    row.preferred_carrier as string | null,
    carriers
  );
  const assignedSellerId = findSellerId(row.seller as string | null, sellers);
  const dueDays = parseCustomerPaymentDays(row.due_days);
  if (dueDays === undefined) {
    return {
      success: false,
      error: `Fila ${index + 3}: El plazo de pago debe ser un número entero mayor o igual a 0.`,
    };
  }

  const { error: insertError } = await supabase.from("customers").insert({
    organization_id: orgId,
    client_number: row.client_number ? String(row.client_number).trim() : null,
    business_name: String(row.business_name).trim(),
    fantasy_name: row.fantasy_name ? String(row.fantasy_name).trim() : null,
    cuit: row.cuit ? String(row.cuit).trim() : null,
    email: row.email ? String(row.email).trim() : null,
    phone: row.phone ? String(row.phone).trim() : null,
    address: row.address ? String(row.address).trim() : null,
    city: row.city ? String(row.city).trim() : null,
    province: row.province ? String(row.province).trim() : null,
    tax_condition: row.tax_condition ? String(row.tax_condition).trim() : null,
    delivery_address: row.delivery_address
      ? String(row.delivery_address).trim()
      : null,
    delivery_city: row.delivery_city ? String(row.delivery_city).trim() : null,
    due_days: dueDays,
    preferred_carrier_id: preferredCarrierId,
    assigned_seller_id: assignedSellerId,
  });

  if (insertError) {
    throw insertError;
  }

  importedInThisBatch.add(identityDetails.identity);
  return { success: true };
}

/**
 * Server action to import customers from Excel file
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: validates legacy spreadsheet headers and individual customer rows before importing
export async function importCustomers(
  formData: FormData,
  orgSlug: string
): Promise<ImportResult> {
  await ensure("customers.manage", orgSlug);
  try {
    const file = formData.get("file") as File;
    if (!file) {
      return { success: false, message: "No se recibió ningún archivo" };
    }

    const parseResult = await parseExcelFile(file);
    if (!(parseResult.success && parseResult.data)) {
      return { success: false, message: "Error al procesar el archivo" };
    }

    const normalizedData = normalizeData(parseResult.data);
    if (
      normalizedData.length > 0 &&
      !Object.hasOwn(normalizedData[0], "business_name")
    ) {
      return {
        success: false,
        message:
          "El archivo no tiene la columna 'Razón social' en la primera fila. Convertí el maestro de clientes a la plantilla de importación antes de cargarlo.",
      };
    }
    const org = await getOrganizationBySlug(orgSlug);
    if (!org?.id) {
      return { success: false, message: "Organización no encontrada" };
    }

    const supabase = await createClient();

    const [{ data: existingCustomers }, { data: carriersData }, membersData] =
      await Promise.all([
        supabase
          .from("customers")
          .select("cuit, business_name, fantasy_name")
          .eq("organization_id", org.id),
        supabase
          .from("carriers")
          .select("id, name")
          .eq("organization_id", org.id)
          .eq("is_active", true),
        supabase
          .rpc("get_organization_members_with_users", {
            org_slug_param: orgSlug,
          })
          .then((r) => r.data ?? []),
      ]);

    const carriers: CustomerLookup[] = (carriersData ?? []).map((c) => ({
      id: c.id,
      name: c.name,
    }));
    const sellers: CustomerLookup[] = membersData.map((m) => ({
      id: m.user_id,
      name: m.full_name,
    }));

    const existingKeys = new Set(
      existingCustomers?.map((c) =>
        getClientIdentity(c.cuit, c.business_name, c.fantasy_name)
      ) || []
    );

    const importedInThisBatch = new Set<string>();
    const errors: string[] = [];
    const skipped: string[] = [];
    let imported = 0;

    for (const [index, row] of normalizedData.entries()) {
      try {
        const result = await processCustomerRow({
          row,
          index,
          orgId: org.id,
          existingKeys,
          importedInThisBatch,
          supabase,
          carriers,
          sellers,
        });

        if (!result.success) {
          if (result.error) {
            skipped.push(result.error);
          }
          continue;
        }

        imported += 1;
      } catch (_error) {
        errors.push(`Fila ${index + 3}: Error técnico al insertar`);
      }
    }

    revalidatePath(`/org/${orgSlug}/customers`);
    return {
      success: true,
      message: `Proceso finalizado: ${imported} importados, ${skipped.length} omitidos por duplicidad o datos inválidos.`,
      imported,
      errors: [...errors, ...skipped],
    };
  } catch (_error) {
    return { success: false, message: "Error inesperado en el servidor" };
  }
}

type ProcessSupplierRowOptions = {
  row: Record<string, unknown>;
  index: number;
  orgId: string;
  existingCombinations: Set<string>;
  supabase: Awaited<ReturnType<typeof createClient>>;
};

async function processSupplierRow(
  options: ProcessSupplierRowOptions
): Promise<{ success: boolean; error?: string }> {
  const { row, index, orgId, existingCombinations, supabase } = options;
  if (!row.name) {
    return {
      success: false,
      error: getRequiredColumnErrorMessage("Nombre", index),
    };
  }

  const nameLower = String(row.name).trim().toLowerCase();
  const cuitLower = row.cuit
    ? String(row.cuit).trim().toLowerCase()
    : "no-cuit";
  const combination = `${nameLower}:${cuitLower}`;

  if (existingCombinations.has(combination)) {
    return {
      success: false,
      error: `Fila ${index + 3}: El proveedor "${row.name}" ya existe.`,
    };
  }

  const { error: insertError } = await supabase.from("suppliers").insert({
    organization_id: orgId,
    name: String(row.name).trim(),
    cuit: row.cuit ? String(row.cuit).trim() : null,
    email: row.email ? String(row.email).trim() : null,
    phone: row.phone ? String(row.phone).trim() : null,
    address: row.address ? String(row.address).trim() : null,
    contact_name: row.contact_name ? String(row.contact_name).trim() : null,
    payment_terms: row.payment_terms ? String(row.payment_terms).trim() : null,
    notes: row.notes ? String(row.notes).trim() : null,
  });

  if (insertError) {
    throw insertError;
  }

  existingCombinations.add(combination);
  return { success: true };
}

/**
 * Server action to import suppliers from Excel file
 */
export async function importSuppliers(
  formData: FormData,
  orgSlug: string
): Promise<ImportResult> {
  try {
    const file = formData.get("file") as File;
    if (!file) {
      return { success: false, message: "No se recibió archivo" };
    }

    const parseResult = await parseExcelFile(file);
    if (!(parseResult.success && parseResult.data)) {
      return { success: false, message: "Error en Excel" };
    }

    const normalizedData = normalizeData(parseResult.data);
    const org = await getOrganizationBySlug(orgSlug);
    if (!org?.id) {
      return { success: false, message: "Organización no encontrada" };
    }

    const supabase = await createClient();
    const { data: existingSuppliers } = await supabase
      .from("suppliers")
      .select("name, cuit")
      .eq("organization_id", org.id);

    const existingCombinations = new Set(
      existingSuppliers?.map(
        (s) =>
          `${s.name.trim().toLowerCase()}:${(s.cuit || "no-cuit").trim().toLowerCase()}`
      ) || []
    );

    const errors: string[] = [];
    const skipped: string[] = [];
    let imported = 0;

    for (const [index, row] of normalizedData.entries()) {
      try {
        const result = await processSupplierRow({
          row,
          index,
          orgId: org.id,
          existingCombinations,
          supabase,
        });

        if (!result.success) {
          if (result.error) {
            skipped.push(result.error);
          }
          continue;
        }

        imported += 1;
      } catch (_error) {
        errors.push(`Fila ${index + 3}: Error inesperado`);
      }
    }

    revalidatePath(`/org/${orgSlug}/suppliers`);
    return {
      success: true,
      message: `Se importaron ${imported} proveedores`,
      imported,
      errors: [...errors, ...skipped],
    };
  } catch (_error) {
    return {
      success: false,
      message: "Error crítico en importación de proveedores",
    };
  }
}

type ProcessCarrierRowOptions = {
  row: Record<string, unknown>;
  index: number;
  orgId: string;
  existingNames: Set<string>;
  supabase: Awaited<ReturnType<typeof createClient>>;
};

async function processCarrierRow(
  options: ProcessCarrierRowOptions
): Promise<{ success: boolean; error?: string }> {
  const { row, index, orgId, existingNames, supabase } = options;

  if (!row.name) {
    return {
      success: false,
      error: getRequiredColumnErrorMessage("Nombre", index),
    };
  }

  const name = String(row.name).trim();
  if (existingNames.has(name.toLowerCase())) {
    return {
      success: false,
      error: `Fila ${index + 3}: El transportista "${name}" ya existe.`,
    };
  }

  const { error: insertError } = await supabase.from("carriers").insert({
    organization_id: orgId,
    name,
    phone: row.phone ? String(row.phone).trim() : null,
    email: row.email ? String(row.email).trim() : null,
  });

  if (insertError) {
    throw insertError;
  }

  existingNames.add(name.toLowerCase());
  return { success: true };
}

export async function importCarriers(
  formData: FormData,
  orgSlug: string
): Promise<ImportResult> {
  try {
    const file = formData.get("file") as File;
    if (!file) {
      return { success: false, message: "No se recibió archivo" };
    }

    const parseResult = await parseExcelFile(file);
    if (!(parseResult.success && parseResult.data)) {
      return { success: false, message: "Error en Excel" };
    }

    const normalizedData = normalizeData(parseResult.data);
    const org = await getOrganizationBySlug(orgSlug);
    if (!org?.id) {
      return { success: false, message: "Organización no encontrada" };
    }

    const supabase = await createClient();
    const { data: existingCarriers } = await supabase
      .from("carriers")
      .select("name")
      .eq("organization_id", org.id);

    const existingNames = new Set(
      existingCarriers?.map((c) => c.name.trim().toLowerCase()) ?? []
    );

    const errors: string[] = [];
    const skipped: string[] = [];
    let imported = 0;

    for (const [index, row] of normalizedData.entries()) {
      try {
        const result = await processCarrierRow({
          row,
          index,
          orgId: org.id,
          existingNames,
          supabase,
        });

        if (!result.success) {
          if (result.error) {
            skipped.push(result.error);
          }
          continue;
        }

        imported += 1;
      } catch (_error) {
        errors.push(`Fila ${index + 3}: Error inesperado`);
      }
    }

    revalidatePath(`/org/${orgSlug}/configuracion`);
    return {
      success: true,
      message: `Se importaron ${imported} transportistas`,
      imported,
      errors: [...errors, ...skipped],
    };
  } catch (_error) {
    return {
      success: false,
      message: "Error crítico en importación de transportistas",
    };
  }
}

/**
 * Customer-Supplier price lists assignment module
 */
type ValidAssignment = {
  customer_id: string;
  supplier_id: string;
  price_list_id: string | null;
  sales_price_list_id: string | null;
};

type ReferenceCustomer = {
  id: string;
  fantasy_name: string | null;
  business_name: string | null;
};
type ReferenceSupplier = { id: string; name: string };
type ReferencePurchaseList = {
  id: string;
  name: string;
  supplier_id: string | null;
};
type ReferenceSalesList = { id: string; name: string };

type ReferenceData = {
  customers: ReferenceCustomer[];
  suppliers: ReferenceSupplier[];
  purchasePriceLists: ReferencePurchaseList[];
  salesPriceLists: ReferenceSalesList[];
};

type ProcessAssignmentRowOptions = {
  row: Record<string, unknown>;
  index: number;
  refs: ReferenceData;
  errors: string[];
};

async function fetchAssignmentReferenceData(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orgId: string
): Promise<ReferenceData> {
  const [
    { data: customers },
    { data: suppliers },
    { data: purchasePriceLists },
    { data: salesPriceLists },
  ] = await Promise.all([
    supabase
      .from("customers")
      .select("id, fantasy_name, business_name")
      .eq("organization_id", orgId),
    supabase.from("suppliers").select("id, name").eq("organization_id", orgId),
    supabase.from("price_lists").select("id, name, supplier_id"),
    supabase
      .from("sales_price_lists")
      .select("id, name")
      .eq("organization_id", orgId),
  ]);

  return {
    customers: (customers || []) as ReferenceCustomer[],
    suppliers: (suppliers || []) as ReferenceSupplier[],
    purchasePriceLists: (purchasePriceLists || []) as ReferencePurchaseList[],
    salesPriceLists: (salesPriceLists || []) as ReferenceSalesList[],
  };
}

function validateAssignmentRow(
  options: ProcessAssignmentRowOptions
): ValidAssignment | null {
  const { row, index, refs, errors } = options;

  const customerName = (row.customer as string)?.trim();
  if (!customerName) {
    errors.push(getRequiredColumnErrorMessage("Cliente", index));
    return null;
  }
  const customer = refs.customers.find(
    (c) =>
      c.fantasy_name?.trim().toLowerCase() === customerName.toLowerCase() ||
      c.business_name?.trim().toLowerCase() === customerName.toLowerCase()
  );
  if (!customer) {
    errors.push(`Fila ${index + 3}: Cliente '${customerName}' no encontrado.`);
    return null;
  }

  const supplierName = (row.supplier as string)?.trim();
  if (!supplierName) {
    errors.push(getRequiredColumnErrorMessage("Proveedor", index));
    return null;
  }
  const supplier = refs.suppliers.find(
    (s) => s.name.trim().toLowerCase() === supplierName.toLowerCase()
  );
  if (!supplier) {
    errors.push(
      `Fila ${index + 3}: Proveedor '${supplierName}' no encontrado.`
    );
    return null;
  }

  let priceListId: string | null = null;
  const purchaseListName = (row.purchase_price_list_name as string)?.trim();
  if (purchaseListName) {
    const priceList = refs.purchasePriceLists.find(
      (pl) =>
        pl.name.trim().toLowerCase() === purchaseListName.toLowerCase() &&
        pl.supplier_id === supplier.id
    );
    if (!priceList) {
      errors.push(
        `Fila ${index + 3}: Lista de precio compra '${purchaseListName}' no encontrada o no pertenece al proveedor.`
      );
      return null;
    }
    priceListId = priceList.id;
  }

  let salesPriceListId: string | null = null;
  const salesListName = (row.sales_price_list_name as string)?.trim();
  if (salesListName) {
    const salesPriceList = refs.salesPriceLists.find(
      (spl) => spl.name.trim().toLowerCase() === salesListName.toLowerCase()
    );
    if (!salesPriceList) {
      errors.push(
        `Fila ${index + 3}: Lista de precio venta '${salesListName}' no encontrada.`
      );
      return null;
    }
    salesPriceListId = salesPriceList.id;
  }

  return {
    customer_id: customer.id,
    supplier_id: supplier.id,
    price_list_id: priceListId,
    sales_price_list_id: salesPriceListId,
  };
}

export async function importCustomerSupplierAssignments(
  formData: FormData,
  orgSlug: string
): Promise<ImportResult> {
  try {
    const file = formData.get("file") as File;
    if (!file) {
      return { success: false, message: "No se recibió ningún archivo" };
    }

    const parseResult = await parseExcelFile(file);
    if (!(parseResult.success && parseResult.data)) {
      return {
        success: false,
        message: parseResult.error || "Error al procesar el archivo",
      };
    }

    const org = await getOrganizationBySlug(orgSlug);
    if (!org?.id) {
      return { success: false, message: "Organización no encontrada" };
    }

    const supabase = await createClient();
    const refs = await fetchAssignmentReferenceData(supabase, org.id);

    const normalizedData = normalizeData(parseResult.data);
    const errors: string[] = [];
    const validAssignments: ValidAssignment[] = [];

    for (const [index, row] of normalizedData.entries()) {
      try {
        const assignment = validateAssignmentRow({ row, index, refs, errors });
        if (assignment) {
          validAssignments.push(assignment);
        }
      } catch (_error) {
        errors.push(
          `Fila ${index + 3}: Error inesperado al procesar la asignación`
        );
      }
    }

    if (validAssignments.length > 0) {
      const { error } = await supabase
        .from("customer_supplier_assignments")
        .upsert(
          validAssignments.map((a) => ({
            ...a,
            organization_id: org.id,
            updated_at: new Date().toISOString(),
          })),
          { onConflict: "customer_id,supplier_id" }
        );

      if (error) {
        return {
          success: false,
          message: `Error al guardar asignaciones: ${error.message}`,
          errors,
        };
      }
    }

    revalidatePath(`/org/${orgSlug}/customers`);

    return {
      success: true,
      message: `Importación completada. ${validAssignments.length} asignaciones procesadas.`,
      imported: validAssignments.length,
      errors: errors.length > 0 ? errors : undefined,
    };
  } catch (_error) {
    return {
      success: false,
      message: "Error crítico en importación de asignaciones",
    };
  }
}

type DebtEntry = {
  customerId: string;
  supplierId: string;
  totalAmount: number;
  saleDate: string;
  creditDays: number;
  observations?: string;
  sellerId?: string;
  invoiceType?: string;
  balanceType: "DEBT" | "CREDIT";
};

function lookupSeller(
  sellerName: string,
  sellerList: Array<{ userId: string; name: string }>,
  index: number
): { sellerId: string } | { error: string } {
  const seller = sellerList.find(
    (s) => s.name.toLowerCase() === sellerName.toLowerCase()
  );
  if (!seller) {
    return {
      error: `Fila ${index + 3}: Vendedor '${sellerName}' no encontrado.`,
    };
  }
  return { sellerId: seller.userId };
}

function parseInvoiceTypeColumn(
  raw: string,
  index: number
): { invoiceType?: string } | { error: string } {
  const normalized = raw.toUpperCase();
  if (normalized === "A" || normalized === "FACTURA_A") {
    return { invoiceType: "FACTURA_A" };
  }
  if (!normalized || normalized === "B" || normalized === "NOTA_DE_VENTA") {
    return {};
  }
  return {
    error: `Fila ${index + 3}: Tipo de Comprobante inválido. Usá 'A' o 'B'.`,
  };
}

type ValidationContext = {
  customerList: Array<{
    id: string;
    fantasy_name: string | null;
    business_name: string | null;
  }>;
  supplierList: Array<{ id: string; name: string }>;
  sellerList: Array<{ userId: string; name: string }>;
};

function findCustomerInList(
  row: Record<string, unknown>,
  index: number,
  customerList: ValidationContext["customerList"]
): { customer: (typeof customerList)[number] } | { error: string } {
  const name = String(row.customer ?? "").trim();
  if (!name) {
    return { error: getRequiredColumnErrorMessage("Cliente", index) };
  }
  const customer = customerList.find(
    (c) =>
      c.fantasy_name?.toLowerCase() === name.toLowerCase() ||
      c.business_name?.toLowerCase() === name.toLowerCase()
  );
  if (!customer) {
    return { error: `Fila ${index + 3}: Cliente '${name}' no encontrado.` };
  }
  return { customer };
}

function findSupplierInList(
  row: Record<string, unknown>,
  index: number,
  supplierList: ValidationContext["supplierList"]
): { supplier: (typeof supplierList)[number] } | { error: string } {
  const name = String(row.supplier ?? "").trim();
  if (!name) {
    return { error: getRequiredColumnErrorMessage("Proveedor", index) };
  }
  const supplier = supplierList.find(
    (s) => s.name.toLowerCase() === name.toLowerCase()
  );
  if (!supplier) {
    return { error: `Fila ${index + 3}: Proveedor '${name}' no encontrado.` };
  }
  return { supplier };
}

function parseRowDate(
  row: Record<string, unknown>,
  index: number
): { date: string } | { error: string } {
  try {
    return { date: normalizeSaleDate(row.sale_date ?? row.fecha) };
  } catch {
    return {
      error: `Fila ${index + 3}: Fecha inválida. Usá el formato DD/MM/AAAA.`,
    };
  }
}

function parseRowCreditDays(
  row: Record<string, unknown>,
  _index: number,
  balanceType: string
): number {
  if (balanceType !== "DEUDA") {
    return 0;
  }
  const rawDays = parseNumericField(row.credit_days);
  if (rawDays === undefined || rawDays < 0) {
    return 0;
  }
  return Math.round(rawDays);
}

function validateInitialBalanceRow(
  row: Record<string, unknown>,
  index: number,
  context: ValidationContext
): { debt?: DebtEntry; error?: string } {
  const { customerList, supplierList, sellerList } = context;
  const rowIndex = index + 3;

  const balanceType = String(row.balance_type ?? "")
    .trim()
    .toUpperCase();
  if (balanceType !== "DEUDA" && balanceType !== "FAVOR") {
    return {
      error: `Fila ${rowIndex}: Tipo de Saldo inválido. Usá 'DEUDA' o 'FAVOR'.`,
    };
  }

  const customerResult = findCustomerInList(row, index, customerList);
  if ("error" in customerResult) {
    return customerResult;
  }

  const supplierResult = findSupplierInList(row, index, supplierList);
  if ("error" in supplierResult) {
    return supplierResult;
  }

  const totalAmount = parseNumericField(row.total_amount);
  if (totalAmount === undefined || totalAmount <= 0) {
    return { error: `Fila ${rowIndex}: Monto Total inválido.` };
  }

  const dateResult = parseRowDate(row, index);
  if ("error" in dateResult) {
    return dateResult;
  }

  let sellerId: string | undefined;
  const sellerName = String(row.seller ?? "").trim();
  if (sellerName) {
    const result = lookupSeller(sellerName, sellerList, index);
    if ("error" in result) {
      return result;
    }
    sellerId = result.sellerId;
  }

  const invoiceResult = parseInvoiceTypeColumn(
    String(row.invoice_type ?? "").trim(),
    index
  );
  if ("error" in invoiceResult) {
    return invoiceResult;
  }

  const obs =
    typeof row.observations === "string"
      ? String(row.observations).trim()
      : undefined;
  const mappedBalanceType = ({ DEUDA: "DEBT", FAVOR: "CREDIT" } as const)[
    balanceType
  ];

  return {
    debt: {
      customerId: customerResult.customer.id,
      supplierId: supplierResult.supplier.id,
      totalAmount,
      saleDate: dateResult.date,
      creditDays: parseRowCreditDays(row, index, balanceType),
      observations: obs,
      sellerId,
      invoiceType: invoiceResult.invoiceType,
      balanceType: mappedBalanceType,
    },
  };
}

async function fetchReferenceData(
  supabase: SupabaseClient<Database>,
  orgId: string,
  orgSlug: string
) {
  const [{ data: customers }, { data: suppliers }] = await Promise.all([
    supabase
      .from("customers")
      .select("id, fantasy_name, business_name")
      .eq("organization_id", orgId),
    supabase.from("suppliers").select("id, name").eq("organization_id", orgId),
  ]);

  const orgMembers = await getOrganizationMembersBySlug(orgSlug);
  const sellerList = orgMembers
    .filter((m) => !!m.user?.name)
    .map((m) => ({
      userId: m.user_id,
      name: (m.user as { name: string }).name,
    }));

  return {
    customerList: customers ?? [],
    supplierList: suppliers ?? [],
    sellerList,
  };
}

function processImportRows(
  normalizedData: Record<string, unknown>[],
  customerList: Array<{
    id: string;
    fantasy_name: string | null;
    business_name: string | null;
  }>,
  supplierList: Array<{ id: string; name: string }>,
  sellerList: Array<{ userId: string; name: string }>
) {
  const debts: DebtEntry[] = [];
  const errors: string[] = [];

  const context = { customerList, supplierList, sellerList };

  for (const [index, row] of normalizedData.entries()) {
    const result = validateInitialBalanceRow(row, index, context);
    if (result.error) {
      errors.push(result.error);
    } else if (result.debt) {
      debts.push(result.debt);
    }
  }

  return { debts, errors };
}

export async function importInitialBalances(
  formData: FormData,
  orgSlug: string
): Promise<ImportResult> {
  try {
    const file = formData.get("file") as File;
    if (!file) {
      return { success: false, message: "No se recibió ningún archivo" };
    }

    const parseResult = await parseExcelFile(file);
    if (!(parseResult.success && parseResult.data)) {
      return {
        success: false,
        message: parseResult.error || "Error al procesar el archivo",
      };
    }

    const org = await getOrganizationBySlug(orgSlug);
    if (!org?.id) {
      return { success: false, message: "Organización no encontrada" };
    }

    const supabase = await createClient();

    const { customerList, supplierList, sellerList } = await fetchReferenceData(
      supabase,
      org.id,
      orgSlug
    );

    const normalizedData = normalizeData(parseResult.data);
    const { debts, errors: rowErrors } = processImportRows(
      normalizedData,
      customerList,
      supplierList,
      sellerList
    );

    if (debts.length === 0) {
      return {
        success: false,
        message: "No hay filas válidas para importar.",
        errors: rowErrors.length > 0 ? rowErrors : undefined,
      };
    }

    const debtEntries = debts.filter((d) => d.balanceType === "DEBT");
    const creditEntries = debts.filter((d) => d.balanceType === "CREDIT");

    let totalImported = 0;
    let totalErrors: string[] = [...rowErrors];

    if (debtEntries.length > 0) {
      const result = await createHistoricalDebts({
        orgSlug,
        debts: debtEntries,
      });
      totalImported += result.imported;
      totalErrors = [...totalErrors, ...result.errors];
    }

    if (creditEntries.length > 0) {
      const credits = creditEntries.map((d) => ({
        customerId: d.customerId,
        supplierId: d.supplierId,
        totalAmount: d.totalAmount,
        issueDate: d.saleDate,
        observations: d.observations,
        sellerId: d.sellerId,
        invoiceType: d.invoiceType,
      }));
      const result = await createHistoricalCredits({ orgSlug, credits });
      totalImported += result.imported;
      totalErrors = [...totalErrors, ...result.errors];
    }

    revalidatePath(`/org/${orgSlug}/cobranzas`);

    return {
      success: totalImported > 0,
      message: `Se importaron ${totalImported} saldos iniciales.`,
      imported: totalImported,
      errors: totalErrors.length > 0 ? totalErrors : undefined,
    };
  } catch (_error) {
    return {
      success: false,
      message: "Error inesperado al importar saldos iniciales",
    };
  }
}
