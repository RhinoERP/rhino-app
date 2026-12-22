import Decimal from "decimal.js";
import { db } from "../../db/client";
import { AppError } from "../../utils/errors";
import { callCreateJournalEntry } from "../journal/journal.service";
import {
  createPayablePayment,
  createReceivedCheckEndorsements,
  listReceivedChecksByIdsForUpdate,
  updatePayableAccountBalance,
  updateReceivedCheckEstado,
} from "./treasury.queries";
import { runIdempotentTreasuryOperation } from "./treasury-idempotency";
import { normalizeTreasuryPayload } from "./treasury-idempotency-payload";

type Check = { id: string; importe: string };
type Account = { id: string; pending_balance: string; due_date: Date };
type Allocation = {
  checkId: string;
  accountId: string;
  amount: Decimal;
  applied: Decimal;
};

// Both input orders are locked independently before allocation. A cheque can
// span bills, but its amount is accounted for exactly once.
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: FIFO allocation tracks each physical cheque and its excess.
export function allocateEndorsedChecks(
  checks: Check[],
  accounts: Account[]
): Allocation[] {
  const sorted = [...accounts].sort(
    (a, b) =>
      a.due_date.getTime() - b.due_date.getTime() || a.id.localeCompare(b.id)
  );
  const balances = new Map(
    sorted.map((account) => [account.id, new Decimal(account.pending_balance)])
  );
  const allocations: Allocation[] = [];
  for (const check of checks) {
    let remaining = new Decimal(check.importe);
    for (const account of sorted) {
      if (remaining.lte(0)) {
        break;
      }
      const balance = balances.get(account.id) ?? new Decimal(0);
      const applied = Decimal.min(balance, remaining);
      if (applied.gt(0)) {
        allocations.push({
          checkId: check.id,
          accountId: account.id,
          amount: applied,
          applied,
        });
        balances.set(account.id, balance.minus(applied));
        remaining = remaining.minus(applied);
      }
    }
    if (remaining.gt(0)) {
      const prior = allocations.at(-1);
      if (!prior) {
        throw AppError.conflict("El proveedor no tiene deuda pendiente");
      }
      if (prior.checkId === check.id) {
        prior.amount = prior.amount.plus(remaining);
      } else {
        allocations.push({
          checkId: check.id,
          accountId: prior.accountId,
          amount: remaining,
          applied: new Decimal(0),
        });
      }
    }
  }
  return allocations;
}

export type GroupEndorsementInput = {
  orgId: string;
  supplierId: string;
  operationId: string;
  receivedCheckIds: string[];
  paymentDate: string;
  referenceNumber?: string;
  notes?: string;
  accountingEnabled: boolean;
  // The preview is a concurrency fence; never redistribute against different
  // balances after the user has reviewed the allocation.
  accounts: Array<{ accountId: string; pendingBalance: string }>;
};

export type GroupEndorsementResult = {
  appliedAmount: number;
  creditBalance: number;
  affectedAccounts: number;
};

export function endorseReceivedChecksForGroup(input: GroupEndorsementInput) {
  const checkIds = [...input.receivedCheckIds].sort();
  const expected = [...input.accounts].sort((a, b) =>
    a.accountId.localeCompare(b.accountId)
  );
  return runIdempotentTreasuryOperation<GroupEndorsementResult>({
    orgId: input.orgId,
    operationKey: `endorse-group:${input.operationId}`,
    operationType: "RECEIVED_CHECK_ENDORSEMENT",
    payload: normalizeTreasuryPayload({
      ...input,
      accounts: expected,
      receivedCheckIds: checkIds,
    }),
    loadExisting: async (operation) => {
      const rows = await db
        .selectFrom(
          "accounting.received_check_endorsement_allocations as allocation"
        )
        .innerJoin(
          "accounting.received_check_endorsements as endorsement",
          "endorsement.id",
          "allocation.endorsement_id"
        )
        .select([
          "allocation.applied_amount",
          "allocation.amount_ars",
          "allocation.account_payable_id",
        ])
        .where("endorsement.operation_id", "=", operation.id)
        .where("allocation.org_id", "=", input.orgId)
        .execute();
      return summarize(
        rows.map((row) => ({
          accountId: row.account_payable_id,
          amount: new Decimal(row.amount_ars),
          applied: new Decimal(row.applied_amount),
        }))
      );
    },
    // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: settle all cheque allocations and journals in one transaction.
    execute: async (trx, operationId) => {
      const accounts = await trx
        .selectFrom("public.accounts_payable")
        .selectAll()
        .where("organization_id", "=", input.orgId)
        .where("supplier_id", "=", input.supplierId)
        .where("currency", "=", "ARS")
        .where(
          "id",
          "in",
          expected.map((row) => row.accountId)
        )
        .orderBy("id")
        .forUpdate()
        .execute();
      if (
        accounts.length !== expected.length ||
        accounts.some((account) => {
          const prior = expected.find((row) => row.accountId === account.id);
          return (
            !(
              prior &&
              new Decimal(account.pending_balance).eq(prior.pendingBalance)
            ) || new Decimal(account.pending_balance).lte(0)
          );
        })
      ) {
        throw AppError.conflict(
          "Cambió el saldo del proveedor. Volvé a calcular la distribución."
        );
      }
      const checks = await listReceivedChecksByIdsForUpdate(
        checkIds,
        input.orgId,
        trx
      );
      if (
        checks.length !== checkIds.length ||
        checks.some(
          (check) => check.estado !== "EN_CARTERA" || check.deposit_slip_id
        )
      ) {
        throw AppError.conflict(
          "Uno o más cheques ya no están disponibles para endoso"
        );
      }
      const allocations = allocateEndorsedChecks(checks, accounts);
      const existing = new Map<string, string>();
      const remaining = new Map(
        accounts.map((account) => [
          account.id,
          new Decimal(account.pending_balance),
        ])
      );
      const ledgerAccounts = input.accountingEnabled
        ? await trx
            .selectFrom("accounting.chart_of_accounts")
            .select(["id", "account_code"])
            .where("org_id", "=", input.orgId)
            .where("account_code", "in", [
              "AP_PROVEEDORES",
              "VALORES_A_DEPOSITAR",
            ])
            .where("activa", "=", true)
            .where("permite_movimientos", "=", true)
            .execute()
        : [];
      if (input.accountingEnabled && ledgerAccounts.length !== 2) {
        throw AppError.conflict(
          "Configurá las cuentas contables de proveedores y cheques"
        );
      }
      for (const allocation of allocations) {
        const payment = await createPayablePayment(
          {
            organization_id: input.orgId,
            account_payable_id: allocation.accountId,
            amount: allocation.amount.toFixed(4),
            amount_ars: allocation.amount.toFixed(4),
            currency: "ARS",
            payment_method: "cheque",
            payment_date: input.paymentDate,
            payment_group_id: operationId,
            reference_number: input.referenceNumber ?? null,
            notes: input.notes ?? null,
            status: "active",
            accounting_pending: input.accountingEnabled,
          },
          trx
        );
        const check = checks.find(
          (candidate) => candidate.id === allocation.checkId
        );
        if (!check) {
          throw AppError.conflict("Cheque no encontrado");
        }
        if (!existing.has(check.id)) {
          const [record] = await createReceivedCheckEndorsements(
            [
              {
                org_id: input.orgId,
                received_check_id: check.id,
                payable_payment_id: payment.id,
                account_payable_id: allocation.accountId,
                supplier_id: input.supplierId,
                operation_id: operationId,
                endorsement_date: input.paymentDate,
                amount_snapshot: check.importe,
                created_by: null,
              },
            ],
            trx
          );
          if (!record) {
            throw AppError.conflict("No se pudo registrar el endoso");
          }
          existing.set(check.id, record.id);
        }
        const excess = allocation.amount.minus(allocation.applied);
        const credit = excess.gt(0)
          ? await trx
              .insertInto("public.supplier_credits")
              .values({
                organization_id: input.orgId,
                supplier_id: input.supplierId,
                currency: "ARS",
                amount: excess.toFixed(4),
                remaining_amount: excess.toFixed(4),
                source_payment_id: payment.id,
                notes: "Saldo a favor por cheque endosado",
              })
              .returning("id")
              .executeTakeFirstOrThrow()
          : null;
        await trx
          .insertInto("accounting.received_check_endorsement_allocations")
          .values({
            org_id: input.orgId,
            received_check_id: check.id,
            endorsement_id: existing.get(check.id) ?? "",
            payable_payment_id: payment.id,
            account_payable_id: allocation.accountId,
            amount_ars: allocation.amount.toFixed(4),
            applied_amount: allocation.applied.toFixed(4),
            supplier_credit_id: credit?.id ?? null,
          })
          .execute();
        remaining.set(
          allocation.accountId,
          remaining.get(allocation.accountId)?.minus(allocation.applied) ??
            new Decimal(0)
        );
        if (input.accountingEnabled) {
          const journalId = await callCreateJournalEntry(
            {
              orgId: input.orgId,
              tipoEvento: "ORDEN_PAGO",
              referenciaId: payment.id,
              referenciaTabla: "payable_payments",
              fecha: input.paymentDate,
              descripcion: `Endoso cheque ${check.numero_cheque}`,
              idempotencyKey: `ORDEN_PAGO_${payment.id}`,
              lineas: [
                {
                  cuentaId:
                    ledgerAccounts.find(
                      (account) => account.account_code === "AP_PROVEEDORES"
                    )?.id ?? "",
                  debe: allocation.amount.toFixed(4),
                  haber: "0",
                },
                {
                  cuentaId:
                    ledgerAccounts.find(
                      (account) =>
                        account.account_code === "VALORES_A_DEPOSITAR"
                    )?.id ?? "",
                  debe: "0",
                  haber: allocation.amount.toFixed(4),
                },
              ],
            },
            trx
          );
          await trx
            .updateTable("public.payable_payments")
            .set({ accounting_journal_entry_id: journalId })
            .where("id", "=", payment.id)
            .execute();
        }
      }
      for (const account of accounts) {
        const pending =
          remaining.get(account.id) ?? new Decimal(account.pending_balance);
        let status = "PENDING";
        if (pending.lte(0)) {
          status = "PAID";
        } else if (pending.lt(account.total_amount)) {
          status = "PARTIAL";
        }
        await updatePayableAccountBalance(
          account.id,
          input.orgId,
          { pendingBalance: pending.toFixed(4), status },
          trx
        );
      }
      for (const check of checks) {
        await updateReceivedCheckEstado(
          check.id,
          input.orgId,
          { estado: "ENDOSADO" },
          trx
        );
      }
      return {
        result: summarize(allocations),
        metadata: {
          resultTable: "received_check_endorsement_allocations",
          resultId: operationId,
        },
      };
    },
  });
}

function summarize(
  allocations: Array<{ accountId: string; amount: Decimal; applied: Decimal }>
): GroupEndorsementResult {
  return {
    appliedAmount: allocations
      .reduce((sum, row) => sum.plus(row.applied), new Decimal(0))
      .toNumber(),
    creditBalance: allocations
      .reduce(
        (sum, row) => sum.plus(row.amount.minus(row.applied)),
        new Decimal(0)
      )
      .toNumber(),
    affectedAccounts: new Set(
      allocations.filter((row) => row.applied.gt(0)).map((row) => row.accountId)
    ).size,
  };
}
