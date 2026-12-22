import Decimal from "decimal.js";
import { db } from "../../db/client";
import type {
  EventoCobro,
  EventoOrdenPago,
} from "../../schemas/eventos.schema";
import { AppError } from "../../utils/errors";
import { callCreateJournalEntry } from "./journal.service";
import type { CreateJournalEntryInput } from "./journal.types";

const TAX_FIELDS = [
  ["ganancias", "montoRetGanancias"],
  ["iva", "montoRetIva"],
  ["iibb", "montoRetIibb"],
  ["seguridad_social", "montoRetSeguridadSocial"],
] as const;

const stalePayment = () =>
  AppError.conflict(
    "La cobranza o pago cambió. Volvé a abrir la contabilización."
  );

export function assertCollectionAccountingAmounts(
  event: EventoCobro,
  payment: {
    amount: string;
    amount_ars: string | null;
    currency: string;
    exchange_rate: string | null;
    withholdings: unknown;
  }
) {
  if (
    !new Decimal(payment.amount_ars ?? payment.amount).eq(
      event.datos.montoCobrado
    )
  ) {
    throw stalePayment();
  }
  const items = (
    Array.isArray(payment.withholdings) ? payment.withholdings : []
  ) as Array<{
    type: string;
    amount: number;
  }>;
  const rate = payment.currency === "USD" ? payment.exchange_rate : "1";
  for (const [type, field] of TAX_FIELDS) {
    const expected = items
      .filter((item) => item.type === type)
      .reduce((sum, item) => sum.plus(item.amount), new Decimal(0))
      .times(rate ?? 0)
      .toDecimalPlaces(2, Decimal.ROUND_DOWN);
    if (!expected.eq(event.datos[field] ?? 0)) {
      throw stalePayment();
    }
  }
}

function validatePaymentReview(
  event: EventoCobro | EventoOrdenPago,
  payment: { payment_date: Date; payment_method: string }
) {
  const method = ["efectivo", "cheque", "e-cheq"].includes(
    payment.payment_method
  )
    ? payment.payment_method.toUpperCase()
    : "TRANSFERENCIA";
  if (
    method !== event.datos.metodoPago ||
    payment.payment_date.toISOString().slice(0, 10) !== event.fecha
  ) {
    throw stalePayment();
  }
}

// Review and posting may happen well after collection. Lock the source while
// checking the current amounts and writing the journal to avoid stale reviews.
export function createValidatedPaymentJournal(
  event: EventoCobro | EventoOrdenPago,
  input: CreateJournalEntryInput
): Promise<string> {
  return db.transaction().execute(async (trx) => {
    if (event.tipoEvento === "COBRO") {
      const payment = await trx
        .selectFrom("public.receivable_payments")
        .selectAll()
        .where("id", "=", event.referenciaId)
        .where("organization_id", "=", event.orgId)
        .forUpdate()
        .executeTakeFirst();
      if (!payment || payment.cancelled_at) {
        throw stalePayment();
      }
      if (payment.accounting_journal_entry_id) {
        return payment.accounting_journal_entry_id;
      }
      validatePaymentReview(event, payment);
      assertCollectionAccountingAmounts(event, payment);
      const journalId = await callCreateJournalEntry(input, trx);
      await trx
        .updateTable("public.receivable_payments")
        .set({ accounting_journal_entry_id: journalId })
        .where("id", "=", payment.id)
        .execute();
      return journalId;
    }

    const payment = await trx
      .selectFrom("public.payable_payments")
      .selectAll()
      .where("id", "=", event.referenciaId)
      .where("organization_id", "=", event.orgId)
      .forUpdate()
      .executeTakeFirst();
    if (
      !payment ||
      payment.cancelled_at ||
      !new Decimal(payment.amount_ars ?? payment.amount).eq(event.datos.monto)
    ) {
      throw stalePayment();
    }
    if (payment.accounting_journal_entry_id) {
      return payment.accounting_journal_entry_id;
    }
    validatePaymentReview(event, payment);
    const journalId = await callCreateJournalEntry(input, trx);
    await trx
      .updateTable("public.payable_payments")
      .set({ accounting_journal_entry_id: journalId })
      .where("id", "=", payment.id)
      .execute();
    return journalId;
  });
}
