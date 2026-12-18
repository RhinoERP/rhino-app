import { describe, expect, it } from "vitest";
import { moetFtpPort } from "./ftp-port";

describe("puerto FTP Moët", () => {
  it("usa 21 por defecto y permite puertos configurados", () => {
    expect(moetFtpPort(undefined)).toBe(21);
    expect(moetFtpPort("2222")).toBe(2222);
  });

  it.each([
    "",
    "0",
    "65536",
    "-1",
    "22.5",
    "22x",
    " 2222",
  ])("rechaza el puerto inválido %s", (value) => {
    expect(() => moetFtpPort(value)).toThrow("MOET_FTP_PORT");
  });
});
