import { beforeEach, describe, expect, it, vi } from "vitest";

const createClient = vi.fn();
const createChequeRecibidoServer = vi.fn();
const createChequeEmitidoServer = vi.fn();
const endorseReceivedChecksForPayableServer = vi.fn();
const buildOrdenPago = vi.fn();
const isAccountingIntegrationEnabled = vi.fn(async () => false);

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: (...args: unknown[]) => createClient(...args),
}));
vi.mock("@/lib/supabase/auth", () => ({ requireAuth: vi.fn() }));
vi.mock("@/lib/accounting-client", () => ({
  buildCobro: vi.fn(),
  buildOrdenPago: (...args: unknown[]) => buildOrdenPago(...args),
}));
vi.mock("@/lib/accounting-server", () => ({
  confirmAccountingEvent: vi.fn(),
  createChequeEmitidoServer: (...args: unknown[]) =>
    createChequeEmitidoServer(...args),
  createChequeRecibidoServer: (...args: unknown[]) =>
    createChequeRecibidoServer(...args),
  endorseReceivedChecksForPayableServer: (...args: unknown[]) =>
    endorseReceivedChecksForPayableServer(...args),
  previewAccountingEvent: vi.fn(),
}));
vi.mock("@/modules/accounting/service/accounting-integration.service", () => ({
  isAccountingIntegrationEnabled: () => isAccountingIntegrationEnabled(),
}));
vi.mock("@/modules/collections/service/collections.service", () => ({
  deriveReceivableCreditSupplier: vi.fn(),
}));
vi.mock("@/modules/commissions/service/commissions-generation.service", () => ({
  generateCommissions: vi.fn(),
}));
vi.mock("@/modules/organizations/service/module-access.service", () => ({
  guardOrganizationPermissionAccess: vi.fn(),
}));
vi.mock("@/modules/organizations/service/org-settings.service", () => ({
  getOrgSettings: vi.fn(async () => ({
    automatic_accounting_enabled: false,
  })),
}));
vi.mock("@/modules/organizations/service/organizations.service", () => ({
  getOrganizationBySlug: vi.fn(async () => ({
    id: "org-1",
    supplier_differentiated_credits: false,
    commissions_enabled: false,
  })),
}));

const { registerPaymentAction } = await import("./register-payment.action");

type QueryResult = { data: unknown; error: { message: string } | null };
type Query = Record<string, unknown> & {
  then: (
    resolve: (value: QueryResult) => unknown,
    reject?: (reason: unknown) => unknown
  ) => Promise<unknown>;
};

function makeQuery(result: unknown): Query {
  const query = {} as Query;
  query.select = () => query;
  query.eq = () => query;
  query.gt = () => query;
  query.order = () => query;
  query.in = () => query;
  query.update = () => query;
  query.insert = () => query;
  query.delete = () => query;
  query.single = () => Promise.resolve({ data: result, error: null });
  query.maybeSingle = () => Promise.resolve({ data: result, error: null });
  // biome-ignore lint/suspicious/noThenProperty: fake Supabase query builders are awaitable.
  Object.defineProperty(query, "then", {
    value: (
      resolve: (value: QueryResult) => unknown,
      reject?: (reason: unknown) => unknown
    ) => Promise.resolve({ data: result, error: null }).then(resolve, reject),
  });
  return query;
}

const receivedCheckData = {
  bancoEmisor: "Banco",
  numeroCheque: "123",
  fechaEmision: "2026-01-01",
  fechaVencimiento: "2026-02-01",
};
const issuedCheckData = {
  cuentaBancariaId: "bank-1",
  numeroCheque: "123",
  fechaEmision: "2026-01-01",
  fechaDebito: "2026-02-01",
  beneficiario: "Proveedor",
};
const receivable = {
  id: "ar-1",
  organization_id: "org-1",
  total_amount: 100,
  pending_balance: 100,
  status: "PENDING",
  customer_id: "customer-1",
  sales_order_id: null,
  currency: "ARS",
};

const payable = {
  id: "ap-1",
  organization_id: "org-1",
  total_amount: 100,
  pending_balance: 100,
  status: "PENDING",
  supplier_id: "supplier-1",
  purchase_order_id: null,
  currency: "ARS",
  exchange_rate: null,
};

const payment = {
  id: "payment-1",
  organization_id: "org-1",
  account_receivable_id: "ar-1",
  amount: 50,
  payment_method: "cheque",
  payment_date: "2026-01-01",
  reference_number: null,
};

describe("nominal ARS de cheques aplicados a deudas USD", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    "cheque",
    "e-cheq",
  ] as const)("registra un %s recibido por el equivalente ARS sin cambiar el pago USD", async (paymentMethod) => {
    const from = vi.fn((table: string) => {
      if (table === "accounts_receivable") {
        return makeQuery({
          ...receivable,
          sales_order_id: "sale-1",
          currency: "USD",
        });
      }
      if (table === "sales_orders") {
        return makeQuery({
          exchange_rate: 1200,
          arca_request_json: null,
          arca_status: "authorized",
        });
      }
      throw new Error(`Unexpected query of ${table}`);
    });
    const rpc = vi.fn(async () => ({
      data: {
        payment: { ...payment, amount: 50, amount_ars: 60_000 },
        pendingBalance: 50,
        status: "PARTIAL",
        creditGenerated: 0,
      },
      error: null,
    }));
    createClient.mockResolvedValue({ from, rpc });

    const result = await registerPaymentAction({
      orgSlug: "org",
      accountId: "ar-1",
      amount: 50,
      paymentMethod,
      paymentDate: "2026-01-01",
      receivedCheckData,
      type: "receivable",
      exchangeRate: 9999,
    });

    expect(result).toMatchObject({ success: true, paymentId: "payment-1" });
    expect(rpc).toHaveBeenCalledWith(
      "mutate_receivable_withholding_payment",
      expect.objectContaining({
        p_action: "create",
        p_payment: expect.objectContaining({
          amount: 50,
          amount_ars: 60_000,
          currency: "USD",
          exchange_rate: 1200,
          payment_method: paymentMethod,
          received_check: receivedCheckData,
        }),
      })
    );
    expect(createChequeRecibidoServer).not.toHaveBeenCalled();
  });

  it.each([
    "cheque",
    "e-cheq",
  ] as const)("registra un %s propio por el equivalente ARS sin cambiar el pago USD", async (paymentMethod) => {
    const from = vi.fn((table: string) => {
      if (table === "accounts_payable") {
        return makeQuery({
          ...payable,
          currency: "USD",
          exchange_rate: 1200,
          supplier_invoice_id: "invoice-1",
        });
      }
      if (table === "supplier_invoices") {
        return makeQuery({
          currency: "USD",
          status: "REGISTERED",
          exchange_rate: 1200,
        });
      }
      throw new Error(`Unexpected query of ${table}`);
    });
    const rpc = vi.fn(async () => ({
      data: {
        payment: { ...payment, account_payable_id: "ap-1", amount_ars: 60_000 },
        pendingBalance: 50,
        status: "PARTIAL",
        creditGenerated: 0,
      },
      error: null,
    }));
    createClient.mockResolvedValue({ from, rpc });

    const result = await registerPaymentAction({
      orgSlug: "org",
      accountId: "ap-1",
      amount: 50,
      paymentMethod,
      paymentDate: "2026-01-01",
      issuedCheckData,
      type: "payable",
      exchangeRate: 9999,
    });

    expect(result).toMatchObject({ success: true, paymentId: "payment-1" });
    expect(rpc).toHaveBeenCalledWith(
      "mutate_payable_settlement",
      expect.objectContaining({
        p_payment: expect.objectContaining({
          amount: 50,
          amount_ars: 60_000,
          currency: "USD",
          exchange_rate: 1200,
          payment_method: paymentMethod,
          issued_check: issuedCheckData,
        }),
      })
    );
    expect(createChequeEmitidoServer).not.toHaveBeenCalled();
  });

  it("rechaza un cheque USD si la deuda no tiene cotización de factura", async () => {
    const from = vi.fn((table: string) => {
      if (table === "accounts_receivable") {
        return makeQuery({
          ...receivable,
          sales_order_id: "sale-1",
          currency: "USD",
        });
      }
      if (table === "sales_orders") {
        return makeQuery({ exchange_rate: null, arca_request_json: null });
      }
      throw new Error(`Unexpected query of ${table}`);
    });
    createClient.mockResolvedValue({ from });

    const result = await registerPaymentAction({
      orgSlug: "org",
      accountId: "ar-1",
      amount: 50,
      paymentMethod: "cheque",
      paymentDate: "2026-01-01",
      receivedCheckData,
      type: "receivable",
    });

    expect(result).toMatchObject({
      success: false,
      code: "exchange_rate_required",
    });
    expect(createChequeRecibidoServer).not.toHaveBeenCalled();
  });

  it("endosa cheques ARS a una deuda USD y contabiliza el valor en ARS", async () => {
    const from = vi.fn(() =>
      makeQuery({
        ...payable,
        currency: "USD",
        exchange_rate: 1200,
      })
    );
    createClient.mockResolvedValue({ from });
    isAccountingIntegrationEnabled.mockResolvedValueOnce(true);
    endorseReceivedChecksForPayableServer.mockResolvedValue({
      paymentId: "payment-1",
      paymentAmount: "50.0000",
      paymentAmountArs: "60000.0000",
      currency: "USD",
      exchangeRate: "1200.0000",
      newPendingBalance: "50.0000",
      newStatus: "PARTIAL",
      endorsedChecks: [{ numeroCheque: "123" }],
    });
    buildOrdenPago.mockReturnValue({ tipoEvento: "ORDEN_PAGO" });

    const result = await registerPaymentAction({
      orgSlug: "org",
      accountId: "ap-1",
      amount: 50,
      paymentMethod: "cheque_endosado",
      paymentDate: "2026-01-01",
      receivedCheckIds: ["check-1"],
      type: "payable",
    });

    expect(result).toMatchObject({ success: true, paymentId: "payment-1" });
    expect(endorseReceivedChecksForPayableServer).toHaveBeenCalledWith(
      expect.objectContaining({ receivedCheckIds: ["check-1"] })
    );
    expect(buildOrdenPago).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 60_000 }),
      expect.anything(),
      expect.objectContaining({
        bancoAccountCode: "VALORES_A_DEPOSITAR",
        moneda: "USD",
        tipoCambio: "1200.0000",
        montoUSD: "50.0000",
      })
    );
    expect(from).toHaveBeenCalledTimes(1);
  });
});

describe("rollback de créditos al fallar el cheque", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("envía el crédito y el cheque al mismo registro transaccional; un error revierte ambos", async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: { code: "P0001", message: "Datos del cheque inválidos" },
    }));
    const from = vi.fn(() => makeQuery(receivable));
    createClient.mockResolvedValue({ from, rpc });
    const result = await registerPaymentAction({
      orgSlug: "org",
      accountId: "ar-1",
      amount: 50,
      creditAmount: 50,
      paymentMethod: "cheque",
      paymentDate: "2026-01-01",
      receivedCheckData,
      type: "receivable",
    });
    expect(result).toMatchObject({
      success: false,
      error: "Datos del cheque inválidos",
    });
    expect(rpc).toHaveBeenCalledWith(
      "mutate_receivable_withholding_payment",
      expect.objectContaining({
        p_payment: expect.objectContaining({
          amount: 50,
          credit_amount: 50,
          received_check: receivedCheckData,
        }),
      })
    );
    expect(from).toHaveBeenCalledTimes(1);
    expect(createChequeRecibidoServer).not.toHaveBeenCalled();
  });

  it("no reintenta una operación cuando no puede confirmar la respuesta del registro", async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: { code: "PGRST000", message: "Connection lost" },
    }));
    const from = vi.fn(() => makeQuery(receivable));
    createClient.mockResolvedValue({ from, rpc });
    const result = await registerPaymentAction({
      orgSlug: "org",
      accountId: "ar-1",
      amount: 50,
      creditAmount: 50,
      paymentMethod: "cheque",
      paymentDate: "2026-01-01",
      receivedCheckData,
      type: "receivable",
    });
    expect(result).toMatchObject({
      success: false,
      error: expect.stringContaining("Revisá el historial"),
    });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledTimes(1);
  });

  it("registra el cheque propio y el crédito del proveedor de forma atómica", async () => {
    const rpc = vi.fn(async () => ({
      data: null,
      error: {
        code: "P0001",
        message: "Cuenta bancaria en pesos no disponible",
      },
    }));
    const from = vi.fn(() => makeQuery(payable));
    createClient.mockResolvedValue({ from, rpc });
    const result = await registerPaymentAction({
      orgSlug: "org",
      accountId: "ap-1",
      amount: 50,
      creditAmount: 50,
      paymentMethod: "cheque",
      paymentDate: "2026-01-01",
      issuedCheckData,
      type: "payable",
    });
    expect(result).toMatchObject({
      success: false,
      error: "Cuenta bancaria en pesos no disponible",
    });
    expect(rpc).toHaveBeenCalledWith(
      "mutate_payable_settlement",
      expect.objectContaining({
        p_payment: expect.objectContaining({
          amount: 50,
          credit_amount: 50,
          issued_check: issuedCheckData,
        }),
      })
    );
    expect(createChequeEmitidoServer).not.toHaveBeenCalled();
    expect(from).toHaveBeenCalledTimes(1);
  });
});

describe("registro de cobranzas con retenciones", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("persiste el dinero recibido y las retenciones en una sola mutación del saldo", async () => {
    const rpc = vi.fn(async () => ({
      data: {
        payment: {
          ...payment,
          id: "withheld-payment",
          amount: 95,
          payment_method: "transferencia",
        },
        pendingBalance: 0,
        status: "PAID",
      },
      error: null,
    }));
    const accountQuery = makeQuery(receivable);
    const update = vi.fn(() => accountQuery);
    accountQuery.update = update;
    const from = vi.fn((table: string) => {
      if (table === "accounts_receivable") {
        return accountQuery;
      }
      if (table === "receivable_payments") {
        return makeQuery(null);
      }
      throw new Error(`Unexpected query of ${table}`);
    });
    createClient.mockResolvedValue({ from, rpc });
    const result = await registerPaymentAction({
      orgSlug: "org",
      accountId: "ar-1",
      amount: 95,
      paymentMethod: "transferencia",
      type: "receivable",
      paymentDate: "2026-12-21",
      withholdings: [
        { type: "ganancias", amount: 3 },
        { type: "iibb", amount: 2 },
      ],
    });
    expect(result).toMatchObject({
      success: true,
      newPendingBalance: 0,
      newStatus: "PAID",
      paymentId: "withheld-payment",
    });
    expect(rpc).toHaveBeenCalledWith(
      "mutate_receivable_withholding_payment",
      expect.objectContaining({
        p_expected_pending: 100,
        p_action: "create",
        p_payment: expect.objectContaining({
          amount: 95,
          amount_ars: 95,
          withholdings: [
            { type: "ganancias", amount: 3 },
            { type: "iibb", amount: 2 },
          ],
        }),
      })
    );
    expect(update).not.toHaveBeenCalled();
  });

  it("rechaza retenciones que exceden el saldo y evita generar crédito ficticio", async () => {
    const rpc = vi.fn();
    createClient.mockResolvedValue({
      rpc,
      from: vi.fn(() => makeQuery(receivable)),
    });
    const result = await registerPaymentAction({
      orgSlug: "org",
      accountId: "ar-1",
      amount: 95,
      paymentMethod: "transferencia",
      type: "receivable",
      withholdings: [{ type: "iva", amount: 6 }],
    });
    expect(result).toMatchObject({
      success: false,
      code: "amount_exceeds_pending",
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});
