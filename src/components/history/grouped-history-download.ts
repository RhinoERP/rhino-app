import {
  groupedExportContent,
  type HistoryGroupDocument,
  type HistoryKind,
} from "@/modules/history/grouped-history";

export async function downloadGroupedDocuments(
  kind: HistoryKind,
  documents: HistoryGroupDocument[],
  fileNameBase: string,
  format: "csv" | "xlsx"
) {
  const { headers, rows } = groupedExportContent(kind, documents);
  const module = await import("xlsx");
  const XLSX = module.default ?? module;
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  sheet["!cols"] = headers.map((header, index) => ({
    wch: Math.min(
      55,
      rows.reduce(
        (max, row) => Math.max(max, String(row[index] ?? "").length),
        header.length
      ) + 2
    ),
  }));
  let blob: Blob;
  if (format === "csv") {
    blob = new Blob(["\uFEFF", XLSX.utils.sheet_to_csv(sheet)], {
      type: "text/csv;charset=utf-8;",
    });
  } else {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Comprobantes");
    blob = new Blob(
      [XLSX.write(workbook, { type: "array", bookType: "xlsx" })],
      {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }
    );
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${fileNameBase}.${format}`;
  link.click();
  URL.revokeObjectURL(url);
}
