import { z } from "zod";

const product = z.object({
  code: z.string().min(1).max(15),
  ean: z.string().regex(/^\d{13}$/, "EAN13 debe tener 13 dígitos"),
  unitsPerItem: z.number().positive(),
  // Se explicita para no asumir que un producto no tiene impuesto interno.
  internalTaxPerUnit: z.number().min(0),
});

const schema = z.object({
  orgSlug: z.string().min(1),
  distributorCode: z.string().min(1).max(15),
  branch: z.string().regex(/^\d{4}$/),
  supplierId: z.string().uuid(),
  warehouseIds: z.array(z.string().uuid()).min(1),
  products: z.record(z.string().uuid(), product),
  sellers: z.record(
    z.string().uuid(),
    z.object({
      code: z.string().min(1).max(15),
      name: z.string().min(1).max(30),
    })
  ),
  clusters: z.record(z.string(), z.string().min(1).max(15)),
  returnReasons: z.record(z.string(), z.string().regex(/^0(0[1-9]|1[0-4])$/)),
  consumer: z.object({
    code: z.string().min(1).max(15),
    name: z.string().min(1).max(50),
    cluster: z.string().min(1).max(15),
    cuit: z.string().max(20).default(""),
    address: z.string().max(50).default(""),
    city: z.string().max(50).default(""),
    province: z.string().max(50).default(""),
    postalCode: z.string().max(10).default(""),
  }),
});

export type MolinosConfig = z.infer<typeof schema>;
export type SigEtlProvider = "MOLINOS" | "PERNOD";

export function sigEtlConfig(
  orgSlug: string,
  provider: SigEtlProvider
): MolinosConfig {
  const raw = process.env[`${provider}_EXPORT_CONFIG`];
  if (!raw) {
    throw new Error(`Falta ${provider}_EXPORT_CONFIG`);
  }
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`${provider}_EXPORT_CONFIG no es JSON válido`);
  }
  const config = schema.parse(data);
  if (config.orgSlug !== orgSlug) {
    throw new Error(`${provider} no está configurado para esta organización`);
  }
  const codes = Object.values(config.sellers).map((seller) => seller.code);
  if (new Set(codes).size !== codes.length) {
    throw new Error("Códigos de vendedor repetidos");
  }
  const products = new Map<string, string>();
  for (const mapping of Object.values(config.products)) {
    const previousEan = products.get(mapping.code);
    if (previousEan && previousEan !== mapping.ean) {
      throw new Error(
        `Código de producto ${mapping.code} asociado a dos EAN diferentes`
      );
    }
    products.set(mapping.code, mapping.ean);
  }
  return config;
}

export function molinosConfig(orgSlug: string): MolinosConfig {
  return sigEtlConfig(orgSlug, "MOLINOS");
}
