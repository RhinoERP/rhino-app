import { describe, expect, it, vi } from "vitest";
import type { ReportResult } from "@/modules/reports/run-report";
import { downloadExcel, exportRows } from "./report-format";
import { downloadPdf } from "./report-pdf";

const mocks = vi.hoisted(() => ({
  excel: vi.fn(),
  pdf: vi.fn(),
}));

vi.mock("xlsx", async (importOriginal) => ({
  ...(await importOriginal<typeof import("xlsx")>()),
  writeFile: mocks.excel,
}));

vi.mock("jspdf", async (importOriginal) => {
  const original = await importOriginal<typeof import("jspdf")>();
  function jsPDF(...args: ConstructorParameters<typeof original.jsPDF>) {
    const doc = new original.jsPDF(...args);
    Object.defineProperty(doc, "save", {
      value: (filename: string) => {
        mocks.pdf(filename, doc.output("arraybuffer"));
        return doc;
      },
    });
    return doc;
  }
  return { ...original, jsPDF };
});

const report: ReportResult = {
  spec: {
    dataset: "ventas",
    period: "este_mes",
    from: null,
    to: null,
    groupBy: "cliente",
    splitBy: null,
    measures: ["facturacion"],
    filters: [],
    compare: true,
    chart: "bar",
    grain: "mes",
    limit: 10,
    sort: null,
    title: "",
  },
  title: "Facturación por cliente",
  datasetLabel: "Ventas",
  periodLabel: "Este mes",
  range: null,
  previousRange: null,
  groupLabel: "Cliente",
  splitLabel: null,
  measures: [
    {
      key: "facturacion",
      label: "Facturación",
      format: "money",
      additive: true,
    },
  ],
  rows: [
    {
      key: "c1",
      label: "Almacén",
      values: { facturacion: 1210 },
      split: {},
    },
    {
      key: "c2",
      label: "Kiosco",
      values: { facturacion: 605 },
      split: {},
    },
  ],
  totals: { facturacion: 1815 },
  previousTotals: { facturacion: 1000 },
  previousByKey: {
    c1: { facturacion: 800 },
    c2: { facturacion: 200 },
  },
  series: [],
  groupCount: 2,
  factCount: 2,
  filterOptions: {},
  notes: [],
};

describe("exportación diseñada de reportes", () => {
  it("genera Excel con encabezados, variación, totales y formatos numéricos", async () => {
    const XLSX = await import("xlsx");
    await downloadExcel(report);
    const sheet = mocks.excel.mock.calls[0]?.[0]?.Sheets.Reporte;
    expect(sheet?.A1?.v).toBe("Facturación por cliente");
    expect(sheet?.A6?.v).toBe("Cliente");
    expect(sheet?.D6?.v).toBe("Variación %");
    expect(sheet?.B9?.v).toBe(1815);
    expect(sheet?.B7?.z).toBe('"$" #,##0');
    expect(sheet?.["!autofilter"]?.ref).toBe(
      XLSX.utils.encode_range({ s: { r: 5, c: 0 }, e: { r: 7, c: 3 } })
    );
  });

  it("genera un PDF válido con el reporte y la organización", async () => {
    await downloadPdf(report, { orgName: "Demo", insight: null });
    expect(mocks.pdf).toHaveBeenCalledOnce();
    expect(mocks.pdf.mock.calls[0]?.[0]).toBe("facturacion-por-cliente.pdf");
    const bytes = new Uint8Array(mocks.pdf.mock.calls[0]?.[1]);
    expect(new TextDecoder().decode(bytes.slice(0, 8))).toContain("%PDF-");
  });

  it("incluye unidades y kilos/litros del cliente y del período anterior en las exportaciones", async () => {
    const quantities: ReportResult = {
      ...report,
      spec: {
        ...report.spec,
        measures: ["unidades", "kilos"],
      },
      measures: [
        {
          key: "unidades",
          label: "Unidades / piezas",
          format: "decimal",
          additive: true,
        },
        {
          key: "kilos",
          label: "Kilos / litros",
          format: "decimal",
          additive: true,
        },
      ],
      rows: [
        {
          key: "c1",
          label: "Almacén",
          values: { unidades: 7, kilos: 3.5 },
          split: {},
        },
      ],
      totals: { unidades: 7, kilos: 3.5 },
      previousTotals: { unidades: 4, kilos: 1.5 },
      previousByKey: { c1: { unidades: 4, kilos: 1.5 } },
    };
    expect(exportRows(quantities)[0]).toMatchObject({
      "Unidades / piezas": 7,
      "Kilos / litros": 3.5,
      "Unidades / piezas (anterior)": 4,
      "Kilos / litros (anterior)": 1.5,
    });
    await downloadExcel(quantities);
    const sheet = mocks.excel.mock.lastCall?.[0]?.Sheets.Reporte;
    expect(sheet?.E6?.v).toBe("Kilos / litros");
    expect(sheet?.E7?.v).toBe(3.5);
    expect(sheet?.F7?.v).toBe(1.5);
    expect(sheet?.E7?.z).toBe("#,##0.00");
    await downloadPdf(quantities, { orgName: "Demo", insight: null });
    expect(
      new TextDecoder().decode(
        new Uint8Array(mocks.pdf.mock.lastCall?.[1]).slice(0, 8)
      )
    ).toContain("%PDF-");
  });
});
