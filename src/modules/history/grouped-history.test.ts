import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  client: vi.fn(),
  org: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }));
vi.mock("@/modules/organizations/service/organizations.service", () => ({
  getOrganizationBySlug: mocks.org,
}));

import {
  collectGroupedExport,
  groupedExportContent,
  type HistoryGroupDocument,
  historyPartyExportFileName,
} from "./grouped-history";
import {
  getHistoryGroupDocuments,
  getHistoryGroups,
} from "./grouped-history.service";

describe("history grouping requests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.org.mockResolvedValue({ id: "org-1" });
    mocks.client.mockResolvedValue({ rpc: mocks.rpc });
    mocks.rpc.mockResolvedValue({
      data: { data: [], totalCount: 0, documentCount: 0 },
      error: null,
    });
  });

  it("paginates groups and applies the same filters to lazy-loaded documents", async () => {
    const filters = {
      search: 'Hotel "Norte"',
      documentCode: "FC",
      dateFrom: "2020-01-01",
      dateTo: "2026-11-25",
      settlementStatus: "PARTIAL" as const,
    };
    await getHistoryGroups({
      orgSlug: "org",
      kind: "purchases",
      filters,
      page: 3,
      pageSize: 20,
    });
    expect(mocks.rpc).toHaveBeenLastCalledWith(
      "get_chess_purchase_history_groups",
      {
        p_org: "org-1",
        p_status: "PARTIAL",
        p_search: filters.search,
        p_type: "FC",
        p_from: filters.dateFrom,
        p_to: filters.dateTo,
        p_offset: 40,
        p_limit: 20,
      }
    );
    await getHistoryGroupDocuments({
      orgSlug: "org",
      kind: "purchases",
      filters,
      partyKeys: ["code:1"],
      offset: 20,
    });
    expect(mocks.rpc).toHaveBeenLastCalledWith(
      "get_chess_purchase_history_group_documents",
      {
        p_org: "org-1",
        p_status: "PARTIAL",
        p_search: filters.search,
        p_type: "FC",
        p_from: filters.dateFrom,
        p_to: filters.dateTo,
        p_party_keys: ["code:1"],
        p_offset: 20,
        p_limit: 20,
      }
    );
  });

  it("limits a page export to the chosen groups instead of only expanded rows", async () => {
    await getHistoryGroupDocuments({
      orgSlug: "org",
      kind: "sales",
      filters: {},
      partyKeys: ["code:1", "code:2"],
      offset: 500,
      limit: 500,
    });
    expect(mocks.rpc.mock.calls[0][1]).toMatchObject({
      p_party_keys: ["code:1", "code:2"],
      p_offset: 500,
      p_limit: 500,
    });
    await getHistoryGroupDocuments({
      orgSlug: "org",
      kind: "sales",
      filters: {},
    });
    expect(mocks.rpc.mock.calls[1][1].p_party_keys).toBeNull();
  });

  it("handles denied access without returning grouped data", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "Sin permiso" },
    });
    expect(
      await getHistoryGroups({
        orgSlug: "org",
        kind: "sales",
        filters: {},
        page: 1,
        pageSize: 20,
      })
    ).toBeNull();
    await expect(
      getHistoryGroupDocuments({ orgSlug: "org", kind: "sales", filters: {} })
    ).rejects.toThrow("Sin permiso");
  });

  it("rejects oversized batches before calling the database", async () => {
    await expect(
      getHistoryGroupDocuments({
        orgSlug: "org",
        kind: "sales",
        filters: {},
        limit: 501,
      })
    ).rejects.toThrow();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("grouped exports", () => {
  const document = {
    id: "doc-1",
    party_name: "Proveedor",
    document_name: "Minuta de ingreso",
    printed_number: "MI 1",
    document_date: "2026-01-01",
    classification: "No fiscal",
    currency: "ARS",
    total_amount: -100,
    signed_amount: -100,
    purchase_amount: 0,
    settlement_label: "Sin conciliar",
    payment_references: ["OP 1", "OP 2"],
  } as HistoryGroupDocument;

  it("keeps numeric signs and payment references in a purchase export", () => {
    const { headers, rows } = groupedExportContent("purchases", [document]);
    expect(headers).toHaveLength(rows[0].length);
    expect(rows[0].slice(6)).toEqual([
      -100,
      -100,
      "Sin conciliar",
      0,
      "OP 1; OP 2",
      null,
      null,
      null,
    ]);
  });

  it("names per-party exports with the CHESS code and export date", () => {
    const date = new Date("2026-11-30T15:00:00Z");
    expect(historyPartyExportFileName("sales", "code:12345", date)).toBe(
      "ventas-historicas-12345-2026-11-30"
    );
    expect(historyPartyExportFileName("purchases", "unlinked", date)).toBe(
      "compras-historicas-sin-cliente-2026-11-30"
    );
    expect(historyPartyExportFileName("sales", "code:12/34", date)).toBe(
      "ventas-historicas-12-34-2026-11-30"
    );
  });

  it("collects every batch and fails rather than exporting partial data", async () => {
    const result = await collectGroupedExport((offset) =>
      Promise.resolve({
        data: [{ ...document, id: `doc-${offset}` }],
        totalCount: 2,
      })
    );
    expect(result.map((row) => row.id)).toEqual(["doc-0", "doc-1"]);
    await expect(
      collectGroupedExport((offset) =>
        Promise.resolve({ data: offset === 0 ? [document] : [], totalCount: 2 })
      )
    ).rejects.toThrow("incompleta");
  });
});
