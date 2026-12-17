import type { jsPDF as JsPdf } from "jspdf";
import { WEEKDAY_LABELS } from "@/modules/pos-reports/pos-reports";
import type { PosReport } from "@/modules/pos-reports/pos-reports.service";

/* Descargas de los reportes del local: Excel con una hoja por tema y PDF. */

const MONEY_FMT = '"$" #,##0';
const PCT_FMT = '0.0"%"';
const NOT_ALNUM = /[^a-z0-9]+/gi;

const fileBase = (r: PosReport) =>
  `reportes-local-${r.range.from}-a-${r.range.to}`.replace(NOT_ALNUM, "-");

type Sheet = {
  name: string;
  rows: (string | number | null)[][];
  formats?: Record<number, string>;
};

function sheets(r: PosReport): Sheet[] {
  const k = r.kpis;
  return [
    {
      name: "Resumen",
      rows: [
        [`Reportes del local · ${r.orgName}`],
        [`Del ${r.range.from} al ${r.range.to}`],
        [],
        ["Indicador", "Período", "Período anterior", "Año anterior"],
        ["Vendido", k.total, r.previousKpis.total, r.lastYearKpis.total],
        ["Neto sin impuestos", k.net, r.previousKpis.net, r.lastYearKpis.net],
        ["Tickets", k.tickets, r.previousKpis.tickets, r.lastYearKpis.tickets],
        [
          "Ticket promedio",
          k.avgTicket,
          r.previousKpis.avgTicket,
          r.lastYearKpis.avgTicket,
        ],
        ["Unidades", k.units, r.previousKpis.units, r.lastYearKpis.units],
        [
          "Margen bruto %",
          k.marginPct,
          r.previousKpis.marginPct,
          r.lastYearKpis.marginPct,
        ],
        [
          "Descuentos",
          k.discounts,
          r.previousKpis.discounts,
          r.lastYearKpis.discounts,
        ],
        [
          "Devoluciones",
          k.returnsAmount,
          r.previousKpis.returnsAmount,
          r.lastYearKpis.returnsAmount,
        ],
        [
          "Anulados",
          k.voidedAmount,
          r.previousKpis.voidedAmount,
          r.lastYearKpis.voidedAmount,
        ],
        ["Faltantes de caja", r.cash.shortage, null, null],
      ],
    },
    {
      name: "Productos",
      rows: [
        [
          "Producto",
          "Familia",
          "Cantidad",
          "Neto vendido",
          "% de la venta",
          "Margen %",
        ],
        ...r.products.products.map((p) => [
          p.name,
          p.category,
          p.quantity,
          p.net,
          p.share,
          p.marginPct,
        ]),
      ],
      formats: { 3: MONEY_FMT, 4: PCT_FMT, 5: PCT_FMT },
    },
    {
      name: "Familias",
      rows: [
        ["Familia", "Cantidad", "Neto vendido", "% de la venta", "Margen %"],
        ...r.products.categories.map((c) => [
          c.name,
          c.quantity,
          c.net,
          c.share,
          c.marginPct,
        ]),
      ],
      formats: { 2: MONEY_FMT, 3: PCT_FMT, 4: PCT_FMT },
    },
    {
      name: "Por día",
      rows: [
        ["Día", "Vendido", "Tickets"],
        ...r.time.byDay.map((d) => [d.day, d.total, d.tickets]),
      ],
      formats: { 1: MONEY_FMT },
    },
    {
      name: "Día y hora",
      rows: [
        ["Día", ...Array.from({ length: 24 }, (_, h) => `${h} h`)],
        ...r.time.heat.map((row, d) => [
          WEEKDAY_LABELS[d] ?? "",
          ...row.map((c) => c.total),
        ]),
      ],
    },
    {
      name: "Pagos y cajeros",
      rows: [
        ["Medio de pago", "Importe", "Cobros", "%"],
        ...r.payments.map((p) => [p.name, p.amount, p.count, p.share]),
        [],
        ["Cajero", "Vendido", "Tickets", "%"],
        ...r.cashiers.map((p) => [p.name, p.amount, p.count, p.share]),
      ],
    },
    {
      name: "Caja",
      rows: [
        [
          "Apertura",
          "Cierre",
          "Caja",
          "Cajero",
          "Esperado",
          "Contado",
          "Diferencia",
        ],
        ...r.cash.closings.map((c) => [
          c.openedAt,
          c.closedAt ?? "Abierta",
          c.register,
          c.cashier,
          c.expected,
          c.real,
          c.difference,
        ]),
      ],
      formats: { 4: MONEY_FMT, 5: MONEY_FMT, 6: MONEY_FMT },
    },
    {
      name: "Alertas",
      rows: [
        ["Nivel", "Alerta", "Detalle", "Ejemplos"],
        ...r.alerts.map((a) => [
          a.level,
          a.title,
          a.detail,
          a.items.join(" · "),
        ]),
      ],
    },
  ];
}

export async function downloadPosExcel(report: PosReport): Promise<void> {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  for (const s of sheets(report)) {
    const sheet = XLSX.utils.aoa_to_sheet(s.rows);
    for (const [col, fmt] of Object.entries(s.formats ?? {})) {
      for (let r = 1; r < s.rows.length; r++) {
        const cell = sheet[XLSX.utils.encode_cell({ r, c: Number(col) })];
        if (cell && typeof cell.v === "number") {
          cell.z = fmt;
        }
      }
    }
    sheet["!cols"] = (s.rows[0] ?? []).map((_, i) => ({
      wch: i === 0 ? 32 : 16,
    }));
    XLSX.utils.book_append_sheet(book, sheet, s.name);
  }
  XLSX.writeFile(book, `${fileBase(report)}.xlsx`);
}

/* ============ PDF ============ */

type Rgb = [number, number, number];
const INK: Rgb = [23, 35, 59];
const MUTED: Rgb = [100, 116, 139];
const ACCENT: Rgb = [42, 88, 170];
const ZEBRA: Rgb = [247, 249, 252];
const BAD: Rgb = [184, 61, 42];
const M = 14;

const money = (n: number | null) =>
  n === null
    ? "—"
    : new Intl.NumberFormat("es-AR", {
        style: "currency",
        currency: "ARS",
        maximumFractionDigits: 0,
      }).format(n);
const pct = (n: number | null) =>
  n === null ? "—" : `${n.toFixed(1).replace(".", ",")}%`;

type Page = { doc: JsPdf; y: number; w: number; h: number };

function color(doc: JsPdf, c: Rgb, kind: "text" | "fill") {
  if (kind === "text") {
    doc.setTextColor(c[0], c[1], c[2]);
  } else {
    doc.setFillColor(c[0], c[1], c[2]);
  }
}

function room(p: Page, need: number) {
  if (p.y + need > p.h - 16) {
    p.doc.addPage();
    p.y = M;
  }
}

function title(p: Page, text: string) {
  room(p, 14);
  p.doc.setFont("helvetica", "bold");
  p.doc.setFontSize(11);
  color(p.doc, INK, "text");
  p.doc.text(text, M, p.y);
  p.y += 5;
}

function table(p: Page, head: string[], rows: string[][], widths: number[]) {
  const doc = p.doc;
  const total = widths.reduce((a, b) => a + b, 0);
  const cols = widths.map((w) => (w / total) * (p.w - M * 2));
  const drawHead = () => {
    color(doc, INK, "fill");
    doc.rect(M, p.y, p.w - M * 2, 6.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    color(doc, [255, 255, 255], "text");
    let x = M;
    head.forEach((h, i) => {
      doc.text(h, i === 0 ? x + 2 : x + cols[i] - 2, p.y + 4.4, {
        align: i === 0 ? "left" : "right",
      });
      x += cols[i];
    });
    p.y += 6.5;
  };
  drawHead();
  rows.forEach((row, ri) => {
    if (p.y + 6 > p.h - 16) {
      doc.addPage();
      p.y = M;
      drawHead();
    }
    if (ri % 2) {
      color(doc, ZEBRA, "fill");
      doc.rect(M, p.y, p.w - M * 2, 6, "F");
    }
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    let x = M;
    row.forEach((cell, i) => {
      color(doc, cell.startsWith("-") ? BAD : INK, "text");
      const text = doc.splitTextToSize(cell, cols[i] - 3)[0] ?? "";
      doc.text(text, i === 0 ? x + 2 : x + cols[i] - 2, p.y + 4.2, {
        align: i === 0 ? "left" : "right",
      });
      x += cols[i];
    });
    p.y += 6;
  });
  p.y += 6;
}

function header(p: Page, r: PosReport) {
  const doc = p.doc;
  color(doc, INK, "fill");
  doc.rect(0, 0, p.w, 30, "F");
  color(doc, ACCENT, "fill");
  doc.rect(0, 30, p.w, 1.2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  color(doc, [168, 186, 214], "text");
  doc.text(`RHINOSAPP  ·  ${r.orgName.toUpperCase()}`, M, 9);
  doc.setFontSize(17);
  color(doc, [255, 255, 255], "text");
  doc.text("Reportes del local", M, 19);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  color(doc, [203, 213, 230], "text");
  doc.text(
    `Del ${r.range.from} al ${r.range.to} · comparado con ${r.previous.from} a ${r.previous.to}`,
    M,
    26
  );
  p.y = 40;
}

function kpiGrid(p: Page, r: PosReport) {
  const k = r.kpis;
  const items: [string, string][] = [
    ["Vendido", money(k.total)],
    ["Tickets", String(k.tickets)],
    ["Ticket promedio", money(k.avgTicket)],
    ["Margen bruto", pct(k.marginPct)],
    ["Descuentos", money(k.discounts)],
    ["Devoluciones", money(k.returnsAmount)],
    ["Anulados", money(k.voidedAmount)],
    ["Faltantes de caja", money(r.cash.shortage)],
  ];
  const w = (p.w - M * 2 - 9) / 4;
  items.forEach(([label, value], i) => {
    const x = M + (i % 4) * (w + 3);
    const y = p.y + Math.floor(i / 4) * 19;
    color(p.doc, ZEBRA, "fill");
    p.doc.roundedRect(x, y, w, 16, 2, 2, "F");
    p.doc.setFont("helvetica", "normal");
    p.doc.setFontSize(7.5);
    color(p.doc, MUTED, "text");
    p.doc.text(label.toUpperCase(), x + 3, y + 5.5);
    p.doc.setFont("helvetica", "bold");
    p.doc.setFontSize(12);
    color(p.doc, INK, "text");
    p.doc.text(value, x + 3, y + 12.5);
  });
  p.y += 2 * 19 + 4;
}

export async function downloadPosPdf(
  report: PosReport,
  insight: string | null
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const p: Page = {
    doc,
    y: M,
    w: doc.internal.pageSize.getWidth(),
    h: doc.internal.pageSize.getHeight(),
  };
  header(p, report);
  kpiGrid(p, report);
  if (insight) {
    title(p, "Conclusiones de RHINO");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.8);
    color(doc, INK, "text");
    const lines = doc.splitTextToSize(
      insight.replace(/\*\*/g, ""),
      p.w - M * 2
    ) as string[];
    for (const line of lines) {
      room(p, 4);
      doc.text(line, M, p.y);
      p.y += 4;
    }
    p.y += 4;
  }
  if (report.alerts.length) {
    title(p, "Alertas");
    table(
      p,
      ["Alerta", "Detalle"],
      report.alerts.map((a) => [a.title, a.items.slice(0, 3).join(", ")]),
      [3, 2]
    );
  }
  title(
    p,
    `Productos (${report.products.pareto.count} de ${report.products.pareto.of} hacen el 80% de la venta)`
  );
  table(
    p,
    ["Producto", "Cantidad", "Vendido", "% venta", "Margen"],
    report.products.products
      .slice(0, 30)
      .map((x) => [
        x.name,
        String(x.quantity),
        money(x.net),
        pct(x.share),
        pct(x.marginPct),
      ]),
    [4, 1, 1.5, 1, 1]
  );
  title(p, "Familias");
  table(
    p,
    ["Familia", "Cantidad", "Vendido", "% venta", "Margen"],
    report.products.categories.map((x) => [
      x.name,
      String(x.quantity),
      money(x.net),
      pct(x.share),
      pct(x.marginPct),
    ]),
    [4, 1, 1.5, 1, 1]
  );
  title(p, "Medios de pago y cajeros");
  table(
    p,
    ["Nombre", "Importe", "Cantidad", "%"],
    [...report.payments, ...report.cashiers].map((x) => [
      x.name,
      money(x.amount),
      String(x.count),
      pct(x.share),
    ]),
    [3, 1.5, 1, 1]
  );
  if (report.cash.closings.length) {
    title(p, "Cierres de caja");
    table(
      p,
      ["Apertura · caja · cajero", "Esperado", "Contado", "Diferencia"],
      report.cash.closings.map((c) => [
        `${c.openedAt.slice(0, 16).replace("T", " ")} · ${c.register} · ${c.cashier}`,
        money(c.expected),
        money(c.real),
        money(c.difference),
      ]),
      [4, 1.3, 1.3, 1.3]
    );
  }
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    color(doc, MUTED, "text");
    doc.text("RhinosApp · Reportes del local", M, p.h - 8);
    doc.text(`Página ${i} de ${total}`, p.w - M, p.h - 8, { align: "right" });
  }
  doc.save(`${fileBase(report)}.pdf`);
}
