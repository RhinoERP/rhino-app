import { expect, it, vi } from "vitest";
import { buildKardexExcel, buildKardexPdf } from "./kardex-export";

vi.mock("server-only", () => ({}));

it("exports known movement costs as numeric amounts and labels partial subtotals", async () => {
  const report: Parameters<typeof buildKardexExcel>[0] = {
    product: {
      id: "campari",
      name: "Campari",
      sku: "CAM-001",
      unit: "CAJA",
      unitsPerBox: 6,
      category: null,
      supplier: null,
    },
    method: "LOTE",
    canReconcile: false,
    warehouses: [],
    lots: [],
    rows: [],
    rowCount: 0,
    opening: { quantity: 304, value: null },
    ending: { quantity: 503, value: null },
    totals: {
      quantityIn: 199,
      valueIn: 226_293.12,
      pendingIn: 1,
      quantityOut: 0,
      valueOut: 0,
      pendingOut: 0,
    },
    averageUnitCost: null,
    historyDiscrepancy: false,
    incomplete: true,
  };
  const XLSX = await import("xlsx");
  const bytes = await buildKardexExcel(report, null);
  const workbook = XLSX.read(bytes);
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets.Kardex, { header: 1 });
  expect(rows).toContainEqual(["Entradas", 199, 226_293.12, "Parcial"]);
  expect(rows).toContainEqual(["Salidas", 0, 0]);
  expect(rows).toContainEqual(["Saldo final", 503, "Pendiente de valorizar"]);

  const pdf = await buildKardexPdf(report, null, {
    from: "2026-12-01",
    to: "2026-12-31",
  });
  const contents = new TextDecoder().decode(pdf);
  expect(contents).toContain("%PDF-");
  expect(contents).toContain("226.293,12");
  expect(contents).toContain("Parcial");
});
