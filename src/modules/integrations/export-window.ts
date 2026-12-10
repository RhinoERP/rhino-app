// Fechas de inicio configuradas por proveedor en el servidor; sin fecha no hay exportación.
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function exportStart(provider: "MOET" | "MOLINOS" | "PERNOD"): string {
  const date = process.env[`${provider}_EXPORT_START_DATE`];
  const parsed =
    date && ISO_DATE.test(date) ? Date.parse(`${date}T12:00:00Z`) : Number.NaN;
  if (
    !date ||
    Number.isNaN(parsed) ||
    new Date(parsed).toISOString().slice(0, 10) !== date
  ) {
    throw new Error(
      `Falta una fecha de inicio válida para ${provider}_EXPORT_START_DATE`
    );
  }
  return date;
}

export function assertExportWindow(
  provider: "MOET" | "MOLINOS" | "PERNOD",
  firstReportedDate: string
) {
  const start = exportStart(provider);
  if (firstReportedDate < start) {
    throw new Error(
      `No se pueden consultar ni enviar datos anteriores al inicio autorizado de ${provider} (${start})`
    );
  }
}
