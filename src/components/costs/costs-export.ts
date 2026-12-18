import type { jsPDF as JsPdf } from "jspdf";

/* Descargas de Costos: Excel (una hoja por tabla) y PDF en vectores. */

export type ExportTable = {
  name: string;
  head: string[];
  rows: (string | number | null)[][];
  /** Formato de Excel por columna (ej. '"$" #,##0'). */
  formats?: Record<number, string>;
  /** Anchos relativos para el PDF. */
  widths?: number[];
};

export type ExportDoc = {
  title: string;
  subtitle: string;
  orgName: string;
  tiles: [string, string][];
  tables: ExportTable[];
  file: string;
};

export const MONEY_FMT = '"$" #,##0';
export const MONEY2_FMT = '"$" #,##0.00';
export const NUM_FMT = "#,##0.##";
export const PCT_FMT = "0.0%";

const NOT_ALNUM = /[^a-z0-9]+/gi;
const fileName = (name: string) => name.replace(NOT_ALNUM, "-").toLowerCase();

export async function downloadExcel(doc: ExportDoc): Promise<void> {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  for (const t of doc.tables) {
    const rows = [
      [`${doc.title} · ${doc.orgName}`],
      [doc.subtitle],
      [],
      t.head,
      ...t.rows,
    ];
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    const first = 4;
    for (const [col, fmt] of Object.entries(t.formats ?? {})) {
      for (let r = first; r < rows.length; r++) {
        const cell = sheet[XLSX.utils.encode_cell({ r, c: Number(col) })];
        if (cell && typeof cell.v === "number") {
          cell.z = fmt;
        }
      }
    }
    sheet["!cols"] = t.head.map((_, i) => ({ wch: i === 0 ? 34 : 16 }));
    sheet["!autofilter"] = {
      ref: XLSX.utils.encode_range({
        s: { r: 3, c: 0 },
        e: { r: rows.length - 1, c: t.head.length - 1 },
      }),
    };
    XLSX.utils.book_append_sheet(book, sheet, t.name.slice(0, 31));
  }
  XLSX.writeFile(book, `${fileName(doc.file)}.xlsx`);
}

type Rgb = [number, number, number];
const INK: Rgb = [23, 35, 59];
const MUTED: Rgb = [100, 116, 139];
const ACCENT: Rgb = [42, 88, 170];
const ZEBRA: Rgb = [247, 249, 252];
const BAD: Rgb = [184, 61, 42];
const M = 12;

type Page = { doc: JsPdf; y: number; w: number; h: number };

function paint(doc: JsPdf, c: Rgb, kind: "text" | "fill") {
  if (kind === "text") {
    doc.setTextColor(c[0], c[1], c[2]);
  } else {
    doc.setFillColor(c[0], c[1], c[2]);
  }
}

function header(p: Page, d: ExportDoc) {
  const doc = p.doc;
  paint(doc, INK, "fill");
  doc.rect(0, 0, p.w, 28, "F");
  paint(doc, ACCENT, "fill");
  doc.rect(0, 28, p.w, 1.2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  paint(doc, [168, 186, 214], "text");
  doc.text(`RHINOSAPP  ·  ${d.orgName.toUpperCase()}`, M, 9);
  doc.setFontSize(16);
  paint(doc, [255, 255, 255], "text");
  doc.text(d.title, M, 18);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  paint(doc, [203, 213, 230], "text");
  doc.text(d.subtitle, M, 24.5);
  p.y = 37;
}

function tiles(p: Page, items: [string, string][]) {
  if (!items.length) {
    return;
  }
  const perRow = Math.min(items.length, 5);
  const w = (p.w - M * 2 - (perRow - 1) * 3) / perRow;
  items.forEach(([label, value], i) => {
    const x = M + (i % perRow) * (w + 3);
    const y = p.y + Math.floor(i / perRow) * 18;
    paint(p.doc, ZEBRA, "fill");
    p.doc.roundedRect(x, y, w, 15, 2, 2, "F");
    p.doc.setFont("helvetica", "normal");
    p.doc.setFontSize(7);
    paint(p.doc, MUTED, "text");
    p.doc.text(label.toUpperCase(), x + 3, y + 5);
    p.doc.setFont("helvetica", "bold");
    p.doc.setFontSize(11);
    paint(p.doc, INK, "text");
    p.doc.text(value, x + 3, y + 11.5);
  });
  p.y += Math.ceil(items.length / perRow) * 18 + 4;
}

function cellText(v: string | number | null): string {
  if (v === null) {
    return "—";
  }
  return typeof v === "number"
    ? v.toLocaleString("es-AR", { maximumFractionDigits: 2 })
    : v;
}

function drawHead(p: Page, head: string[], cols: number[]) {
  const doc = p.doc;
  paint(doc, INK, "fill");
  doc.rect(M, p.y, p.w - M * 2, 6.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  paint(doc, [255, 255, 255], "text");
  let x = M;
  head.forEach((h, i) => {
    doc.text(h, i === 0 ? x + 2 : x + cols[i] - 2, p.y + 4.4, {
      align: i === 0 ? "left" : "right",
    });
    x += cols[i];
  });
  p.y += 6.5;
}

function table(p: Page, t: ExportTable) {
  const doc = p.doc;
  if (p.y + 20 > p.h - 12) {
    doc.addPage();
    p.y = M;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  paint(doc, INK, "text");
  doc.text(t.name, M, p.y);
  p.y += 4;
  const widths = t.widths ?? t.head.map((_, i) => (i === 0 ? 3 : 1));
  const total = widths.reduce((a, b) => a + b, 0);
  const cols = widths.map((w) => (w / total) * (p.w - M * 2));
  drawHead(p, t.head, cols);
  t.rows.forEach((row, ri) => {
    if (p.y + 6 > p.h - 12) {
      doc.addPage();
      p.y = M;
      drawHead(p, t.head, cols);
    }
    if (ri % 2) {
      paint(doc, ZEBRA, "fill");
      doc.rect(M, p.y, p.w - M * 2, 5.6, "F");
    }
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    let x = M;
    row.forEach((cell, i) => {
      const text = cellText(cell);
      paint(doc, text.startsWith("-") ? BAD : INK, "text");
      const fit = doc.splitTextToSize(text, cols[i] - 3)[0] ?? "";
      doc.text(fit, i === 0 ? x + 2 : x + cols[i] - 2, p.y + 4, {
        align: i === 0 ? "left" : "right",
      });
      x += cols[i];
    });
    p.y += 5.6;
  });
  p.y += 6;
}

export async function downloadPdf(d: ExportDoc): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const p: Page = {
    doc,
    y: M,
    w: doc.internal.pageSize.getWidth(),
    h: doc.internal.pageSize.getHeight(),
  };
  header(p, d);
  tiles(p, d.tiles);
  for (const t of d.tables) {
    table(p, t);
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    paint(doc, MUTED, "text");
    doc.text(`${d.title} · página ${i} de ${pages}`, p.w - M, p.h - 6, {
      align: "right",
    });
  }
  doc.save(`${fileName(d.file)}.pdf`);
}
