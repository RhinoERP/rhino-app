import { describe, expect, it } from "vitest";
import { draftSchema } from "./brand-settings";
import { configSchema as moetSchema } from "./moet/export.service";
import { schema as sigSchema } from "./molinos/config";

const supplierId = "00000000-0000-4000-8000-000000000001";
const productId = "00000000-0000-4000-8000-000000000002";
const sellerId = "00000000-0000-4000-8000-000000000003";
const warehouseId = "00000000-0000-4000-8000-000000000004";

const draft = {
  supplierId,
  branch: "",
  warehouseIds: [],
  products: { [productId]: { material: "", bottlesPerUnit: 0 } },
  sellers: { [sellerId]: { code: "", name: "" } },
  clusters: {},
  returnReasons: {},
  consumer: {
    code: "",
    name: "",
    address: "",
    postalCode: "",
    city: "",
    province: "",
    cuit: "",
    cluster: "",
  },
};

describe("configuración de marcas", () => {
  it("permite guardar borradores pendientes pero no exportarlos", () => {
    expect(draftSchema.safeParse(draft).success).toBe(true);
    expect(
      moetSchema.safeParse({
        ...draft,
        orgSlug: "org",
        distributorCode: "DIST",
      }).success
    ).toBe(false);
    expect(
      sigSchema.safeParse({ ...draft, orgSlug: "org", distributorCode: "DIST" })
        .success
    ).toBe(false);
  });

  it("requiere MATERIAL confirmado para Moët y datos completos para SIG ETL", () => {
    const moet = {
      ...draft,
      orgSlug: "org",
      distributorCode: "DIST",
      products: { [productId]: { material: "MHA-123", bottlesPerUnit: 6 } },
      sellers: { [sellerId]: { code: "V1", name: "Ejemplo" } },
      consumer: {
        ...draft.consumer,
        code: "CF",
        name: "Consumidor final",
        address: "Dirección",
        postalCode: "1000",
        city: "CABA",
        province: "BA",
        cuit: "00000000000",
      },
    };
    expect(moetSchema.safeParse(moet).success).toBe(true);
    expect(
      moetSchema.safeParse({
        ...moet,
        products: { [productId]: { material: "", bottlesPerUnit: 6 } },
      }).success
    ).toBe(false);

    const sig = {
      ...draft,
      orgSlug: "org",
      distributorCode: "DIST",
      branch: "0001",
      warehouseIds: [warehouseId],
      products: {
        [productId]: {
          code: "SKU-1",
          ean: "7791234567890",
          unitsPerItem: 6,
          internalTaxPerUnit: 0,
        },
      },
      sellers: { [sellerId]: { code: "V1", name: "Ejemplo" } },
      consumer: {
        ...draft.consumer,
        code: "CF",
        name: "Consumidor final",
        cluster: "03",
      },
    };
    expect(sigSchema.safeParse(sig).success).toBe(true);
    expect(
      sigSchema.safeParse({
        ...sig,
        products: { [productId]: { ...sig.products[productId], ean: "" } },
      }).success
    ).toBe(false);
  });
});
