import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSaleDetailPdfLinkedRemittances } from "./sale-detail-pdf-dispatch.service";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const sale = { id: "sale-a", organization_id: "org-a" };
const dispatchedAt = "2026-12-29T13:00:00Z";

function query(data: unknown) {
  const result = { data, error: null };
  const builder = Object.assign(Promise.resolve(result), {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    is: vi.fn(() => builder),
    in: vi.fn(() => builder),
    order: vi.fn(() => builder),
    maybeSingle: async () => result,
  });
  return builder;
}

function mockSession(parentId: string | null) {
  const parent = query(parentId ? { id: parentId } : null);
  const children = query([{ id: "child-1" }, { id: "child-2" }]);
  const orders = vi.fn().mockReturnValueOnce(parent).mockReturnValue(children);
  const batches = query([
    {
      dispatch_group_id: "batch-a",
      documents: [
        { document_number: "R-41", status: "ISSUED" },
        { document_number: "R-42", status: "ISSUED" },
        { document_number: "R-43", status: "VOIDED" },
      ],
    },
    {
      dispatch_group_id: "batch-b",
      documents: [{ document_number: "R-44", status: "ISSUED" }],
    },
  ]);
  const events = query([
    {
      dispatch_group_id: "batch-a",
      remito_number: "R-41",
      dispatched_at: dispatchedAt,
    },
    {
      dispatch_group_id: "batch-a",
      remito_number: "R-41",
      dispatched_at: dispatchedAt,
    },
    {
      dispatch_group_id: null,
      remito_number: "R-40",
      dispatched_at: "2026-12-28T13:00:00Z",
    },
  ]);
  const from = vi.fn((table: string) => {
    if (table === "orders") {
      return orders();
    }
    return table === "order_remittance_batches" ? batches : events;
  });
  createClient.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: { id: "seller-a" } } }) },
    rpc: async () => ({ data: ["orders.read"] }),
    from,
  });
  return { parent, children, batches, events, from };
}

describe("remitos asociados al PDF de venta", () => {
  beforeEach(() => vi.resetAllMocks());

  it("lectura limitada al pedido propio: incluye los documentos del lote, no sus eventos representativos", async () => {
    const { parent, children, batches, events } = mockSession("parent-1");
    const references = await getSaleDetailPdfLinkedRemittances("mi-org", sale);

    expect(parent.eq).toHaveBeenCalledWith("organization_id", "org-a");
    expect(parent.eq).toHaveBeenCalledWith("sales_order_id", "sale-a");
    expect(parent.eq).toHaveBeenCalledWith("created_by", "seller-a");
    expect(children.eq).toHaveBeenCalledWith("organization_id", "org-a");
    expect(children.eq).toHaveBeenCalledWith("parent_order_id", "parent-1");
    expect(batches.eq).toHaveBeenCalledWith("organization_id", "org-a");
    expect(batches.eq).toHaveBeenCalledWith("parent_order_id", "parent-1");
    expect(events.in).toHaveBeenCalledWith("order_id", [
      "parent-1",
      "child-1",
      "child-2",
    ]);
    expect(references).toEqual([
      { number: "R-40", dispatchedAt: "2026-12-28T13:00:00Z" },
      { number: "R-41", dispatchedAt },
      { number: "R-42", dispatchedAt },
      { number: "R-44", dispatchedAt: null },
    ]);
  });

  it("no busca ni expone despachos cuando el pedido vinculado no es accesible", async () => {
    const { from } = mockSession(null);
    expect(await getSaleDetailPdfLinkedRemittances("mi-org", sale)).toEqual([]);
    expect(from.mock.calls).toEqual([["orders"]]);
  });
});
