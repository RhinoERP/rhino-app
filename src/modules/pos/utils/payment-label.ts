const PAYMENT_LABELS: Record<string, string> = {
  efectivo: "Efectivo",
  tarjeta_de_credito: "Tarjeta de crédito",
  tarjeta_de_debito: "Tarjeta de débito",
  transferencia: "Transferencia",
  qr: "QR",
  cheque: "Cheque",
  deposito: "Depósito",
  "e-cheq": "E-Cheq",
  cuenta_corriente: "Cuenta corriente",
  // Códigos con los que la caja guarda los pagos.
  cash: "Efectivo",
  credit_card: "Tarjeta de crédito",
  card_credit: "Tarjeta de crédito",
  card: "Tarjeta",
  tarjeta_credito: "Tarjeta de crédito",
  debit_card: "Tarjeta de débito",
  card_debit: "Tarjeta de débito",
  tarjeta_debito: "Tarjeta de débito",
  bank_transfer: "Transferencia",
  transfer: "Transferencia",
  check: "Cheque",
  deposit: "Depósito",
  e_check: "E-Cheq",
  echeq: "E-Cheq",
  account: "Cuenta corriente",
  accounts_receivable: "Cuenta corriente",
  other: "Otro",
};

/** Nombre en castellano del medio de pago guardado por la caja. */
export function paymentLabel(code: string): string {
  const key = code.trim().toLowerCase().replaceAll(" ", "_");
  return PAYMENT_LABELS[key] ?? code;
}
