import type { MeasureFormat } from "@/modules/reports/catalog";
import type { ReportResult } from "@/modules/reports/run-report";

const MONEY = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});
const NUMBER = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
const DECIMAL = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });
const MILLION = 1_000_000;
const NEEDS_QUOTES = /[";\n]/;
const QUOTE = /"/g;
const ACCENTS = /[\u0300-\u036f]/g;
const NOT_ALNUM = /[^a-zA-Z0-9]+/g;
const EDGE_DASHES = /(^-|-$)/g;
const THOUSAND = 1000;
const EXCEL_MIN_WIDTH = 12;
const EXCEL_MAX_WIDTH = 48;
const EXCEL_WIDTH_PADDING = 3;
const ARGENTINA_TIME_ZONE = "America/Argentina/Buenos_Aires";

/** El timestamp del archivo no depende de la zona horaria del navegador. */
export function generatedAtArgentina(date = new Date()): string {
  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "short",
    timeStyle: "short",
    hour12: false,
    timeZone: ARGENTINA_TIME_ZONE,
  }).format(date);
}

export function formatValue(value: number, format: MeasureFormat): string {
  if (format === "money") {
    return MONEY.format(value);
  }
  if (format === "percent") {
    return `${DECIMAL.format(value)}%`;
  }
  if (format === "decimal") {
    return DECIMAL.format(value);
  }
  return NUMBER.format(value);
}

/** Corto para ejes y etiquetas: $1,2M, $350k. */
export function formatShort(value: number, format: MeasureFormat): string {
  const abs = Math.abs(value);
  const prefix = format === "money" ? "$" : "";
  const suffix = format === "percent" ? "%" : "";
  if (abs >= MILLION) {
    return `${prefix}${DECIMAL.format(value / MILLION)}M${suffix}`;
  }
  if (abs >= THOUSAND * 10) {
    return `${prefix}${NUMBER.format(value / THOUSAND)}k${suffix}`;
  }
  return `${prefix}${format === "number" ? NUMBER.format(value) : DECIMAL.format(value)}${suffix}`;
}

/** Variación contra el período anterior (null si no hay base). */
export function delta(
  current: number,
  previous: number | undefined
): number | null {
  if (previous === undefined || previous === 0) {
    return null;
  }
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function formatDelta(value: number | null): string {
  if (value === null) {
    return "—";
  }
  const sign = value > 0 ? "+" : "";
  return `${sign}${DECIMAL.format(Math.round(value * 10) / 10)}%`;
}

/** Filas planas (encabezados legibles) para exportar. */
export function exportRows(
  report: ReportResult
): Record<string, string | number>[] {
  const groupHeader = report.groupLabel ?? "Total";
  return report.rows.map((row) => {
    const out: Record<string, string | number> = { [groupHeader]: row.label };
    for (const m of report.measures) {
      out[m.label] = Math.round((row.values[m.key] ?? 0) * 100) / 100;
      const prev = report.previousByKey?.[row.key]?.[m.key];
      if (report.previousByKey) {
        out[`${m.label} (anterior)`] = Math.round((prev ?? 0) * 100) / 100;
      }
    }
    for (const series of report.series) {
      out[`${report.measures[0]?.label} · ${series}`] =
        Math.round((row.split?.[series] ?? 0) * 100) / 100;
    }
    return out;
  });
}

function fileName(report: ReportResult, extension: string): string {
  const safe = report.title
    .normalize("NFD")
    .replace(ACCENTS, "")
    .replace(NOT_ALNUM, "-")
    .replace(EDGE_DASHES, "")
    .toLowerCase();
  return `${safe || "reporte"}.${extension}`;
}

// XLSX usa tokens de formato invariantes. Excel/WPS muestran los separadores
// según su configuración regional; no convertir las cifras a texto es-AR.
const EXCEL_FORMATS: Record<MeasureFormat, string> = {
  money: '"$" #,##0',
  number: "#,##0",
  decimal: "#,##0.00",
  percent: '0.0"%"',
};

type ExcelColumn = {
  header: string;
  format: string | null;
  value: (row: ReportResult["rows"][number]) => string | number;
  total: string | number;
};

function excelColumns(report: ReportResult): ExcelColumn[] {
  const cols: ExcelColumn[] = [
    {
      header: report.groupLabel ?? "Total",
      format: null,
      value: (r) => r.label,
      total: "Total",
    },
  ];
  for (const m of report.measures) {
    cols.push({
      header: m.label,
      format: EXCEL_FORMATS[m.format],
      value: (r) => r.values[m.key] ?? 0,
      total: report.totals[m.key] ?? 0,
    });
    const prev = report.previousByKey;
    if (prev) {
      cols.push({
        header: `${m.label} (anterior)`,
        format: EXCEL_FORMATS[m.format],
        value: (r) => prev[r.key]?.[m.key] ?? 0,
        total: report.previousTotals?.[m.key] ?? 0,
      });
      cols.push({
        header: "Variación %",
        format: EXCEL_FORMATS.percent,
        value: (r) => delta(r.values[m.key] ?? 0, prev[r.key]?.[m.key]) ?? "",
        total:
          delta(report.totals[m.key] ?? 0, report.previousTotals?.[m.key]) ??
          "",
      });
    }
  }
  const main = report.measures[0];
  for (const series of report.series) {
    cols.push({
      header: `${main?.label} · ${series}`,
      format: main ? EXCEL_FORMATS[main.format] : null,
      value: (r) => r.split?.[series] ?? 0,
      total: report.rows.reduce((sum, r) => sum + (r.split?.[series] ?? 0), 0),
    });
  }
  return cols;
}

const WIDTH_NUMBER = new Intl.NumberFormat("es-AR", {
  maximumFractionDigits: 2,
});

function columnValueWidth(
  value: string | number,
  format: string | null
): number {
  if (typeof value === "string") {
    return Array.from(value).length;
  }
  const formatted = WIDTH_NUMBER.format(value);
  return (
    formatted.length +
    (format?.includes('"$"') ? 2 : 0) +
    (format?.includes('"%"') ? 1 : 0)
  );
}

function excelColumnWidth(
  column: ExcelColumn,
  body: (string | number)[][],
  totals: (string | number)[][],
  index: number
): number {
  let longest = Array.from(column.header).length;
  for (const row of [...body, ...totals]) {
    longest = Math.max(
      longest,
      columnValueWidth(row[index] ?? "", column.format)
    );
  }
  return Math.min(
    EXCEL_MAX_WIDTH,
    Math.max(EXCEL_MIN_WIDTH, longest + EXCEL_WIDTH_PADDING)
  );
}

function filtersLine(report: ReportResult): string {
  return (
    report.spec.filters
      .map((f) => `${f.dimension}: ${f.values.join(", ")}`)
      .join(" · ") || "Ninguno"
  );
}

/** Excel prolijo: título, período, filtros, columnas con formato y totales. */
export async function downloadExcel(report: ReportResult): Promise<void> {
  const XLSX = await import("xlsx");
  const cols = excelColumns(report);
  const top: (string | number)[][] = [
    [report.title],
    [[report.datasetLabel, report.periodLabel].filter(Boolean).join(" · ")],
    [`Filtros: ${filtersLine(report)}`],
    [`Generado el ${generatedAtArgentina()} (hora de Argentina) · RhinosApp`],
    [],
    cols.map((c) => c.header),
  ];
  const body = report.rows.map((r) => cols.map((c) => c.value(r)));
  const totals = report.groupLabel ? [cols.map((c) => c.total)] : [];
  const sheet = XLSX.utils.aoa_to_sheet([...top, ...body, ...totals]);
  const firstRow = top.length;
  const lastRow = firstRow + body.length + totals.length;
  cols.forEach((c, ci) => {
    if (!c.format) {
      return;
    }
    for (let ri = firstRow; ri < lastRow; ri++) {
      const cell = sheet[XLSX.utils.encode_cell({ r: ri, c: ci })];
      if (cell && typeof cell.v === "number") {
        cell.z = c.format;
      }
    }
  });
  sheet["!cols"] = cols.map((c, index) => ({
    wch: excelColumnWidth(c, body, totals, index),
  }));
  sheet["!merges"] = [0, 1, 2, 3].map((r) => ({
    s: { r, c: 0 },
    e: { r, c: Math.max(0, cols.length - 1) },
  }));
  sheet["!autofilter"] = {
    ref: XLSX.utils.encode_range({
      s: { r: firstRow - 1, c: 0 },
      e: { r: firstRow - 1 + body.length, c: cols.length - 1 },
    }),
  };
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Reporte");
  XLSX.writeFile(book, fileName(report, "xlsx"));
}

export function downloadCsv(report: ReportResult): void {
  const rows = exportRows(report);
  const headers = Object.keys(rows[0] ?? {});
  const quote = (v: string | number) => {
    const text = String(v);
    return NEEDS_QUOTES.test(text) ? `"${text.replace(QUOTE, '""')}"` : text;
  };
  const csv = [
    headers.map(quote).join(";"),
    ...rows.map((r) => headers.map((h) => quote(r[h] ?? "")).join(";")),
  ].join("\n");
  const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName(report, "csv");
  link.click();
  URL.revokeObjectURL(url);
}

/** Paleta para series: tonos distinguibles en claro y oscuro. */
export const SERIES_COLORS = [
  "#2A58AA",
  "#0E8A6B",
  "#D97706",
  "#B83D2A",
  "#7044A8",
  "#0E7490",
  "#9E6508",
  "#8A3E6A",
  "#64748B",
];
