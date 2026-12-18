import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { getOrganizationMembersWithUsersAdmin } from "@/modules/organizations/service/members.service";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";

export const providerSchema = z.enum(["MOET", "MOLINOS", "PERNOD"]);
export type BrandProvider = z.infer<typeof providerSchema>;

const text = z.string().max(100);
export const draftSchema = z.object({
  supplierId: z.string().max(100),
  branch: z.string().max(4).optional(),
  warehouseIds: z.array(z.string().uuid()).max(100).optional(),
  products: z
    .record(
      z.string().uuid(),
      z.object({
        code: text.optional(),
        material: text.optional(),
        ean: text.optional(),
        unitsPerItem: z.number().nonnegative().optional(),
        bottlesPerUnit: z.number().nonnegative().optional(),
        internalTaxPerUnit: z.number().nonnegative().optional(),
      })
    )
    .default({}),
  sellers: z
    .record(
      z.string().uuid(),
      z.object({
        code: text,
        name: text,
      })
    )
    .default({}),
  clusters: z.record(text, text).optional(),
  returnReasons: z.record(text, text).optional(),
  consumer: z.object({
    code: text,
    name: text,
    cluster: text.optional(),
    address: text.optional(),
    postalCode: text.optional(),
    city: text.optional(),
    province: text.optional(),
    cuit: text.optional(),
  }),
});
export type BrandDraft = z.infer<typeof draftSchema>;

function admin() {
  // La tabla privada aún no aparece en los tipos generados; las rutas que usan
  // este servicio deben verificar sesión y organization.admin ANTES de llamarlo.
  return createAdminClient() as unknown as SupabaseClient;
}

async function orgId(orgSlug: string) {
  const org = await getOrganizationBySlug(orgSlug);
  if (!org) {
    throw new Error("Organización no encontrada");
  }
  return org.id;
}

export async function getBrandDraft(orgSlug: string, provider: BrandProvider) {
  const id = await orgId(orgSlug);
  const { data, error } = await admin()
    .from("brand_export_settings")
    .select("settings")
    .eq("organization_id", id)
    .eq("provider", provider)
    .maybeSingle();
  if (error) {
    throw new Error(`No se pudo leer configuración: ${error.message}`);
  }
  return data?.settings as unknown | undefined;
}

export async function saveBrandDraft(
  orgSlug: string,
  provider: BrandProvider,
  input: unknown
) {
  const draft = draftSchema.parse(input);
  const id = await orgId(orgSlug);
  const { error } = await admin().from("brand_export_settings").upsert({
    organization_id: id,
    provider,
    settings: draft,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    throw new Error(`No se pudo guardar configuración: ${error.message}`);
  }
  return draft;
}

async function pages<T>(
  query: (
    from: number,
    to: number
  ) => PromiseLike<{
    data: T[] | null;
    error: { message: string } | null;
  }>
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await query(from, from + 499);
    if (error) {
      throw new Error(`No se pudo cargar catálogo: ${error.message}`);
    }
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < 500) {
      return rows;
    }
  }
}

export async function brandCatalog(orgSlug: string, withReasons = false) {
  const id = await orgId(orgSlug);
  const db = admin();
  const [
    suppliers,
    products,
    warehouses,
    members,
    customers,
    creditNotes,
    posReturns,
  ] = await Promise.all([
    pages((from, to) =>
      db
        .from("suppliers")
        .select("id,name")
        .eq("organization_id", id)
        .order("id")
        .range(from, to)
    ),
    pages((from, to) =>
      db
        .from("products")
        .select("id,name,sku,barcode,supplier_id,units_per_box")
        .eq("organization_id", id)
        .order("id")
        .range(from, to)
    ),
    pages((from, to) =>
      db
        .from("warehouses")
        .select("id,name,code")
        .eq("organization_id", id)
        .eq("is_active", true)
        .order("id")
        .range(from, to)
    ),
    getOrganizationMembersWithUsersAdmin(orgSlug),
    pages((from, to) =>
      db
        .from("customers")
        .select("id,rubro,customer_channel")
        .eq("organization_id", id)
        .order("id")
        .range(from, to)
    ),
    withReasons
      ? pages((from, to) =>
          db
            .from("credit_notes")
            .select("id,reason")
            .eq("organization_id", id)
            .order("id")
            .range(from, to)
        )
      : Promise.resolve([]),
    withReasons
      ? pages((from, to) =>
          db
            .from("pos_sales_returns")
            .select("id,reason")
            .eq("organization_id", id)
            .order("id")
            .range(from, to)
        )
      : Promise.resolve([]),
  ]);
  return {
    suppliers,
    products,
    warehouses,
    sellers: members
      .filter((member) => member.is_active)
      .map((member) => ({
        id: member.user_id,
        name: member.user?.name ?? member.user?.email ?? member.user_id,
      })),
    channels: [
      ...new Set(
        customers
          .map((customer) => customer.rubro || customer.customer_channel)
          .filter(Boolean)
      ),
    ],
    reasons: [
      ...new Set(
        [...creditNotes, ...posReturns]
          .map((row) => row.reason)
          .filter((reason): reason is string => Boolean(reason))
      ),
    ],
  };
}

export async function configuredBrand(
  orgSlug: string,
  provider: BrandProvider
) {
  const authorizedOrg = process.env[`${provider}_ORG_SLUG`];
  if (!authorizedOrg || authorizedOrg !== orgSlug) {
    throw new Error(
      `Configurá ${provider}_ORG_SLUG para esta organización antes de exportar`
    );
  }
  const code = process.env[`${provider}_DISTRIBUTOR_CODE`];
  if (!code) {
    throw new Error(`Falta ${provider}_DISTRIBUTOR_CODE en el servidor`);
  }
  const draft = await getBrandDraft(orgSlug, provider);
  if (!draft) {
    throw new Error(
      `Configurá ${provider} desde la pantalla antes de exportar`
    );
  }
  return { ...draftSchema.parse(draft), orgSlug, distributorCode: code };
}

function assertSigReferences(
  provider: BrandProvider,
  channels: string[],
  config: {
    clusters?: Record<string, string>;
    returnReasons?: Record<string, string>;
    warehouseIds?: string[];
  },
  warehouses: { id: string }[]
) {
  if (provider === "MOET") {
    return;
  }
  for (const channel of channels) {
    if (!config.clusters?.[channel]) {
      throw new Error(`Falta código de cluster ${provider} para ${channel}`);
    }
  }
  if (!config.returnReasons?.SIN_MOTIVO) {
    throw new Error(
      `Configurá el motivo de devolución SIN_MOTIVO para ${provider}`
    );
  }
  if (
    !config.warehouseIds?.length ||
    config.warehouseIds.some(
      (id) => !warehouses.some((warehouse) => warehouse.id === id)
    )
  ) {
    throw new Error(`Elegí depósitos activos para ${provider}`);
  }
}

export async function assertBrandReferences(
  orgSlug: string,
  provider: BrandProvider,
  config: {
    supplierId: string;
    products: Record<string, unknown>;
    sellers: Record<string, unknown>;
    warehouseIds?: string[];
    clusters?: Record<string, string>;
    returnReasons?: Record<string, string>;
  }
) {
  const catalog = await brandCatalog(orgSlug);
  if (
    !catalog.suppliers.some((supplier) => supplier.id === config.supplierId)
  ) {
    throw new Error(`Elegí un proveedor ${provider} de esta organización`);
  }
  const products = catalog.products.filter(
    (product) => product.supplier_id === config.supplierId
  );
  if (!products.length) {
    throw new Error(`El proveedor ${provider} no tiene productos en Rhinos`);
  }
  for (const product of products) {
    if (!Object.hasOwn(config.products, product.id)) {
      throw new Error(
        `Falta configurar el producto ${product.name} (${product.sku})`
      );
    }
  }
  if (
    Object.keys(config.products).some(
      (id) => !products.some((product) => product.id === id)
    )
  ) {
    throw new Error(
      `Hay productos asignados a ${provider} que ya no pertenecen al proveedor`
    );
  }
  if (
    Object.keys(config.sellers).some(
      (id) => !catalog.sellers.some((seller) => seller.id === id)
    )
  ) {
    throw new Error(
      `Hay vendedores de ${provider} que ya no pertenecen a la organización`
    );
  }
  if (!Object.keys(config.sellers).length) {
    throw new Error(`Configurá los vendedores de ${provider}`);
  }
  assertSigReferences(provider, catalog.channels, config, catalog.warehouses);
}
