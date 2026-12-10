import { describe, expect, it } from "vitest";
import { fixedFile, layouts, molinosFilename, weekRange } from "./format";

describe("formato Molinos", () => {
  it("escribe UTF-8 de ancho fijo por bytes con CRLF", () => {
    const line = fixedFile("zon", [
      { distributor: "123", seller: "v1", name: "Muñoz", branch: 1 },
    ]);
    expect(Buffer.byteLength(line.split("\r\n")[0], "utf8")).toBe(85);
    expect(line.endsWith("\r\n")).toBe(true);
    expect(line.split("\r\n")[0].slice(-5)).toBe("00001");
    expect(layouts.pop.reduce((total, field) => total + field.width, 0)).toBe(
      501
    );
    expect(layouts.sto.reduce((total, field) => total + field.width, 0)).toBe(
      78
    );
    expect(layouts.sal.reduce((total, field) => total + field.width, 0)).toBe(
      216
    );
    expect(layouts.mnc.reduce((total, field) => total + field.width, 0)).toBe(
      61
    );
  });

  it("codifica importes negativos y exige motivo solo para devolución", () => {
    const sale = {
      distributor: "123",
      customer: "c1",
      promotion: "N",
      seller: "v1",
      product: "sku1",
      ean: "7791234567890",
      quantity: -1.25,
      net: -1420.15,
      start: "20261230",
      end: "20261230",
      discount: 0,
      beforeDiscount: -1420.15,
      internalTax: 0,
      branch: 1,
      returnReason: "004",
    };
    const line = fixedFile("sal", [sale]).split("\r\n")[0];
    expect(line.slice(76, 96)).toBe("-0000000000000000125");
    expect(line.slice(96, 120)).toBe("-00000000000001420150000");
    expect(line.slice(213, 216)).toBe("004");
    expect(() => fixedFile("sal", [{ ...sale, returnReason: "" }])).toThrow(
      "motivo"
    );
  });

  it("calcula semana ISO cruzando años y fecha de nombre en Argentina", () => {
    expect(weekRange("2027-01-01")).toEqual({
      monday: "2026-12-28",
      sunday: "2027-01-03",
      week: "532026",
    });
    expect(
      molinosFilename({
        distributor: "12345678",
        branch: "0001",
        date: "2027-01-01",
        kind: "sal",
        now: new Date("2027-01-02T01:30:00Z"),
      })
    ).toBe("12345678-0001-532026-sal-202701012230.txt");
  });

  it("rechaza motivos inválidos y stock negativo antes de enviar", () => {
    expect(() =>
      fixedFile("mnc", [
        {
          distributor: "123",
          customer: "C1",
          seller: "V1",
          date: "20261209",
          branch: 1,
          reason: "999",
        },
      ])
    ).toThrow("motivo de no compra");
    expect(() =>
      fixedFile("sto", [
        {
          distributor: "123",
          product: "A",
          ean: "7791234567890",
          quantity: -1,
          date: "20261209",
          branch: 1,
        },
      ])
    ).toThrow("stock negativo");
  });
});
