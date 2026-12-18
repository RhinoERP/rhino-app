import { describe, expect, it } from "vitest";
import { shrinkageView } from "./costs";
import {
  approvalMessage,
  approvalReason,
  DEFAULT_MOTIVES,
  daysToExpiry,
  isExpired,
  motiveByName,
  type ShrinkageMotive,
  suggestedMotive,
  targetStatus,
} from "./shrinkage";

const motives: ShrinkageMotive[] = DEFAULT_MOTIVES.map((m, i) => ({
  ...m,
  id: `m${i}`,
  isActive: true,
}));

describe("approvalReason", () => {
  const base = {
    value: 50_000,
    motive: { restricted: false, approvalThreshold: null },
    settings: { approvalThreshold: 100_000 },
    canApprove: false,
  };

  it("se aplica directo si no llega al monto", () => {
    expect(approvalReason(base)).toBeNull();
  });

  it("queda pendiente desde el monto general", () => {
    expect(approvalReason({ ...base, value: 100_000 })).toContain("monto");
  });

  it("el monto del motivo pisa al general", () => {
    expect(
      approvalReason({
        ...base,
        motive: { restricted: false, approvalThreshold: 10_000 },
      })
    ).not.toBeNull();
  });

  it("monto 0 = nunca pide aprobación", () => {
    expect(
      approvalReason({
        ...base,
        value: 9e9,
        settings: { approvalThreshold: 0 },
      })
    ).toBeNull();
  });

  it("motivo restringido siempre pide aprobación", () => {
    expect(
      approvalReason({
        ...base,
        value: 1,
        motive: { restricted: true, approvalThreshold: null },
      })
    ).toContain("administrador");
  });

  it("el administrador nunca queda pendiente", () => {
    expect(
      approvalReason({
        ...base,
        value: 9e9,
        motive: { restricted: true, approvalThreshold: 1 },
        canApprove: true,
      })
    ).toBeNull();
  });
});

describe("vencimientos", () => {
  it("vencido es antes de hoy, no hoy", () => {
    expect(isExpired("2026-12-17", "2026-12-18")).toBe(true);
    expect(isExpired("2026-12-18", "2026-12-18")).toBe(false);
    expect(isExpired(null, "2026-12-18")).toBe(false);
  });

  it("días al vencimiento", () => {
    expect(daysToExpiry("2026-12-25", "2026-12-18")).toBe(7);
    expect(daysToExpiry("2026-12-15", "2026-12-18")).toBe(-3);
  });

  it("sugiere Vencido para un lote vencido", () => {
    expect(suggestedMotive(motives, true)?.code).toBe("vencido");
    expect(suggestedMotive(motives, false)).toBeNull();
  });
});

describe("reporte", () => {
  it("encuentra el motivo sin importar acentos ni mayúsculas", () => {
    expect(motiveByName(motives, "rotura o dano")?.code).toBe("rotura");
  });

  it("merma sobre ventas contra el objetivo", () => {
    expect(targetStatus(1500, 100_000, 1)).toEqual({ pct: 1.5, over: true });
    expect(targetStatus(500, 100_000, 1).over).toBe(false);
    expect(targetStatus(500, 0, 1).pct).toBeNull();
  });

  it("agrupa por tipo y usuario y suma lo perdido", () => {
    const row = {
      date: "2026-12-10T10:00:00Z",
      productId: "p",
      product: "Queso",
      category: "Quesos",
      warehouse: "Central",
      detail: null,
    };
    const view = shrinkageView([
      {
        ...row,
        id: "1",
        motive: "Vencido",
        kind: "normal",
        user: "Ana",
        qty: -2,
        value: -200,
      },
      {
        ...row,
        id: "2",
        motive: "Rotura o daño",
        kind: "anormal",
        user: "Ana",
        qty: -1,
        value: -300,
      },
      { ...row, id: "3", motive: "Otros", qty: 5, value: 50 },
    ]);
    expect(view.qtyLost).toBe(3);
    expect(view.byKind.map((g) => [g.key, g.loss])).toEqual([
      ["Evitable", 300],
      ["Normal", 200],
      ["Sin clasificar", 0],
    ]);
    expect(view.byUser[0]).toMatchObject({ key: "Ana", loss: 500, count: 2 });
  });

  it("arma el aviso para el administrador", () => {
    const text = approvalMessage({
      userName: "Brian",
      product: "Tybo",
      qty: "3 kg",
      motive: "Rotura o daño",
      value: "$ 25.000",
      note: "se cayó",
      link: "https://x/costos",
    });
    expect(text).toContain("Brian cargó 3 kg de Tybo");
    expect(text).toContain("(se cayó)");
    expect(text).toContain("https://x/costos");
  });
});
