import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ client: vi.fn(), organization: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }));
vi.mock("@/modules/organizations/service/organizations.service", () => ({
  getOrganizationBySlug: mocks.organization,
}));

import { collectPurchaseHistoryExport } from "../chess-history";
import {
  getPurchaseHistoryDetail,
  getPurchaseHistoryExport,
  getPurchaseHistoryPage,
  getPurchasePaymentMovementsPage,
} from "./chess-purchase-history.service";

function database({
  count = 1,
  permitted = true,
  failAtOffset = -1,
}: {
  count?: number;
  permitted?: boolean;
  failAtOffset?: number;
} = {}) {
  const requests: URL[] = [];
  const fetcher = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input));
    requests.push(url);
    if (url.pathname.includes("/rpc/")) {
      return Promise.resolve(Response.json(permitted));
    }
    const from = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number(url.searchParams.get("limit") ?? 20);
    if (from === failAtOffset) {
      return Promise.resolve(
        Response.json({ message: "database failure" }, { status: 500 })
      );
    }
    const length = Math.max(0, Math.min(limit, count - from));
    const rows = Array.from({ length }, (_, i) => ({
      id: `doc-${from + i}`,
      supplier_name: "Hotel Sheraton",
      document_code: "FC",
    }));
    return Promise.resolve(
      Response.json(rows, {
        headers: {
          "Content-Type": "application/json",
          "Content-Range": `${from}-${from + length - 1}/${count}`,
        },
      })
    );
  });
  mocks.client.mockResolvedValue(
    createClient("https://example.supabase.co", "test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fetcher },
    })
  );
  return requests;
}

describe("CHESS purchase history uses a chainable PostgREST query", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.organization.mockResolvedValue({ id: "org-1" });
  });

  it("searches all suppliers before applying page offset and sort", async () => {
    const requests = database({ count: 65 });
    const result = await getPurchaseHistoryPage("org", {
      page: 2,
      pageSize: 20,
      search: "SHERATON",
      documentCode: "FC",
      dateFrom: "2020-01-01",
      settlementStatus: "PARTIAL",
    });
    expect(result?.totalCount).toBe(65);
    expect(result?.data).toHaveLength(20);
    const query = requests.find((url) =>
      url.pathname.includes("/historical_purchase_documents")
    );
    expect(query?.searchParams.get("or")).toContain(
      'supplier_name.ilike."%SHERATON%"'
    );
    expect(query?.searchParams.get("offset")).toBe("20");
    expect(query?.searchParams.get("order")).toBe("document_date.desc,id.asc");
    expect(query?.searchParams.get("document_code")).toBe("eq.FC");
    expect(query?.searchParams.get("document_date")).toBe("gte.2020-01-01");
    expect(query?.pathname).toBe(
      "/rest/v1/historical_purchase_documents_reconciled"
    );
    expect(query?.searchParams.get("settlement_status")).toBe("eq.PARTIAL");
    expect(requests).toHaveLength(2);
  });

  it("returns zero rows for a search without matches", async () => {
    database({ count: 0 });
    expect(
      await getPurchaseHistoryPage("org", {
        page: 1,
        pageSize: 20,
        search: "no-match",
      })
    ).toMatchObject({ data: [], totalCount: 0 });
  });

  it("exports more than one server batch with the same filters and stable ordering", async () => {
    const requests = database({ count: 501 });
    const result = await collectPurchaseHistoryExport((offset) =>
      getPurchaseHistoryExport(
        "org",
        {
          search: "SHERATON",
          dateTo: "2026-11-25",
          settlementStatus: "PARTIAL",
        },
        offset
      )
    );
    expect(result).toHaveLength(501);
    const pages = requests.filter((url) => !url.pathname.includes("/rpc/"));
    expect(pages.map((url) => url.searchParams.get("offset"))).toEqual([
      "0",
      "500",
    ]);
    for (const page of pages) {
      expect(page.searchParams.get("or")).toContain("SHERATON");
      expect(page.searchParams.get("document_date")).toBe("lte.2026-11-25");
      expect(page.searchParams.get("organization_id")).toBe("eq.org-1");
      expect(page.searchParams.get("settlement_status")).toBe("eq.PARTIAL");
    }
  });

  it("does not download a partial export if a later page fails", async () => {
    database({ count: 501, failAtOffset: 500 });
    await expect(
      collectPurchaseHistoryExport((offset) =>
        getPurchaseHistoryExport("org", {}, offset)
      )
    ).rejects.toThrow("database failure");
  });

  it("refuses export and list access before querying documents", async () => {
    const requests = database({ permitted: false });
    expect(
      await getPurchaseHistoryPage("org", { page: 1, pageSize: 20 })
    ).toBeNull();
    await expect(getPurchaseHistoryExport("org", {})).rejects.toThrow(
      "No tienes permisos"
    );
    expect(requests.every((url) => url.pathname.includes("/rpc/"))).toBe(true);
  });

  it("paginates advances and exceptions with server-side organization and supplier scope", async () => {
    const requests = database({ count: 70 });
    const result = await getPurchasePaymentMovementsPage("org", {
      page: 2,
      supplierCode: "12",
      matchStatus: "ADVANCE",
    });
    expect(result?.data).toHaveLength(20);
    const url = requests.find((request) =>
      request.pathname.includes("/historical_purchase_payment_movements")
    );
    expect(url?.searchParams.get("organization_id")).toBe("eq.org-1");
    expect(url?.searchParams.get("supplier_chess_code")).toBe("eq.12");
    expect(url?.searchParams.get("match_status")).toBe("eq.ADVANCE");
    expect(url?.searchParams.get("offset")).toBe("50");
    expect(url?.searchParams.get("limit")).toBe("50");
  });

  it("loads only the linked document applications and refuses denied access", async () => {
    const requests = database();
    await getPurchaseHistoryDetail("org", "doc-1");
    const applications = requests.find((url) =>
      url.pathname.includes("/historical_purchase_payment_movements")
    );
    expect(applications?.searchParams.get("historical_document_id")).toBe(
      "eq.doc-1"
    );
    expect(applications?.searchParams.get("organization_id")).toBe("eq.org-1");
    const denied = database({ permitted: false });
    expect(
      await getPurchasePaymentMovementsPage("org", { page: 1 })
    ).toBeNull();
    expect(denied).toHaveLength(1);
  });
});
