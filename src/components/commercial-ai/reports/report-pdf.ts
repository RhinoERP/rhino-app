import type { jsPDF as JsPdf } from "jspdf";
import { REST_KEY } from "@/modules/commercial-ai/reports/aggregate";
import { datasetById } from "@/modules/commercial-ai/reports/catalog";
import type {
  ReportColumn,
  ReportResult,
} from "@/modules/commercial-ai/reports/run-report";
import { delta, formatDelta, formatShort, formatValue } from "./report-format";

/*
 * Reporte en PDF (dibujado en vectores con jsPDF, no una captura): encabezado
 * con marca, totales con la variación, gráfico, conclusiones de RHINO y la
 * tabla completa con totales, paginada y con número de página.
 */

type Rgb = [number, number, number];

const INK: Rgb = [23, 35, 59];
const ACCENT: Rgb = [42, 88, 170];
const ACCENT_SOFT: Rgb = [214, 226, 245];
const MUTED: Rgb = [100, 116, 139];
const LINE: Rgb = [226, 232, 240];
const ZEBRA: Rgb = [247, 249, 252];
const GOOD: Rgb = [14, 138, 107];
const BAD: Rgb = [184, 61, 42];
const WHITE: Rgb = [255, 255, 255];

const MARGIN = 14;
const FOOTER = 12;
const ROW_H = 6.4;
const CHART_BARS = 10;
const MAX_SERIES = 4;
const ACCENTS = /[̀-ͯ]/g;
const NOT_ALNUM = /[^a-zA-Z0-9]+/g;
const EDGE_DASHES = /(^-|-$)/g;
const INVERSE = /deuda|vencid|gasto|atraso|dias|días|nota/i;

type Page = { doc: JsPdf; width: number; height: number; y: number };

type Column = {
  header: string;
  width: number;
  align: "left" | "right";
  value: (row: ReportResult["rows"][number]) => string;
  total: string;
  tone?: (row: ReportResult["rows"][number]) => Rgb | null;
};

export type PdfOptions = {
  orgName: string;
  insight: string | null;
  /** Abrirlo listo para imprimir en vez de descargarlo. */
  print?: boolean;
};

const fill = (doc: JsPdf, c: Rgb) => doc.setFillColor(c[0], c[1], c[2]);
const ink = (doc: JsPdf, c: Rgb) => doc.setTextColor(c[0], c[1], c[2]);
const stroke = (doc: JsPdf, c: Rgb) => doc.setDrawColor(c[0], c[1], c[2]);

function font(doc: JsPdf, size: number, bold = false) {
  doc.setFont("helvetica", bold ? "bold" : "normal");
  doc.setFontSize(size);
}

/** Recorta el texto con "…" para que entre en el ancho. */
function clip(doc: JsPdf, text: string, width: number): string {
  if (doc.getTextWidth(text) <= width) {
    return text;
  }
  let out = text;
  while (out.length > 1 && doc.getTextWidth(`${out}…`) > width) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function ensureSpace(page: Page, needed: number): boolean {
  if (page.y + needed <= page.height - FOOTER - 4) {
    return false;
  }
  page.doc.addPage();
  page.y = MARGIN;
  return true;
}

/* ============ Encabezado ============ */

function filtersText(report: ReportResult): string | null {
  const dataset = datasetById(report.spec.dataset);
  const parts = report.spec.filters
    .filter((f) => f.values.length)
    .map((f) => {
      const label =
        dataset?.dimensions.find((d) => d.key === f.dimension)?.label ??
        f.dimension;
      return `${label}: ${f.values.join(", ")}`;
    });
  return parts.length ? parts.join("  ·  ") : null;
}

function drawHeader(page: Page, report: ReportResult, options: PdfOptions) {
  const { doc, width } = page;
  const bandH = 34;
  fill(doc, INK);
  doc.rect(0, 0, width, bandH, "F");
  fill(doc, ACCENT);
  doc.rect(0, bandH, width, 1.2, "F");

  ink(doc, [168, 186, 214]);
  font(doc, 8, true);
  doc.text("RHINOSAPP  ·  IA COMERCIAL", MARGIN, 10);
  doc.text(clip(doc, options.orgName.toUpperCase(), 80), width - MARGIN, 10, {
    align: "right",
  });

  ink(doc, WHITE);
  font(doc, 17, true);
  doc.text(clip(doc, report.title, width - MARGIN * 2), MARGIN, 20);

  ink(doc, [203, 213, 230]);
  font(doc, 9);
  const sub = [report.datasetLabel, report.periodLabel]
    .filter(Boolean)
    .join("  ·  ");
  doc.text(clip(doc, sub, width - MARGIN * 2 - 50), MARGIN, 27);
  doc.text(
    `Generado el ${new Date().toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}`,
    width - MARGIN,
    27,
    { align: "right" }
  );
  page.y = bandH + 8;

  const filters = filtersText(report);
  if (filters) {
    font(doc, 8);
    ink(doc, MUTED);
    const lines = doc.splitTextToSize(
      `Filtros: ${filters}`,
      width - MARGIN * 2
    ) as string[];
    doc.text(lines.slice(0, 3), MARGIN, page.y);
    page.y += lines.slice(0, 3).length * 3.6 + 2;
  }
}

/* ============ Totales ============ */

function changeOf(report: ReportResult, m: ReportColumn): number | null {
  return report.previousTotals
    ? delta(report.totals[m.key] ?? 0, report.previousTotals[m.key])
    : null;
}

function toneOf(change: number | null, label: string): Rgb {
  if (change === null || Math.abs(change) < 0.5) {
    return MUTED;
  }
  const good = INVERSE.test(label) ? change < 0 : change > 0;
  return good ? GOOD : BAD;
}

function drawKpi(
  page: Page,
  report: ReportResult,
  m: ReportColumn,
  box: { x: number; w: number }
) {
  const { doc } = page;
  const h = 22;
  fill(doc, ZEBRA);
  stroke(doc, LINE);
  doc.roundedRect(box.x, page.y, box.w, h, 2, 2, "FD");
  fill(doc, ACCENT);
  doc.rect(box.x, page.y + 3, 1, h - 6, "F");

  font(doc, 7.5);
  ink(doc, MUTED);
  doc.text(
    clip(doc, m.label.toUpperCase(), box.w - 8),
    box.x + 5,
    page.y + 6.5
  );
  font(doc, 14, true);
  ink(doc, INK);
  doc.text(
    clip(doc, formatValue(report.totals[m.key] ?? 0, m.format), box.w - 8),
    box.x + 5,
    page.y + 14
  );
  const change = changeOf(report, m);
  if (change !== null) {
    font(doc, 8, true);
    ink(doc, toneOf(change, m.label));
    doc.text(`${formatDelta(change)} vs. anterior`, box.x + 5, page.y + 19.2);
  }
}

function drawKpis(page: Page, report: ReportResult) {
  const measures = report.measures.slice(0, 4);
  if (!measures.length) {
    return;
  }
  const gap = 4;
  const w =
    (page.width - MARGIN * 2 - gap * (measures.length - 1)) / measures.length;
  measures.forEach((m, i) => {
    drawKpi(page, report, m, { x: MARGIN + i * (w + gap), w });
  });
  page.y += 22 + 8;
}

/* ============ Gráfico ============ */

function sectionTitle(page: Page, text: string) {
  font(page.doc, 10.5, true);
  ink(page.doc, INK);
  page.doc.text(text, MARGIN, page.y);
  page.y += 5;
}

function chartRows(report: ReportResult, byDate: boolean) {
  const main = report.measures[0];
  const rows = report.rows.filter((r) => r.key !== REST_KEY);
  if (!main) {
    return [];
  }
  if (byDate) {
    return rows.slice(-31);
  }
  return [...rows]
    .sort((a, b) => (b.values[main.key] ?? 0) - (a.values[main.key] ?? 0))
    .slice(0, CHART_BARS);
}

function drawBars(page: Page, report: ReportResult) {
  const { doc } = page;
  const main = report.measures[0] as ReportColumn;
  const rows = chartRows(report, false);
  const max = Math.max(
    1,
    ...rows.map((r) => Math.abs(r.values[main.key] ?? 0))
  );
  const labelW = 58;
  const valueW = 26;
  const barW = page.width - MARGIN * 2 - labelW - valueW;
  const barH = 4.6;
  font(doc, 8);
  rows.forEach((row, i) => {
    const y = page.y + i * (barH + 2.2);
    const value = row.values[main.key] ?? 0;
    ink(doc, INK);
    doc.text(clip(doc, row.label, labelW - 3), MARGIN, y + 3.4);
    fill(doc, [238, 242, 248]);
    doc.rect(MARGIN + labelW, y, barW, barH, "F");
    fill(doc, i === 0 ? ACCENT : [111, 145, 207]);
    doc.rect(
      MARGIN + labelW,
      y,
      Math.max(0.6, (Math.abs(value) / max) * barW),
      barH,
      "F"
    );
    ink(doc, MUTED);
    doc.text(formatShort(value, main.format), page.width - MARGIN, y + 3.4, {
      align: "right",
    });
  });
  page.y += rows.length * (barH + 2.2) + 6;
}

function drawColumns(page: Page, report: ReportResult) {
  const { doc } = page;
  const main = report.measures[0] as ReportColumn;
  const rows = chartRows(report, true);
  const chartH = 42;
  const max = Math.max(
    1,
    ...rows.map((r) => Math.abs(r.values[main.key] ?? 0))
  );
  const areaW = page.width - MARGIN * 2;
  const slot = areaW / Math.max(rows.length, 1);
  const bar = Math.min(12, slot * 0.66);
  const base = page.y + chartH;
  stroke(doc, LINE);
  doc.line(MARGIN, base, page.width - MARGIN, base);
  const labelEvery = Math.ceil(rows.length / 12);
  rows.forEach((row, i) => {
    const value = row.values[main.key] ?? 0;
    const h = Math.max(0.5, (Math.abs(value) / max) * (chartH - 8));
    const x = MARGIN + i * slot + (slot - bar) / 2;
    fill(doc, i === rows.length - 1 ? ACCENT : [111, 145, 207]);
    doc.rect(x, base - h, bar, h, "F");
    font(doc, 6.5);
    if (rows.length <= 14) {
      ink(doc, INK);
      doc.text(formatShort(value, main.format), x + bar / 2, base - h - 1.5, {
        align: "center",
      });
    }
    if (i % labelEvery === 0) {
      ink(doc, MUTED);
      doc.text(
        clip(doc, row.label, slot * labelEvery - 1),
        x + bar / 2,
        base + 4,
        {
          align: "center",
        }
      );
    }
  });
  page.y = base + 10;
}

function drawChart(page: Page, report: ReportResult) {
  const main = report.measures[0];
  if (!(main && report.groupLabel && report.rows.length > 1)) {
    return;
  }
  const byDate = report.groupLabel.toLowerCase().includes("fecha");
  ensureSpace(page, byDate ? 60 : 80);
  sectionTitle(
    page,
    byDate
      ? `${main.label} por ${report.groupLabel.toLowerCase()}`
      : `${main.label}: los ${Math.min(CHART_BARS, report.rows.length)} principales por ${report.groupLabel.toLowerCase()}`
  );
  if (byDate) {
    drawColumns(page, report);
  } else {
    drawBars(page, report);
  }
}

/* ============ Conclusiones de RHINO ============ */

function drawInsight(page: Page, insight: string | null) {
  if (!insight) {
    return;
  }
  const { doc } = page;
  const w = page.width - MARGIN * 2;
  font(doc, 8.8);
  const clean = insight.replace(/\*\*/g, "").replace(/^#+\s*/gm, "");
  const lines = doc.splitTextToSize(clean, w - 10) as string[];
  const h = lines.length * 4 + 12;
  ensureSpace(page, Math.min(h, 120));
  fill(doc, [238, 243, 252]);
  stroke(doc, ACCENT_SOFT);
  doc.roundedRect(MARGIN, page.y, w, h, 2, 2, "FD");
  font(doc, 9, true);
  ink(doc, ACCENT);
  doc.text("Conclusiones de RHINO", MARGIN + 5, page.y + 6.5);
  font(doc, 8.8);
  ink(doc, INK);
  let y = page.y + 11.5;
  for (const line of lines) {
    if (ensureSpace({ ...page, y }, 4)) {
      y = MARGIN;
    }
    doc.text(line, MARGIN + 5, y);
    y += 4;
  }
  page.y = y + 6;
}

/* ============ Tabla ============ */

function measureColumns(report: ReportResult): Column[] {
  const cols: Column[] = [];
  const main = report.measures[0];
  for (const m of report.measures) {
    cols.push({
      header: m.label,
      width: 1,
      align: "right",
      value: (r) => formatValue(r.values[m.key] ?? 0, m.format),
      total: formatValue(report.totals[m.key] ?? 0, m.format),
    });
  }
  if (main?.additive && report.groupLabel) {
    const total = report.totals[main.key] ?? 0;
    cols.push({
      header: "% del total",
      width: 0.7,
      align: "right",
      value: (r) =>
        total
          ? `${((100 * (r.values[main.key] ?? 0)) / total).toFixed(1).replace(".", ",")}%`
          : "—",
      total: "100%",
    });
  }
  if (main && report.previousByKey) {
    const prev = report.previousByKey;
    cols.push({
      header: "vs. anterior",
      width: 0.8,
      align: "right",
      value: (r) =>
        formatDelta(delta(r.values[main.key] ?? 0, prev[r.key]?.[main.key])),
      total: formatDelta(changeOf(report, main)),
      tone: (r) =>
        toneOf(
          delta(r.values[main.key] ?? 0, prev[r.key]?.[main.key]),
          main.label
        ),
    });
  }
  return cols;
}

function seriesColumns(report: ReportResult): Column[] {
  const main = report.measures[0];
  if (!main || report.series.length > MAX_SERIES) {
    return [];
  }
  return report.series.map((s) => ({
    header: s,
    width: 0.9,
    align: "right" as const,
    value: (r) => formatValue(r.split?.[s] ?? 0, main.format),
    total: formatValue(
      report.rows.reduce((sum, r) => sum + (r.split?.[s] ?? 0), 0),
      main.format
    ),
  }));
}

function tableColumns(report: ReportResult, width: number): Column[] {
  const label: Column = {
    header: report.groupLabel ?? "Total",
    width: 2.2,
    align: "left",
    value: (r) => r.label,
    total: "Total",
  };
  const cols = [label, ...measureColumns(report), ...seriesColumns(report)];
  const units = cols.reduce((s, c) => s + c.width, 0);
  return cols.map((c) => ({ ...c, width: (c.width / units) * width }));
}

function drawTableHead(page: Page, cols: Column[]) {
  const { doc } = page;
  fill(doc, INK);
  doc.rect(MARGIN, page.y, page.width - MARGIN * 2, ROW_H + 0.8, "F");
  font(doc, 7.6, true);
  ink(doc, WHITE);
  let x = MARGIN;
  for (const c of cols) {
    const text = clip(doc, c.header, c.width - 3);
    const tx = c.align === "right" ? x + c.width - 2 : x + 2;
    doc.text(text, tx, page.y + 4.7, { align: c.align });
    x += c.width;
  }
  page.y += ROW_H + 0.8;
}

function drawRow(
  page: Page,
  cols: Column[],
  cells: { text: (c: Column) => string; bold: boolean; shade: Rgb | null },
  row?: ReportResult["rows"][number]
) {
  const { doc } = page;
  if (cells.shade) {
    fill(doc, cells.shade);
    doc.rect(MARGIN, page.y, page.width - MARGIN * 2, ROW_H, "F");
  }
  font(doc, 8, cells.bold);
  let x = MARGIN;
  for (const c of cols) {
    const tone = row && c.tone ? c.tone(row) : null;
    ink(doc, tone ?? INK);
    const text = clip(doc, cells.text(c), c.width - 3);
    const tx = c.align === "right" ? x + c.width - 2 : x + 2;
    doc.text(text, tx, page.y + 4.4, { align: c.align });
    x += c.width;
  }
  page.y += ROW_H;
}

function drawTable(page: Page, report: ReportResult) {
  const width = page.width - MARGIN * 2;
  const cols = tableColumns(report, width);
  ensureSpace(page, 30);
  sectionTitle(
    page,
    report.groupLabel
      ? `Detalle por ${report.groupLabel.toLowerCase()}`
      : "Detalle"
  );
  drawTableHead(page, cols);
  report.rows.forEach((row, i) => {
    if (ensureSpace(page, ROW_H)) {
      drawTableHead(page, cols);
    }
    drawRow(
      page,
      cols,
      {
        text: (c) => c.value(row),
        bold: false,
        shade: i % 2 ? ZEBRA : null,
      },
      row
    );
  });
  if (report.groupLabel && report.rows.length > 1) {
    ensureSpace(page, ROW_H + 1);
    fill(page.doc, ACCENT_SOFT);
    page.doc.rect(MARGIN, page.y, width, ROW_H, "F");
    drawRow(page, cols, { text: (c) => c.total, bold: true, shade: null });
  }
  stroke(page.doc, LINE);
  page.doc.line(MARGIN, page.y, page.width - MARGIN, page.y);
  page.y += 6;
}

/* ============ Pie ============ */

function drawNotes(page: Page, report: ReportResult) {
  if (!report.notes.length) {
    return;
  }
  font(page.doc, 7.5);
  ink(page.doc, MUTED);
  for (const note of report.notes) {
    const lines = page.doc.splitTextToSize(
      note,
      page.width - MARGIN * 2
    ) as string[];
    ensureSpace(page, lines.length * 3.5);
    page.doc.text(lines, MARGIN, page.y);
    page.y += lines.length * 3.5 + 1;
  }
}

function drawFooters(page: Page, title: string) {
  const { doc, width, height } = page;
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    stroke(doc, LINE);
    doc.line(MARGIN, height - FOOTER, width - MARGIN, height - FOOTER);
    font(doc, 7);
    ink(doc, MUTED);
    doc.text(
      clip(doc, `RhinosApp  ·  ${title}`, width - 60),
      MARGIN,
      height - FOOTER + 5
    );
    doc.text(`Página ${i} de ${total}`, width - MARGIN, height - FOOTER + 5, {
      align: "right",
    });
  }
}

function fileName(title: string): string {
  const safe = title
    .normalize("NFD")
    .replace(ACCENTS, "")
    .replace(NOT_ALNUM, "-")
    .replace(EDGE_DASHES, "")
    .toLowerCase();
  return `${safe || "reporte"}.pdf`;
}

/** Arma el PDF del reporte y lo descarga. */
export async function downloadPdf(
  report: ReportResult,
  options: PdfOptions
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const wide =
    report.measures.length + Math.min(report.series.length, MAX_SERIES) > 4;
  const doc = new jsPDF({
    orientation: wide ? "landscape" : "portrait",
    unit: "mm",
    format: "a4",
  });
  const page: Page = {
    doc,
    width: doc.internal.pageSize.getWidth(),
    height: doc.internal.pageSize.getHeight(),
    y: MARGIN,
  };
  doc.setProperties({ title: report.title, creator: "RhinosApp" });
  drawHeader(page, report, options);
  drawKpis(page, report);
  drawChart(page, report);
  drawInsight(page, options.insight);
  drawTable(page, report);
  drawNotes(page, report);
  drawFooters(page, report.title);
  if (options.print) {
    doc.autoPrint();
    window.open(doc.output("bloburl"), "_blank");
    return;
  }
  doc.save(fileName(report.title));
}
