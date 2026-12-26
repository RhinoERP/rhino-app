import { describe, expect, it, vi } from "vitest";

vi.mock("../../../db/client", () => ({ db: {} }));

import { allocateEndorsedChecks } from "../treasury-group-endorsement";

const accounts = [
  { id: "older", pending_balance: "700", due_date: new Date("2026-12-01") },
  { id: "newer", pending_balance: "300", due_date: new Date("2026-12-02") },
];

describe("distribución de cheques endosados", () => {
  it("distribuye un cheque físico entre dos facturas y calcula el saldo a favor", () => {
    const allocations = allocateEndorsedChecks(
      [{ id: "check", importe: "1100" }],
      accounts
    );
    expect(
      allocations.map((row) => [
        row.checkId,
        row.accountId,
        row.amount.toNumber(),
        row.applied.toNumber(),
      ])
    ).toEqual([
      ["check", "older", 700, 700],
      ["check", "newer", 400, 300],
    ]);
  });
  it("conserva el importe exacto y el origen de cada cheque", () => {
    const allocations = allocateEndorsedChecks(
      [
        { id: "a", importe: "600.01" },
        { id: "b", importe: "399.99" },
        { id: "c", importe: "100" },
      ],
      accounts
    );
    expect(
      allocations.map((row) => [
        row.checkId,
        row.accountId,
        row.amount.toNumber(),
        row.applied.toNumber(),
      ])
    ).toEqual([
      ["a", "older", 600.01, 600.01],
      ["b", "older", 99.99, 99.99],
      ["b", "newer", 300, 300],
      ["c", "newer", 100, 0],
    ]);
  });
});
