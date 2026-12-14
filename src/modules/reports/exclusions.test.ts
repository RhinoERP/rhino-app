import { describe, expect, it } from "vitest";
import { organizationSettingsSchema } from "@/modules/organizations/types/organization-settings";
import type { FactRow } from "./aggregate";
import { excludeReportRows, setReportExclusion } from "./exclusions";

const CUSTOMER = "11111111-1111-4111-8111-111111111111";
const SELLER = "22222222-2222-4222-8222-222222222222";

describe("exclusiones de reportes", () => {
  it("respeta el valor del primer clic para clientes y zonas y persiste en settings", () => {
    const initial = {
      report_excluded_seller_ids: [],
      report_excluded_customer_ids: [],
    };
    const customerSelected = setReportExclusion(
      initial,
      "report_excluded_customer_ids",
      CUSTOMER,
      true
    );
    const sellerSelected = setReportExclusion(
      customerSelected,
      "report_excluded_seller_ids",
      SELLER,
      true
    );
    expect(sellerSelected.report_excluded_customer_ids).toEqual([CUSTOMER]);
    expect(sellerSelected.report_excluded_seller_ids).toEqual([SELLER]);
    expect(
      setReportExclusion(
        sellerSelected,
        "report_excluded_seller_ids",
        SELLER,
        true
      )
    ).toEqual(sellerSelected);

    const reloaded = organizationSettingsSchema.parse(
      JSON.parse(JSON.stringify(sellerSelected))
    );
    expect(reloaded.report_excluded_customer_ids).toEqual([CUSTOMER]);
    expect(reloaded.report_excluded_seller_ids).toEqual([SELLER]);
    expect(
      setReportExclusion(
        reloaded,
        "report_excluded_customer_ids",
        CUSTOMER,
        false
      ).report_excluded_customer_ids
    ).toEqual([]);
  });

  it("quita clientes y zonas antes de sumar, sin alterar filas ajenas", () => {
    const rows: FactRow[] = [
      { cliente_id: "c1", vendedor_id: "v1", importe: 100 },
      { cliente_id: "c2", vendedor_id: "v2", importe: 200 },
      { cliente_id: "c3", vendedor_id: "v3", importe: 300 },
      { proveedor: "Otro", importe: 400 },
    ];
    expect(
      excludeReportRows(rows, {
        report_excluded_customer_ids: ["c1"],
        report_excluded_seller_ids: ["v2"],
      })
    ).toEqual([rows[2], rows[3]]);
    expect(rows).toHaveLength(4);
  });
});
