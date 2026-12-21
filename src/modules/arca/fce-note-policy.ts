import { ArcaValidationError } from "./errors";

export type FceNoteKind = "credit" | "debit";
export type FceNoteMode = "adjustment" | "cancellation";

type NoteDecision = {
  kind: FceNoteKind;
  registryStatus:
    | "Modificable"
    | "Aceptada"
    | "Rechazada"
    | "CanceladaTotal"
    | "InformadaAgDpto";
  invoiceStatus: string;
  statusAt: string;
  amount: number;
  originalAmount: number;
  balance: number;
};

function assertRejectionIsCancellable(params: NoteDecision): void {
  if (params.invoiceStatus !== "Rechazado" || params.kind !== "credit") {
    throw new ArcaValidationError(
      "La FCE rechazada solo admite una nota de crédito de anulación."
    );
  }
  if (
    Math.round(params.amount * 100) !== Math.round(params.originalAmount * 100)
  ) {
    throw new ArcaValidationError(
      "La nota de crédito que anula una FCE rechazada debe cubrir el importe total de la factura."
    );
  }
  const rejectedAt = new Date(params.statusAt);
  if (Number.isNaN(rejectedAt.getTime())) {
    throw new ArcaValidationError(
      "El Registro FCE no informó una fecha de rechazo válida."
    );
  }
  const month = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
  });
  if (month.format(rejectedAt) !== month.format(new Date())) {
    throw new ArcaValidationError(
      "La FCE rechazada debe anularse hasta el último día del mes del rechazo."
    );
  }
}

export function decideFceNoteMode(params: NoteDecision): FceNoteMode {
  if (
    !Number.isFinite(params.amount) ||
    params.amount <= 0 ||
    !Number.isFinite(params.balance) ||
    params.balance < 0 ||
    !Number.isFinite(params.originalAmount) ||
    params.originalAmount <= 0
  ) {
    throw new ArcaValidationError("El importe de la nota FCE no es válido.");
  }
  if (params.registryStatus === "Rechazada") {
    assertRejectionIsCancellable(params);
    return "cancellation";
  }
  if (
    params.registryStatus === "CanceladaTotal" ||
    params.registryStatus === "InformadaAgDpto"
  ) {
    throw new ArcaValidationError(
      "El estado de la cuenta corriente FCE no permite emitir esta nota automáticamente."
    );
  }
  if (
    (params.registryStatus === "Modificable" &&
      !["PendienteRecepcion", "Recepcionado"].includes(params.invoiceStatus)) ||
    (params.registryStatus === "Aceptada" &&
      params.invoiceStatus !== "Aceptado")
  ) {
    throw new ArcaValidationError(
      "El estado de la FCE y su cuenta corriente no coincide. Revisalo en el Registro antes de emitir."
    );
  }
  if (params.kind === "credit" && params.amount >= params.balance - 0.001) {
    throw new ArcaValidationError(
      "Una nota de crédito FCE de ajuste debe ser menor al saldo informado por el Registro; no puede anular una factura aceptada."
    );
  }
  return "adjustment";
}
