// Requires an isolated PostgreSQL database initialized with
// supabase/tests/receivable-payment-withholdings.sql.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

const USED_CREDIT = /crédito generado/;

test("settlement integration with disposable PostgreSQL", async () => {
  const url = process.env.RHINO_SETTLEMENT_TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      "RHINO_SETTLEMENT_TEST_DATABASE_URL must point to the disposable test database"
    );
  }
  process.env.DATABASE_URL = url;
  const { pool, db } = await import("../src/db/client");
  const { endorseReceivedChecksForGroup } = await import(
    "../src/modules/treasury/treasury-group-endorsement"
  );
  const { listReceivedChecks } = await import(
    "../src/modules/treasury/treasury.queries"
  );
  const { rejectReceivedCheckService, returnEndorsedCheckService } =
    await import("../src/modules/treasury/treasury.service");
  const { createValidatedPaymentJournal } = await import(
    "../src/modules/journal/payment-journal.service"
  );
  const uuid = (value: string) => {
    const hex = createHash("md5").update(value).digest("hex");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  };
  const orgId = uuid("org");
  const customerId = uuid("customer");

  try {
    // Two independent sessions start from the same $1,000 balance. Exactly
    // one succeeds; the stale one is rejected after waiting for the row lock.
    const register = async (name: string, cash: number, retained: number) => {
      const connection = await pool.connect();
      try {
        await connection.query("BEGIN");
        await connection.query("SET LOCAL ROLE authenticated");
        await connection.query("SELECT set_config('test.user', $1, true)", [
          uuid("user"),
        ]);
        await connection.query(
          "SELECT public.fixture_settle(8,$1,$2,$3,1000)",
          [name, cash, retained]
        );
        await connection.query("COMMIT");
      } catch (error) {
        await connection.query("ROLLBACK");
        throw error;
      } finally {
        connection.release();
      }
    };
    const competing = await Promise.allSettled([
      register("race-normal", 800, 0),
      register("race-withheld", 300, 100),
    ]);
    assert.equal(
      competing.filter((outcome) => outcome.status === "fulfilled").length,
      1
    );
    const { rows: represented } = await pool.query(
      "select a.pending_balance + coalesce(sum(p.amount+p.withholding_total),0) as total from public.accounts_receivable a left join public.receivable_payments p on p.account_receivable_id=a.id where a.id=$1 group by a.id",
      [uuid("account-8")]
    );
    assert.equal(Number(represented[0].total), 1000);
    const registerSupplier = async () => {
      const connection = await pool.connect();
      try {
        await connection.query("BEGIN");
        await connection.query("SET LOCAL ROLE authenticated");
        await connection.query("SELECT set_config('test.user', $1, true)", [
          uuid("user"),
        ]);
        await connection.query(
          "SELECT public.mutate_payable_settlement($1,$2,$3,'create',$4::jsonb,1000)",
          [
            orgId,
            uuid("payable-race"),
            uuid("ordinary-supplier"),
            JSON.stringify({
              amount: 800,
              currency: "ARS",
              payment_method: "transferencia",
              payment_date: "2026-12-22",
            }),
          ]
        );
        await connection.query("COMMIT");
      } catch (error) {
        await connection.query("ROLLBACK");
        throw error;
      } finally {
        connection.release();
      }
    };
    const supplierRace = await Promise.allSettled([
      registerSupplier(),
      endorseReceivedChecksForGroup({
        orgId,
        supplierId: uuid("race-supplier"),
        operationId: uuid("race-endorse-operation"),
        receivedCheckIds: [uuid("race-check")],
        paymentDate: "2026-12-22",
        accountingEnabled: false,
        accounts: [{ accountId: uuid("payable-race"), pendingBalance: "1000" }],
      }),
    ]);
    assert.equal(
      supplierRace.filter((item) => item.status === "fulfilled").length,
      1
    );
    const { rows: payableRepresented } = await pool.query(
      "select a.pending_balance + coalesce(sum(p.amount),0) as total from public.accounts_payable a left join public.payable_payments p on p.account_payable_id=a.id where a.id=$1 group by a.id",
      [uuid("payable-race")]
    );
    assert.equal(Number(payableRepresented[0].total), 1000);
    const linked = await db
      .selectFrom("accounting.received_checks")
      .selectAll()
      .where("receivable_payment_id", "=", uuid("valid-check"))
      .executeTakeFirstOrThrow();
    const original = await createValidatedPaymentJournal(
      {
        tipoEvento: "COBRO",
        orgId,
        referenciaId: uuid("valid-check"),
        referenciaTabla: "receivable_payments",
        fecha: "2026-12-21",
        descripcion: "Test collection",
        idempotencyKey: "test-cobro",
        datos: {
          montoCobrado: "900",
          montoRetIibb: "100",
          clienteId: customerId,
          metodoPago: "CHEQUE",
        },
      },
      {
        orgId,
        referenciaId: uuid("valid-check"),
        referenciaTabla: "receivable_payments",
        tipoEvento: "COBRO",
        fecha: "2026-12-21",
        descripcion: "Test collection",
        idempotencyKey: "test-cobro",
        lineas: await Promise.all(
          [
            ["VALORES_A_DEPOSITAR", "900", "0"],
            ["RETENCIONES_IIBB", "100", "0"],
            ["AR_DEUDORES_VENTAS", "0", "1000"],
          ].map(async ([code, debe, haber]) => ({
            cuentaId: (
              await db
                .selectFrom("accounting.chart_of_accounts")
                .select("id")
                .where("org_id", "=", orgId)
                .where("account_code", "=", code)
                .executeTakeFirstOrThrow()
            ).id,
            debe,
            haber,
          }))
        ),
      }
    );
    assert.ok(original);
    const input = {
      orgId,
      supplierId: uuid("supplier"),
      operationId: uuid("group-test"),
      receivedCheckIds: [linked.id, uuid("manual-check")],
      paymentDate: "2026-12-22",
      accountingEnabled: true,
      accounts: [
        { accountId: uuid("payable-1"), pendingBalance: "700" },
        { accountId: uuid("payable-2"), pendingBalance: "300" },
      ],
    };
    const competingEndorsement = {
      ...input,
      operationId: uuid("competing-group"),
    };
    const competingResults = await Promise.allSettled([
      endorseReceivedChecksForGroup(input),
      endorseReceivedChecksForGroup(competingEndorsement),
    ]);
    assert.equal(
      competingResults.filter((result) => result.status === "fulfilled").length,
      1
    );
    const winner =
      competingResults[0].status === "fulfilled" ? input : competingEndorsement;
    assert.deepEqual(await endorseReceivedChecksForGroup(winner), {
      appliedAmount: 1000,
      creditBalance: 100,
      affectedAccounts: 2,
    });
    let rows = await db
      .selectFrom("public.accounts_payable")
      .select("pending_balance")
      .where("supplier_id", "=", uuid("supplier"))
      .execute();
    assert.equal(
      rows.reduce((sum, row) => sum + Number(row.pending_balance), 0),
      0
    );
    const allocations = await db
      .selectFrom("accounting.received_check_endorsement_allocations")
      .selectAll()
      .where("received_check_id", "in", [linked.id, uuid("manual-check")])
      .execute();
    assert.equal(
      allocations.reduce((sum, row) => sum + Number(row.amount_ars), 0),
      1100
    );
    await assert.rejects(
      endorseReceivedChecksForGroup({
        ...input,
        operationId: uuid("duplicate-test"),
      })
    );
    const excessAllocation = allocations.find((row) => row.supplier_credit_id);
    assert.ok(excessAllocation?.supplier_credit_id);
    await db
      .updateTable("public.supplier_credits")
      .set({ remaining_amount: "0" })
      .where("id", "=", excessAllocation.supplier_credit_id)
      .execute();
    await assert.rejects(
      rejectReceivedCheckService(excessAllocation.received_check_id, orgId, {
        preserveWithholdings: true,
      }),
      USED_CREDIT
    );
    await db
      .updateTable("public.supplier_credits")
      .set({ remaining_amount: "100" })
      .where("id", "=", excessAllocation.supplier_credit_id)
      .execute();
    const priorEndorsement = await db
      .selectFrom("accounting.received_check_endorsements")
      .select("id")
      .where("received_check_id", "=", linked.id)
      .where("reversed_at", "is", null)
      .executeTakeFirstOrThrow();
    const returned = await returnEndorsedCheckService(
      linked.id,
      orgId,
      priorEndorsement.id
    );
    assert.equal(returned.estado, "EN_CARTERA");
    await returnEndorsedCheckService(linked.id, orgId, priorEndorsement.id);
    const stillSettled = await db
      .selectFrom("public.accounts_receivable")
      .select("pending_balance")
      .where("id", "=", uuid("account-2"))
      .executeTakeFirstOrThrow();
    assert.equal(Number(stillSettled.pending_balance), 0);
    const debts = await db
      .selectFrom("public.accounts_payable")
      .select(["id", "pending_balance"])
      .where("supplier_id", "=", uuid("supplier"))
      .where("pending_balance", ">", "0")
      .execute();
    await endorseReceivedChecksForGroup({
      ...input,
      operationId: uuid("reendorsement"),
      receivedCheckIds: [linked.id],
      accounts: debts.map((debt) => ({
        accountId: debt.id,
        pendingBalance: debt.pending_balance,
      })),
    });
    const priorPaymentIds = allocations
      .filter((row) => row.received_check_id === linked.id)
      .map((row) => row.payable_payment_id);
    const historicalChecks = await listReceivedChecks(
      orgId,
      undefined,
      priorPaymentIds
    );
    assert.equal(historicalChecks.length, priorPaymentIds.length);
    assert.ok(
      historicalChecks.every(
        (check) =>
          check.origin_customer_name === "Cliente de prueba" &&
          check.endorsement_supplier_name === "Proveedor de prueba" &&
          check.endorsement_reversal_reason === "DEVUELTO"
      )
    );
    const portfolio = await listReceivedChecks(orgId);
    assert.equal(portfolio.filter((check) => check.id === linked.id).length, 1);
    const histories = await db
      .selectFrom("accounting.received_check_endorsements")
      .selectAll()
      .where("received_check_id", "=", linked.id)
      .execute();
    assert.equal(histories.length, 2);
    assert.equal(
      histories.filter((row) => row.reversal_reason === "DEVUELTO").length,
      1
    );
    await rejectReceivedCheckService(uuid("manual-check"), orgId, {
      preserveWithholdings: true,
    });
    await rejectReceivedCheckService(linked.id, orgId, {
      preserveWithholdings: true,
    });
    // Idempotent repeat of the rejection does not reopen balances a second time.
    await rejectReceivedCheckService(linked.id, orgId, {
      preserveWithholdings: true,
    });
    rows = await db
      .selectFrom("public.accounts_payable")
      .select("pending_balance")
      .where("supplier_id", "=", uuid("supplier"))
      .execute();
    assert.equal(
      rows.reduce((sum, row) => sum + Number(row.pending_balance), 0),
      1000
    );
    assert.equal(
      (await db.selectFrom("public.supplier_credits").selectAll().execute())
        .length,
      0
    );
    const payment = await db
      .selectFrom("public.receivable_payments")
      .selectAll()
      .where("id", "=", uuid("valid-check"))
      .executeTakeFirstOrThrow();
    assert.equal(Number(payment.amount), 0);
    assert.equal(Number(payment.withholding_total), 100);
    const receivable = await db
      .selectFrom("public.accounts_receivable")
      .select("pending_balance")
      .where("id", "=", uuid("account-2"))
      .executeTakeFirstOrThrow();
    assert.equal(Number(receivable.pending_balance), 900);
    const { rows: journalBalance } = await pool.query(
      "select sum(debe-haber) as balance from accounting.journal_entry_lines"
    );
    assert.equal(Number(journalBalance[0].balance), 0);
    console.log(
      "Group endorsement, idempotency, supplier credit, rejection, retained certificates and journals passed"
    );
  } finally {
    await db.destroy();
  }
});
