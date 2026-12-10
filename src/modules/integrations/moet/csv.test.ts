import { describe, expect, it } from "vitest";
import { bottles, chessCsvBytes, chessPrice, csvForMoet } from "./csv";

describe("CSV Moët", () => {
  it("respeta el orden, el separador, las devoluciones y el escape", () => {
    const csv = csvForMoet("SO", [
      {
        COD_DIST: "123",
        PERIODO: "20261209",
        CLIENTE: "42",
        RAZON_SOCIAL: 'Bodega "Sur"; SA',
        NOMBRE_FANTASIA: "Bodega",
        DIRECCION: "Calle 1",
        COD_POSTAL: "C1000AAA",
        LOCALIDAD: "CABA",
        PROVINCIA: "Buenos Aires",
        MATERIAL: "MHA01",
        CANTIDAD: -12,
        PRECIO: chessPrice(16_108.45),
        RUBRO: "VINERIA",
        CUIT: "20123456789",
        VENDEDOR: "V1",
      },
    ]);
    expect(csv).toContain('42;"Bodega ""Sur""; SA";Bodega');
    expect(
      csv.startsWith("COD_DIST;PERIODO;CLIENTE;RAZON_SOCIAL;RAZON_SOCIAL;")
    ).toBe(true);
    expect(csv).toContain(";MHA01;-12;          16108,45;VINERIA;");
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  it("impide datos inválidos y conversiones fraccionarias", () => {
    expect(() => bottles(3, 0.5)).toThrow("entero");
    expect(bottles(2, 6)).toBe(12);
    expect(() =>
      csvForMoet("ST", [
        {
          COD_DIST: "123",
          MATERIAL: "M1",
          CANTIDAD: -1,
          PERIODO: "202611",
        },
      ])
    ).toThrow("STOCK negativo");
    expect(() =>
      csvForMoet("VE", [
        { COD_DISTRIBUIDOR: "123", VENDEDOR: "=cmd()", COD_VENDEDOR: "V1" },
      ])
    ).toThrow("carácter no permitido");
  });

  it("usa las cabeceras del push real de Chess sin alterar la de vendedores", () => {
    expect(
      csvForMoet("ST", [
        {
          COD_DIST: "22443",
          MATERIAL: "2483",
          CANTIDAD: 0,
          PERIODO: "202611",
        },
      ])
    ).toBe("COD_DIST;MATERIAL;CANTIDAD;PERIODO\r\n22443;2483;0;202611\r\n");
    expect(
      csvForMoet("VE", [
        {
          COD_DISTRIBUIDOR: "22443",
          VENDEDOR: "ZONA 6",
          COD_VENDEDOR: "3",
        },
      ])
    ).toBe("COD_DISTRIBUIDOR;VENDEDOR;COD_VENDEDOR\r\n22443;ZONA 6;3\r\n");
    expect(chessPrice(31_752.08)).toBe("          31752,08");
    expect(chessCsvBytes("RAZÓN\r\n")).toEqual(
      Buffer.from([82, 65, 90, 211, 78, 13, 10])
    );
    expect(() => chessCsvBytes("😀")).toThrow("Latin-1");
  });
});
