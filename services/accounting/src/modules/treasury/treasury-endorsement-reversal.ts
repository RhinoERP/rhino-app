import Decimal from "decimal.js";
import { AppError } from "../../utils/errors";
import { callCreateJournalEntry } from "../journal/journal.service";
import type { DbExecutor } from "./treasury.queries";
import { updatePayableAccountBalance } from "./treasury.queries";

// Supplier-side reversal of a physical cheque. The portfolio retains the
// endorsement record and the payment keeps its history (cancelled if empty).
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: reverses linked payment, credit, journal and account balance transactionally.
export async function reopenPayablesForRejectedEndorsement(params: {
  trx: DbExecutor;
  orgId: string;
  checkId: string;
  creadoPor?: string;
  reason?: "RECHAZADO" | "DEVUELTO";
}) {
  const { trx, orgId, checkId, creadoPor } = params;
  const endorsement = await trx
    .selectFrom("accounting.received_check_endorsements")
    .selectAll()
    .where("org_id", "=", orgId)
    .where("received_check_id", "=", checkId)
    .where("reversed_at", "is", null)
    .forUpdate()
    .executeTakeFirst();
  if (!endorsement) {
    throw AppError.conflict(
      "No se encontró el pago asociado al cheque endosado"
    );
  }
  const groupAllocations = await trx
    .selectFrom("accounting.received_check_endorsement_allocations")
    .selectAll()
    .where("org_id", "=", orgId)
    .where("endorsement_id", "=", endorsement.id)
    .execute();
  const allocations = groupAllocations.length
    ? groupAllocations
    : [
        {
          payable_payment_id: endorsement.payable_payment_id,
          account_payable_id: endorsement.account_payable_id,
          amount_ars: endorsement.amount_snapshot,
          applied_amount: null,
          supplier_credit_id: null,
        },
      ];
  const accounts = await trx
    .selectFrom("public.accounts_payable")
    .selectAll()
    .where("organization_id", "=", orgId)
    .where("id", "in", [
      ...new Set(
        allocations.map((allocation) => allocation.account_payable_id)
      ),
    ])
    .orderBy("id")
    .forUpdate()
    .execute();
  const pendingByAccount = new Map(
    accounts.map((account) => [
      account.id,
      new Decimal(account.pending_balance),
    ])
  );
  for (const allocation of allocations) {
    const account = accounts.find(
      (row) => row.id === allocation.account_payable_id
    );
    const payment = await trx
      .selectFrom("public.payable_payments")
      .selectAll()
      .where("id", "=", allocation.payable_payment_id)
      .where("organization_id", "=", orgId)
      .forUpdate()
      .executeTakeFirst();
    if (!(account && payment) || payment.cancelled_at) {
      throw AppError.conflict(
        "No se pudo recuperar la deuda asociada al endoso"
      );
    }
    const cash = new Decimal(payment.amount);
    const cashArs = new Decimal(payment.amount_ars ?? payment.amount);
    const rejectedArs = new Decimal(allocation.amount_ars);
    if (rejectedArs.gt(cashArs)) {
      throw AppError.conflict("El importe del endoso supera el pago vigente");
    }
    let rejectedAmount = rejectedArs;
    if (cashArs.eq(rejectedArs)) {
      rejectedAmount = cash;
    } else if (payment.currency === "USD") {
      rejectedAmount = rejectedArs
        .div(payment.exchange_rate ?? 1)
        .toDecimalPlaces(4, Decimal.ROUND_DOWN);
    }
    const applied =
      allocation.applied_amount === null
        ? rejectedAmount
        : new Decimal(allocation.applied_amount);
    const excess = rejectedAmount.minus(applied);
    if (excess.gt(0)) {
      if (!allocation.supplier_credit_id) {
        throw AppError.conflict(
          "No se encontró el crédito generado por el endoso"
        );
      }
      const credit = await trx
        .selectFrom("public.supplier_credits")
        .selectAll()
        .where("id", "=", allocation.supplier_credit_id)
        .where("organization_id", "=", orgId)
        .forUpdate()
        .executeTakeFirst();
      if (!(credit && new Decimal(credit.remaining_amount).eq(excess))) {
        throw AppError.conflict(
          "El crédito generado por el cheque ya fue utilizado; revertí sus aplicaciones antes de rechazarlo"
        );
      }
      const used = await trx
        .selectFrom("public.supplier_credit_applications")
        .select("id")
        .where("supplier_credit_id", "=", credit.id)
        .where("organization_id", "=", orgId)
        .executeTakeFirst();
      if (used) {
        throw AppError.conflict(
          "El crédito generado por el cheque tiene aplicaciones"
        );
      }
      await trx
        .deleteFrom("public.supplier_credits")
        .where("id", "=", credit.id)
        .execute();
    }

    const journal = await trx
      .selectFrom("accounting.journal_entries")
      .select("id")
      .where("org_id", "=", orgId)
      .where("referencia_id", "=", payment.id)
      .where("referencia_tabla", "=", "payable_payments")
      .where("tipo_evento", "=", "ORDEN_PAGO")
      .where("estado", "=", "ACTIVO")
      .forUpdate()
      .executeTakeFirst();
    if (journal) {
      const ledgerAccounts = await trx
        .selectFrom("accounting.chart_of_accounts")
        .select(["id", "account_code"])
        .where("org_id", "=", orgId)
        .where("account_code", "in", ["AP_PROVEEDORES", "VALORES_A_DEPOSITAR"])
        .where("activa", "=", true)
        .where("permite_movimientos", "=", true)
        .execute();
      if (ledgerAccounts.length !== 2) {
        throw AppError.conflict(
          "Faltan las cuentas contables para revertir el endoso"
        );
      }
      await callCreateJournalEntry(
        {
          orgId,
          tipoEvento:
            params.reason === "DEVUELTO"
              ? "ORDEN_PAGO_ENDOSO_DEVUELTO"
              : "ORDEN_PAGO_ENDOSO_RECHAZADO",
          referenciaId: payment.id,
          referenciaTabla: "payable_payments",
          fecha: new Date().toISOString().slice(0, 10),
          descripcion:
            params.reason === "DEVUELTO"
              ? "Devolución de cheque endosado"
              : "Reversión de cheque endosado rechazado",
          idempotencyKey: `REVERSED_ENDORSEMENT_${endorsement.id}_${payment.id}`,
          creadoPor,
          lineas: [
            {
              cuentaId:
                ledgerAccounts.find(
                  (row) => row.account_code === "VALORES_A_DEPOSITAR"
                )?.id ?? "",
              debe: rejectedArs.toFixed(4),
              haber: "0",
            },
            {
              cuentaId:
                ledgerAccounts.find(
                  (row) => row.account_code === "AP_PROVEEDORES"
                )?.id ?? "",
              debe: "0",
              haber: rejectedArs.toFixed(4),
            },
          ],
        },
        trx
      );
    }
    const remaining = cash.minus(rejectedAmount);
    if (remaining.lte(0)) {
      await trx
        .updateTable("public.payable_payments")
        .set({
          status: "cancelled",
          cancelled_at: new Date().toISOString(),
          cancelled_by: creadoPor ?? null,
          cancelled_reason:
            params.reason === "DEVUELTO"
              ? "Cheque endosado devuelto"
              : "Cheque endosado rechazado",
        })
        .where("id", "=", payment.id)
        .execute();
      await trx
        .updateTable("public.supplier_credit_applications")
        .set({ payable_payment_id: null })
        .where("payable_payment_id", "=", payment.id)
        .execute();
    } else {
      await trx
        .updateTable("public.payable_payments")
        .set({
          amount: remaining.toFixed(4),
          amount_ars: cashArs.minus(rejectedArs).toFixed(4),
        })
        .where("id", "=", payment.id)
        .execute();
    }
    pendingByAccount.set(
      account.id,
      Decimal.min(
        account.total_amount,
        (
          pendingByAccount.get(account.id) ??
          new Decimal(account.pending_balance)
        ).plus(applied)
      )
    );
  }

  for (const account of accounts) {
    const pending =
      pendingByAccount.get(account.id) ?? new Decimal(account.pending_balance);
    let status = "PAID";
    if (pending.gte(account.total_amount)) {
      status = "PENDING";
    } else if (pending.gt(0)) {
      status = "PARTIAL";
    }
    await updatePayableAccountBalance(
      account.id,
      orgId,
      { pendingBalance: pending.toFixed(4), status },
      trx
    );
  }
  await trx
    .updateTable("accounting.received_check_endorsements")
    .set({
      reversed_at: new Date(),
      reversal_reason: params.reason ?? "RECHAZADO",
    })
    .where("id", "=", endorsement.id)
    .execute();
}
