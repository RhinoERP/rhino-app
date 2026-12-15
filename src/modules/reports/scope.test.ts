import { describe, expect, it } from "vitest";
import {
  canReadAllReportRows,
  canUseReports,
  shouldScopeReportRows,
} from "./scope";

describe("alcance de los reportes", () => {
  it("solo el administrador o un rol con reports.manage entra al módulo", () => {
    expect(canUseReports(["sales.read", "customers.read"])).toBe(false);
    expect(canUseReports(["reports.manage"])).toBe(true);
    expect(canUseReports(["organization.admin"])).toBe(true);
  });

  it("la opción de la organización habilita vendedores pero no otros perfiles", () => {
    expect(canUseReports(["sales.manage"], true)).toBe(true);
    expect(canUseReports(["sales.read.all"], true)).toBe(true);
    expect(canUseReports(["customers.read"], true)).toBe(false);
    expect(canUseReports(["sales.manage"], false)).toBe(false);
    expect(canUseReports(["organization.admin"], false)).toBe(true);
  });

  it("una venta propia no habilita datos de ventas ajenas", () => {
    for (const dataset of ["ventas", "ventas_productos", "facturas"]) {
      expect(canReadAllReportRows(dataset, ["sales.read"])).toBe(false);
      expect(
        canReadAllReportRows(dataset, ["reports.manage", "sales.read"])
      ).toBe(false);
      expect(canReadAllReportRows(dataset, ["sales.manage"])).toBe(false);
      expect(canReadAllReportRows(dataset, ["customers.read.all"])).toBe(false);
      expect(canReadAllReportRows(dataset, ["sales.read.all"])).toBe(true);
      expect(canReadAllReportRows(dataset, ["sales.manage.all"])).toBe(true);
    }
  });

  it("los permisos globales de otros módulos no amplían el alcance de ventas", () => {
    expect(canReadAllReportRows("ventas", ["collections.read.all"])).toBe(
      false
    );
    expect(canReadAllReportRows("notas_credito", ["creditnotes.read"])).toBe(
      false
    );
    expect(canReadAllReportRows("deuda_clientes", ["collections.manage"])).toBe(
      true
    );
    expect(canReadAllReportRows("ventas", ["organization.admin"])).toBe(true);
  });

  it("habilitar vendedores no les muestra la actividad de otros aunque tengan permisos amplios", () => {
    expect(
      shouldScopeReportRows("ventas", true, ["sales.read.all"], true)
    ).toBe(true);
    expect(
      shouldScopeReportRows("ventas", true, ["sales.read.all"], false)
    ).toBe(false);
    expect(
      shouldScopeReportRows("ventas", true, ["organization.admin"], true)
    ).toBe(false);
    expect(
      shouldScopeReportRows(
        "ventas",
        true,
        ["sales.read.all", "reports.manage"],
        true
      )
    ).toBe(false);
    expect(shouldScopeReportRows("stock", false, ["sales.read"], true)).toBe(
      false
    );
  });
});
