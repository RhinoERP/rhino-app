import { afterEach, describe, expect, it, vi } from "vitest";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { configuredBrand } from "../brand-settings";
import { assertExportWindow } from "../export-window";
import { uploadSigEtl } from "../molinos/api";
import {
  buildSigEtlExport,
  type ExportContext,
  productFor,
} from "../molinos/data";
import { fixedFile, weekRange } from "../molinos/format";

vi.mock("@/lib/supabase/admin-client", () => ({
  createAdminClient: vi.fn(),
}));
vi.mock("@/modules/organizations/service/organizations.service", () => ({
  getOrganizationBySlug: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  process.env.PERNOD_TEST_TOKEN = undefined;
  process.env.PERNOD_EXPORT_START_DATE = undefined;
  process.env.PERNOD_DISTRIBUTOR_CODE = undefined;
  process.env.PERNOD_ORG_SLUG = undefined;
  process.env.PERNOD_PRODUCTION_ENABLED = undefined;
  process.env.PERNOD_PRODUCTION_TOKEN = undefined;
  process.env.MOLINOS_TEST_TOKEN = undefined;
});

describe("Pernod Ricard", () => {
  it("no consulta ni envía semanas anteriores al inicio o sin fecha", () => {
    expect(() =>
      assertExportWindow("PERNOD", weekRange("2027-01-04").monday)
    ).toThrow("Falta una fecha");
    process.env.PERNOD_EXPORT_START_DATE = "2027-01-05";
    expect(() =>
      assertExportWindow("PERNOD", weekRange("2027-01-08").monday)
    ).toThrow("anteriores");
    expect(() =>
      assertExportWindow("PERNOD", weekRange("2027-01-11").monday)
    ).not.toThrow();
  });

  it("consulta el borrador de Pernod sin usar el de Molinos", async () => {
    process.env.PERNOD_DISTRIBUTOR_CODE = "DIST";
    process.env.PERNOD_ORG_SLUG = "org";
    vi.mocked(getOrganizationBySlug).mockResolvedValue({
      id: "org-id",
    } as never);
    const query = {
      select: vi.fn(),
      eq: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    const from = vi.fn().mockReturnValue(query);
    vi.mocked(createAdminClient).mockReturnValue({ from } as never);
    await expect(configuredBrand("org", "PERNOD")).rejects.toThrow(
      "Configurá PERNOD"
    );
    expect(query.eq).toHaveBeenCalledWith("provider", "PERNOD");
    expect(query.eq).toHaveBeenCalledWith("organization_id", "org-id");
    expect(from).toHaveBeenCalledWith("brand_export_settings");
  });

  it("no exporta la organización equivocada con el mismo código global", async () => {
    process.env.PERNOD_ORG_SLUG = "otra-org";
    process.env.PERNOD_DISTRIBUTOR_CODE = "DIST";
    await expect(configuredBrand("org", "PERNOD")).rejects.toThrow(
      "PERNOD_ORG_SLUG"
    );
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("bloquea un acumulado parcial antes de consultar la base", async () => {
    process.env.PERNOD_EXPORT_START_DATE = "2026-12-08";
    const db = { from: vi.fn() };
    const ctx = { provider: "PERNOD", db } as unknown as ExportContext;
    await expect(buildSigEtlExport(ctx, "sal", "2026-12-10")).rejects.toThrow(
      "anteriores"
    );
    expect(db.from).not.toHaveBeenCalled();
  });

  it("rechaza un producto mapeado de otro proveedor", () => {
    const id = "producto-ajeno";
    const ctx = {
      provider: "PERNOD",
      config: { supplierId: "pernod", products: { [id]: { code: "X" } } },
      products: new Map([[id, { sku: "X", supplier_id: "molinos" }]]),
    } as unknown as ExportContext;
    expect(() => productFor(ctx, id)).toThrow("no pertenece");
  });

  it("lee MNC solo de la tabla propia de Pernod", async () => {
    process.env.PERNOD_EXPORT_START_DATE = "2026-12-07";
    const query = {
      select: vi.fn(),
      eq: vi.fn(),
      gte: vi.fn(),
      lte: vi.fn(),
      order: vi.fn(),
      range: vi.fn().mockResolvedValue({
        data: [
          {
            customer_id: "cliente",
            seller_id: "vendedor",
            visit_date: "2026-12-10",
            reason: "001",
          },
        ],
        error: null,
      }),
    };
    for (const method of ["select", "eq", "gte", "lte", "order"] as const) {
      query[method].mockReturnValue(query);
    }
    const from = vi.fn().mockReturnValue(query);
    vi.mocked(createAdminClient).mockReturnValue({ from } as never);
    const ctx = {
      provider: "PERNOD",
      orgId: "organizacion",
      config: { branch: "0001", distributorCode: "12345678" },
      customers: new Map([["cliente", { client_number: "C1" }]]),
      sellers: { vendedor: { code: "V1" } },
    } as unknown as ExportContext;
    const file = await buildSigEtlExport(ctx, "mnc", "2026-12-10");
    expect(from).toHaveBeenCalledWith("pernod_no_purchase_events");
    expect(file.rows).toBe(1);
    expect(file.content).toContain("0001 ");
  });

  it("codifica sucursal MNC como carácter sin afectar a Molinos", () => {
    const row = {
      distributor: "12345678",
      customer: "C1",
      seller: "V1",
      date: "20270111",
      branch: "0001",
      reason: "001",
    };
    const pernod = fixedFile("mnc", [row], "PERNOD");
    const molinos = fixedFile("mnc", [row], "MOLINOS");
    expect(Buffer.byteLength(pernod.split("\r\n")[0], "utf8")).toBe(61);
    expect(pernod.slice(53, 58)).toBe("0001 ");
    expect(molinos.slice(53, 58)).toBe("00001");
  });

  it("envía a pernodricard/develop con token exclusivo e ingreso → procesar", async () => {
    process.env.PERNOD_TEST_TOKEN = "token-pernod";
    process.env.MOLINOS_TEST_TOKEN = "token-molinos";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("2541174", { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ estado: "OK", informacion: { lineas: 1 } }),
          {
            status: 200,
          }
        )
      );
    vi.stubGlobal("fetch", fetchMock);
    const result = await uploadSigEtl(
      { name: "a.txt", content: "línea\r\n" },
      "12345678",
      "develop",
      "PERNOD"
    );
    expect(result.importNumber).toBe(2_541_174);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toContain(
      "develop.sigetl.com/etl/pernodricard/modules/importaciones/ingreso.php"
    );
    expect(fetchMock.mock.calls[0][1].headers["X-Auth-Token"]).toBe(
      "token-pernod"
    );
    expect(fetchMock.mock.calls[1][0]).toContain(
      "pernodricard/modules/importaciones/procesar_api.php?impnum=2541174&discod=12345678"
    );
  });

  it("no ingresa en producción aunque exista un token si falta autorización", async () => {
    process.env.PERNOD_PRODUCTION_TOKEN = "token-produccion";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      uploadSigEtl(
        { name: "a.txt", content: "línea\r\n" },
        "12345678",
        "secure",
        "PERNOD"
      )
    ).rejects.toThrow("deshabilitada");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
