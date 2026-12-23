import "server-only";

import type { getKardexReport } from "./kardex.service";

type KardexExportReport = Awaited<ReturnType<typeof getKardexReport>>;
type ExportCell = string | number | null;

const quantityFormat = new Intl.NumberFormat("es-AR", {
  maximumFractionDigits: 6,
});
const moneyFormat = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 2,
});

function amount(value: number | null): string {
  return value === null ? "Sin costo" : moneyFormat.format(value);
}

function quantity(value: number): string {
  return quantityFormat.format(value);
}

function exportRows(
  report: KardexExportReport,
  warehouseId: string | null
): ExportCell[][] {
  const warehouseName = (id: string) =>
    report.warehouses.find((warehouse) => warehouse.id === id)?.name ??
    "Depósito";
  const lotName = (id: string) =>
    report.lots.find((lot) => lot.id === id)?.name ?? id;
  const rows: ExportCell[][] = [
    ["Kardex", report.product.name],
    ["Código", report.product.sku ?? ""],
    ["Método oficial", report.method],
    ["Saldo inicial", report.opening.quantity, report.opening.value],
    [
      "Entradas",
      report.totals.quantityIn,
      report.incomplete ? null : report.totals.valueIn,
    ],
    [
      "Salidas",
      report.totals.quantityOut,
      report.incomplete ? null : report.totals.valueOut,
    ],
    ["Saldo final", report.ending.quantity, report.ending.value],
    ...(report.incomplete
      ? [
          [
            "Aviso",
            "Hay movimientos sin costo verificable; la valorización está incompleta.",
          ] as ExportCell[],
        ]
      : []),
    [],
    [
      "Fecha",
      "Movimiento",
      "Depósito",
      "Lote",
      "Entrada",
      "Salida",
      "Costo/u",
      "Saldo",
      "Valor saldo",
      "Fuente",
    ],
  ];
  for (const row of report.rows) {
    let balanceValue: number | null = null;
    if (!report.incomplete) {
      balanceValue = warehouseId ? row.warehouseBalanceValue : row.balanceValue;
    }
    rows.push([
      new Date(row.date).toLocaleString("es-AR", {
        timeZone: "America/Argentina/Buenos_Aires",
      }),
      [row.kind, row.document].filter(Boolean).join(" · "),
      warehouseName(row.warehouseId),
      lotName(row.lotId),
      row.quantityIn,
      row.quantityOut,
      row.costSource === "SIN_COSTO" ? null : row.unitCost,
      warehouseId ? row.warehouseBalanceQuantity : row.balanceQuantity,
      balanceValue,
      row.costSource,
    ]);
  }
  return rows;
}

export async function buildKardexExcel(
  report: KardexExportReport,
  warehouseId: string | null
): Promise<Uint8Array> {
  const imported = await import("xlsx");
  const XLSX = imported.default ?? imported;
  const worksheet = XLSX.utils.aoa_to_sheet(
    exportRows(report, warehouseId) as (string | number | null)[][]
  );
  worksheet["!cols"] = [
    { wch: 22 },
    { wch: 42 },
    { wch: 24 },
    { wch: 24 },
    { wch: 13 },
    { wch: 13 },
    { wch: 16 },
    { wch: 14 },
    { wch: 18 },
    { wch: 18 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Kardex");
  return new Uint8Array(
    XLSX.write(workbook, { bookType: "xlsx", type: "array" })
  );
}

export async function buildKardexPdf(
  report: KardexExportReport,
  warehouseId: string | null,
  period: { from: string; to: string }
): Promise<Uint8Array> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 8;
  const tableWidths = [22, 49, 25, 27, 17, 17, 23, 18, 27, 24];
  const headers = [
    "Fecha",
    "Movimiento",
    "Depósito",
    "Lote",
    "Entrada",
    "Salida",
    "Costo/u",
    "Saldo",
    "Valor saldo",
    "Fuente",
  ];
  const data = report.rows.map((row) => [
    new Date(row.date).toLocaleString("es-AR", {
      timeZone: "America/Argentina/Buenos_Aires",
    }),
    [row.kind, row.document].filter(Boolean).join(" · "),
    report.warehouses.find((warehouse) => warehouse.id === row.warehouseId)
      ?.name ?? "Depósito",
    report.lots.find((lot) => lot.id === row.lotId)?.name ?? row.lotId,
    quantity(row.quantityIn),
    quantity(row.quantityOut),
    row.costSource === "SIN_COSTO" ? "—" : amount(row.unitCost),
    quantity(warehouseId ? row.warehouseBalanceQuantity : row.balanceQuantity),
    report.incomplete
      ? "—"
      : amount(warehouseId ? row.warehouseBalanceValue : row.balanceValue),
    row.costSource,
  ]);
  const drawTableHeader = (startY: number) => {
    doc.setFillColor(238, 242, 247);
    doc.rect(margin, startY, width - margin * 2, 7, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    let x = margin + 1;
    headers.forEach((header, index) => {
      doc.text(header, x, startY + 4.7);
      x += tableWidths[index];
    });
    return startY + 9;
  };
  const drawPageTop = () => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text("Kardex", margin, 12);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(report.product.name, margin, 18);
    const selectedWarehouse = warehouseId
      ? report.warehouses.find((warehouse) => warehouse.id === warehouseId)
          ?.name
      : "Todos los depósitos accesibles";
    doc.text(
      `${period.from} a ${period.to} · ${selectedWarehouse ?? "Depósito"} · Método ${report.method}`,
      margin,
      23
    );
    doc.setFontSize(7);
    const summary = doc.splitTextToSize(
      `Inicial ${quantity(report.opening.quantity)} · ${amount(report.opening.value)}   ` +
        `Entradas ${quantity(report.totals.quantityIn)} · ${amount(report.incomplete ? null : report.totals.valueIn)}   ` +
        `Salidas ${quantity(report.totals.quantityOut)} · ${amount(report.incomplete ? null : report.totals.valueOut)}   ` +
        `Final ${quantity(report.ending.quantity)} · ${amount(report.ending.value)}`,
      width - margin * 2
    );
    doc.text(summary, margin, 28);
    let tableTop = 28 + summary.length * 3.5;
    if (report.incomplete) {
      doc.setFontSize(6.5);
      doc.text(
        "Valorización incompleta: hay movimientos sin costo verificable.",
        margin,
        tableTop
      );
      tableTop += 4;
    }
    return drawTableHeader(tableTop + 2);
  };

  let y = drawPageTop();
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.2);
  for (let index = 0; index < data.length; index += 1) {
    const cells = data[index];
    const wrapped = cells.map((cell, column) =>
      doc.splitTextToSize(cell, tableWidths[column] - 2).slice(0, 2)
    );
    const rowHeight = Math.max(
      6,
      ...wrapped.map((lines) => lines.length * 3 + 1)
    );
    if (y + rowHeight > height - margin) {
      doc.addPage();
      y = drawPageTop();
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.2);
    }
    if (index % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y - 1, width - margin * 2, rowHeight, "F");
    }
    let x = margin + 1;
    wrapped.forEach((lines, column) => {
      doc.text(lines, x, y + 2.5);
      x += tableWidths[column];
    });
    y += rowHeight;
  }
  return new Uint8Array(doc.output("arraybuffer"));
}
