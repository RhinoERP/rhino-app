import { describe, expect, it } from "vitest";
import {
  DEFAULT_STAGES,
  goalChecks,
  groupRows,
  indexFacts,
  monthlySeries,
  pendingAt,
  promiseRows,
  promiseSummary,
  realCollectionDays,
  snapshotAt,
  stageCustomers,
  stageFor,
} from "./collections";
import type { PaymentFact, ReceivableFact } from "./loaders";

const base = {
  cliente: "Almacén Ana",
  vendedorId: "v1",
  vendedor: "Brian",
  localidad: "Pilar",
};

const receivables: ReceivableFact[] = [
  // Factura de $1000 del 1/10, vence 31/10, cobrada el 20/11.
  {
    ...base,
    id: "a",
    customerId: "c1",
    issued: "2026-10-01",
    due: "2026-10-31",
    total: 1000,
    pending: 0,
  },
  // Factura de $500 del 1/12, vence 15/12, sin cobrar.
  {
    ...base,
    id: "b",
    customerId: "c1",
    issued: "2026-12-01",
    due: "2026-12-15",
    total: 500,
    pending: 500,
  },
  // Otro cliente: $300 del 20/12, vence 20/01.
  {
    ...base,
    id: "c",
    customerId: "c2",
    cliente: "Kiosco Beto",
    localidad: "Escobar",
    vendedor: "Emi",
    vendedorId: "v2",
    issued: "2026-12-20",
    due: "2027-01-20",
    total: 300,
    pending: 300,
  },
];

const payments: PaymentFact[] = [
  { receivableId: "a", customerId: "c1", date: "2026-11-20", amount: 1000 },
];

const idx = indexFacts(receivables, payments);
const TODAY = "2026-12-30";

describe("saldos históricos", () => {
  it("reconstruye lo pendiente a una fecha sumando lo cobrado después", () => {
    expect(pendingAt(idx, receivables[0], "2026-11-10")).toBe(1000);
    expect(pendingAt(idx, receivables[0], "2026-11-20")).toBe(0);
    expect(pendingAt(idx, receivables[1], "2026-11-30")).toBe(0);
  });

  it("vencido y DSO a una fecha", () => {
    const nov10 = snapshotAt(idx, "2026-11-10");
    expect(nov10.saldo).toBe(1000);
    expect(nov10.vencido).toBe(1000);
    const now = snapshotAt(idx, TODAY);
    expect(now.saldo).toBe(800);
    expect(now.vencido).toBe(500);
    // Ventas de 90 días = 500 + 300 → DSO = 800 / 800 × 90.
    expect(now.dso).toBeCloseTo(90);
  });

  it("días reales de cobro ponderados", () => {
    expect(realCollectionDays(idx, "2026-11-01", "2026-11-30")).toBe(50);
  });
});

describe("mes a mes", () => {
  it("proyectado vs cobrado", () => {
    const months = monthlySeries(idx, TODAY, 3);
    const nov = months.find((m) => m.month === "2026-11");
    expect(nov?.proyectado).toBe(1000);
    expect(nov?.cobradoProyectado).toBe(1000);
    expect(nov?.efectividad).toBe(1);
    const dec = months.find((m) => m.month === "2026-12");
    expect(dec?.proyectado).toBe(500);
    expect(dec?.efectividad).toBe(0);
  });
});

describe("agrupado", () => {
  it("por vendedor ordena por vencido", () => {
    const rows = groupRows(idx, TODAY, "vendedor");
    expect(rows[0]).toMatchObject({ key: "Brian", vencido: 500 });
    expect(rows[1]).toMatchObject({ key: "Emi", vencido: 0, saldo: 300 });
  });
});

describe("etapas y compromisos", () => {
  it("elige la etapa por días de vencido", () => {
    expect(stageFor(0, DEFAULT_STAGES)).toBeNull();
    expect(stageFor(15, DEFAULT_STAGES)?.label).toBe("Llamado");
    expect(stageFor(90, DEFAULT_STAGES)?.label).toBe("Bloqueo");
  });

  it("clientes en gestión con su compromiso abierto", () => {
    const promises = promiseRows(
      idx,
      [
        {
          id: "p1",
          customerId: "c1",
          cliente: "Almacén Ana",
          vendedor: "Brian",
          amount: 500,
          date: "2027-01-05",
          createdAt: "2026-12-28",
          note: null,
          createdBy: "Brian",
          cancelled: false,
        },
      ],
      TODAY
    );
    const stages = stageCustomers(idx, TODAY, DEFAULT_STAGES, promises);
    expect(stages).toHaveLength(1);
    expect(stages[0]).toMatchObject({
      cliente: "Almacén Ana",
      diasVencido: 15,
      vencido: 500,
    });
    expect(stages[0].stage.label).toBe("Llamado");
    expect(stages[0].promise?.id).toBe("p1");
  });

  it("compromiso cumplido, incumplido o pendiente", () => {
    const p = {
      customerId: "c1",
      cliente: "Ana",
      vendedor: "Brian",
      note: null,
      createdBy: "Brian",
      cancelled: false,
    };
    const rows = promiseRows(
      idx,
      [
        {
          ...p,
          id: "ok",
          amount: 1000,
          date: "2026-11-25",
          createdAt: "2026-11-15",
        },
        {
          ...p,
          id: "no",
          amount: 500,
          date: "2026-12-20",
          createdAt: "2026-12-16",
        },
        {
          ...p,
          id: "ya",
          amount: 500,
          date: "2027-01-10",
          createdAt: "2026-12-29",
        },
      ],
      TODAY
    );
    expect(rows.map((r) => [r.id, r.status])).toEqual([
      ["ok", "cumplido"],
      ["no", "incumplido"],
      ["ya", "pendiente"],
    ]);
    expect(promiseSummary(rows).cumplimiento).toBe(0.5);
  });
});

describe("objetivos", () => {
  it("compara contra lo cargado", () => {
    const checks = goalChecks(
      { overdueMax: 400, overduePctMax: null, dsoMax: 120 },
      snapshotAt(idx, TODAY)
    );
    expect(checks.map((c) => [c.key, c.ok])).toEqual([
      ["overdue", false],
      ["dso", true],
    ]);
  });
});
