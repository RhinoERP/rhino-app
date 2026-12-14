import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RouteSheetSale } from "../types";
import {
  emitRouteSheetInvoicesAction,
  listRouteSheetInvoicePdfsAction,
} from "./route-sheet-invoices.action";

const { revalidatePath, assertCanIssue, readSheet, emitSaleInvoice } =
  vi.hoisted(() => ({
    revalidatePath: vi.fn(),
    assertCanIssue: vi.fn(),
    readSheet: vi.fn(),
    emitSaleInvoice: vi.fn(),
  }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/modules/arca/server/access", () => ({
  assertCanIssueOrganizationArca: assertCanIssue,
}));
vi.mock("@/modules/arca/server/sale-invoicing.service", () => ({
  emitSaleInvoice,
}));
vi.mock("../service/route-sheets.service", () => ({
  getRouteSheetWithSales: readSheet,
}));

const route = {
  orgSlug: "distribuidora",
  routeSheetId: "11111111-1111-4111-8111-111111111111",
};

function sale(
  number: number,
  overrides: Partial<RouteSheetSale> = {}
): RouteSheetSale {
  return {
    id: `22222222-2222-4222-8222-${String(number).padStart(12, "0")}`,
    customer_id: route.routeSheetId,
    sale_number: number,
    customer_name: "Cliente de prueba",
    total_amount: 150,
    remittance_number: "R1",
    invoice_number: null,
    invoice_type: "FACTURA_A",
    arca_status: "not_requested",
    currency: "ARS",
    customer_has_fiscal_data: true,
    status: "CONFIRMED",
    user_id: null,
    dispatched_at: null,
    sale_date: "2026-12-09",
    carrier_id: null,
    preferred_carrier_id: null,
    customer_city: null,
    customer_delivery_city: null,
    customer_province: null,
    delivery_site_name: null,
    delivery_site_address: null,
    delivery_site_city: null,
    ...overrides,
  };
}

describe("route sheet fiscal issuance", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    assertCanIssue.mockResolvedValue({});
    emitSaleInvoice.mockResolvedValue({ invoiceNumber: "00001-00000023" });
  });

  it("emits eligible sales and preserves per-sale results when ARCA rejects one", async () => {
    const ready = sale(1);
    const authorized = sale(2, {
      arca_status: "authorized",
      invoice_number: "00001-00000022",
    });
    const usd = sale(3, { currency: "USD" });
    const pending = sale(4, { arca_status: "pending" });
    const manual = sale(5, { invoice_number: "00002-00000001" });
    const note = sale(6, { invoice_type: "NOTA_DE_VENTA" });
    const sales = [ready, authorized, usd, pending, manual, note];
    readSheet.mockResolvedValue({ status: "PENDING", sales });
    emitSaleInvoice.mockRejectedValueOnce(
      new Error("ARCA rechazó el comprobante")
    );

    const result = await emitRouteSheetInvoicesAction({
      ...route,
      sales: sales.map(({ id }) => ({
        saleId: id,
        fiscalExchangeRate: id === usd.id ? 1350 : undefined,
      })),
    });

    expect(result.success).toBe(true);
    expect(emitSaleInvoice).toHaveBeenCalledTimes(2);
    expect(emitSaleInvoice).toHaveBeenLastCalledWith({
      ...route,
      saleId: usd.id,
      fiscalExchangeRate: 1350,
    });
    expect(result.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ saleId: ready.id, ok: false }),
        expect.objectContaining({
          saleId: authorized.id,
          ok: true,
          idempotent: true,
        }),
        expect.objectContaining({ saleId: usd.id, ok: true }),
        expect.objectContaining({
          saleId: pending.id,
          ok: false,
          error: expect.stringContaining("conciliar"),
        }),
        expect.objectContaining({ saleId: manual.id, ok: false }),
        expect.objectContaining({ saleId: note.id, ok: false }),
      ])
    );
  });

  it("rejects the whole request for foreign or repeated sales before emitting", async () => {
    const ready = sale(1);
    readSheet.mockResolvedValue({ status: "PENDING", sales: [ready] });
    for (const id of [sale(2).id, ready.id]) {
      const result = await emitRouteSheetInvoicesAction({
        ...route,
        sales: [{ saleId: ready.id }, { saleId: id }],
      });
      expect(result.success).toBe(false);
    }
    expect(emitSaleInvoice).not.toHaveBeenCalled();
  });

  it("accepts a route over the batch limit through multiple requests", async () => {
    const sales = Array.from({ length: 21 }, (_, index) => sale(index + 1));
    readSheet.mockResolvedValue({ status: "PENDING", sales });
    const selection = sales.map(({ id }) => ({ saleId: id }));
    expect(
      (await emitRouteSheetInvoicesAction({ ...route, sales: selection }))
        .success
    ).toBe(false);
    expect(
      (
        await emitRouteSheetInvoicesAction({
          ...route,
          sales: selection.slice(0, 20),
        })
      ).results
    ).toHaveLength(20);
    expect(
      (
        await emitRouteSheetInvoicesAction({
          ...route,
          sales: selection.slice(20),
        })
      ).results
    ).toHaveLength(1);
    expect(emitSaleInvoice).toHaveBeenCalledTimes(21);
  });

  it("requires fiscal permission and a pending route before issuing", async () => {
    const ready = sale(1);
    const input = { ...route, sales: [{ saleId: ready.id }] };
    readSheet.mockResolvedValue({ status: "PENDING", sales: [ready] });
    assertCanIssue.mockRejectedValueOnce(new Error("Sin permiso"));
    expect((await emitRouteSheetInvoicesAction(input)).success).toBe(false);
    readSheet.mockResolvedValue({ status: "IN_PROGRESS", sales: [ready] });
    expect((await emitRouteSheetInvoicesAction(input)).success).toBe(false);
    expect(emitSaleInvoice).not.toHaveBeenCalled();
  });

  it("lists authorized invoices for reprinting a completed route with read access", async () => {
    const authorized = sale(3, {
      arca_status: "authorized",
      invoice_number: "FC-3",
    });
    readSheet.mockResolvedValue({
      status: "COMPLETED",
      scheduled_date: "2026-12-09",
      sales: [sale(1), authorized, sale(4, { invoice_number: "MANUAL" })],
    });
    expect(await listRouteSheetInvoicePdfsAction(route)).toEqual({
      success: true,
      scheduledDate: "2026-12-09",
      invoices: [{ id: authorized.id, label: "FC-3" }],
    });
    expect(assertCanIssue).not.toHaveBeenCalled();
  });
});
