import { z } from "zod";

const measurement = z
  .number()
  .finite()
  .nonnegative()
  .transform((n) => n || null);
export const productCatalogSchema = z
  .object({
    is_alcoholic: z.boolean().nullable(),
    is_mobile_enabled: z.boolean().nullable(),
    box_barcode: z
      .string()
      .trim()
      .transform((s) => s || null)
      .nullable(),
    unit_presentation_id: z.string().uuid().nullable(),
    box_presentation_id: z.string().uuid().nullable(),
    content_unit: z.enum(["LT", "KG", "UN"]).nullable(),
    content_per_box: measurement.nullable(),
    content_per_unit: measurement.nullable(),
    weight_per_box: measurement.nullable(),
    original_created_at: z.string().date().nullable(),
    supplier_codes: z
      .array(
        z.object({
          supplier_id: z.string().uuid(),
          supplier_product_code: z.string().trim().min(1).max(120),
        })
      )
      .refine(
        (rows) => new Set(rows.map((r) => r.supplier_id)).size === rows.length,
        "Ingresá un solo código por proveedor."
      ),
  })
  .partial();

export type ProductCatalog = z.infer<typeof productCatalogSchema>;
export type Presentation = { id: string; code: string; name: string };

export function calculatedContent(
  catalog: ProductCatalog,
  units?: number | null
) {
  if (
    !(catalog.content_unit && catalog.content_per_box && units && units > 0)
  ) {
    return null;
  }
  return Number((catalog.content_per_box / units).toFixed(8)) || null;
}

export function catalogChanges(
  changes: ProductCatalog,
  product:
    | (ProductCatalog & { units_per_box: number | null })
    | null
    | undefined,
  units?: number
) {
  if (changes.content_per_unit !== undefined) {
    return changes;
  }
  const changed =
    changes.content_per_box !== undefined ||
    changes.content_unit !== undefined ||
    (units ?? null) !== (product?.units_per_box ?? null);
  const auto = changed && calculatedContent({ ...product, ...changes }, units);
  return auto ? { ...changes, content_per_unit: auto } : changes;
}

export function parseProductCatalog(input: ProductCatalog, units?: number) {
  const result = productCatalogSchema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(
      issue.path[0] === "supplier_codes"
        ? "Completá los códigos y seleccioná un proveedor distinto en cada fila."
        : `Dato de producto inválido: ${issue.path.join(".")}`
    );
  }
  const catalog = result.data;
  if (catalog.content_per_unit === undefined && catalog.content_per_box) {
    const auto = calculatedContent(catalog, units);
    if (auto) {
      catalog.content_per_unit = auto;
    }
  }
  return catalog;
}
