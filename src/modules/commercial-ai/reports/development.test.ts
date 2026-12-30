import { describe, expect, it } from "vitest";
import {
  coverage,
  monthlyCustomers,
  penetration,
  productivity,
  retentionSummary,
} from "./development";

const sale = (cliente_id: string, fecha: string, neto = 100, extra = {}) => ({
  cliente_id,
  cliente: cliente_id.toUpperCase(),
  fecha,
  neto,
  vendedor: "Brian",
  vendedor_id: "v1",
  localidad: "Pilar",
  ...extra,
});

const TODAY = "2026-12-30";

describe("clientes mes a mes", () => {
  it("separa nuevos, recuperados, perdidos y retención", () => {
    const rows = [
      sale("a", "2026-09-10"),
      sale("a", "2026-10-10"),
      sale("b", "2026-10-12"),
      sale("a", "2026-11-05"),
      sale("b", "2026-12-03"),
      sale("c", "2026-12-04"),
    ];
    const months = monthlyCustomers(rows, TODAY, 3);
    const nov = months.find((m) => m.month === "2026-11");
    expect(nov).toMatchObject({ activos: 1, perdidos: 1, retencion: 0.5 });
    const dec = months.find((m) => m.month === "2026-12");
    expect(dec).toMatchObject({
      activos: 2,
      nuevos: 1,
      recuperados: 1,
      perdidos: 1,
      retencion: 0,
    });
  });
});

describe("retención a 90 días", () => {
  it("compara los 90 días previos con los últimos 90", () => {
    const rows = [
      sale("a", "2026-08-01", 500),
      sale("a", "2026-11-01"),
      sale("b", "2026-08-15", 900),
      sale("c", "2026-12-01"),
      sale("d", "2026-03-01"),
      sale("d", "2026-12-10"),
    ];
    const r = retentionSummary(rows, TODAY);
    expect(r.activosPrevios).toBe(2);
    expect(r.retenidos).toBe(1);
    expect(r.retencion).toBe(0.5);
    expect(r.nuevos90).toBe(1);
    expect(r.recuperados90).toBe(1);
    expect(r.lost[0]).toMatchObject({ customerId: "b", ventaAnterior: 900 });
  });
});

describe("cobertura, distribución y productividad", () => {
  const customers = [
    { cliente_id: "a", localidad: "Pilar", vendedor: "Brian" },
    { cliente_id: "b", localidad: "Pilar", vendedor: "Brian" },
    { cliente_id: "c", localidad: "Escobar", vendedor: "Emi" },
  ];
  const sales = [sale("a", "2026-12-01", 300), sale("a", "2026-12-15", 100)];

  it("cobertura por zona", () => {
    const rows = coverage(customers, sales, TODAY, "localidad");
    expect(rows[0]).toMatchObject({
      key: "Pilar",
      cartera: 2,
      activos: 1,
      cobertura: 0.5,
    });
  });

  it("penetración por marca y productos por cliente", () => {
    const lines = [
      { cliente_id: "a", producto_id: "p1", marca: "Tybo", importe: 100 },
      { cliente_id: "a", producto_id: "p2", marca: "Cremac", importe: 50 },
      { cliente_id: "b", producto_id: "p1", marca: "Tybo", importe: 80 },
    ];
    const r = penetration(lines, "marca");
    expect(r.activos).toBe(2);
    expect(r.skusPorCliente).toBe(1.5);
    expect(r.rows[0]).toMatchObject({
      key: "Tybo",
      clientes: 2,
      penetracion: 1,
    });
    expect(r.rows[1]).toMatchObject({ key: "Cremac", penetracion: 0.5 });
  });

  it("productividad por vendedor con acciones", () => {
    const rows = productivity({
      sales,
      customers,
      activity: [
        { vendedor: "Brian", fecha: "2026-12-02" },
        { vendedor: "Brian", fecha: "2026-12-20" },
      ],
      from: "2026-12-01",
      to: TODAY,
      field: "vendedor",
    });
    expect(rows[0]).toMatchObject({
      key: "Brian",
      venta: 400,
      ventas: 2,
      clientes: 1,
      cartera: 2,
      ventaPorCliente: 400,
      ticket: 200,
      acciones: 2,
      ventaPorAccion: 200,
    });
  });
});
