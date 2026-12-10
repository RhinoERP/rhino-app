import { afterEach, describe, expect, it } from "vitest";
import { assertExportWindow } from "./export-window";

const providers = ["MOET", "MOLINOS", "PERNOD"] as const;
const saved = Object.fromEntries(
  providers.map((provider) => [
    provider,
    process.env[`${provider}_EXPORT_START_DATE`],
  ])
);
afterEach(() => {
  for (const provider of providers) {
    const key = `${provider}_EXPORT_START_DATE`;
    if (saved[provider] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = saved[provider];
    }
  }
});

describe("barrera de fecha de proveedor", () => {
  for (const provider of providers) {
    it(`${provider} falla cerrado sin fecha o con fecha inválida`, () => {
      delete process.env[`${provider}_EXPORT_START_DATE`];
      expect(() => assertExportWindow(provider, "2026-12-10")).toThrow(
        "Falta una fecha"
      );
      process.env[`${provider}_EXPORT_START_DATE`] = "2026-02-30";
      expect(() => assertExportWindow(provider, "2026-12-10")).toThrow(
        "Falta una fecha"
      );
    });

    it(`${provider} rechaza períodos anteriores y permite el mismo día`, () => {
      process.env[`${provider}_EXPORT_START_DATE`] = "2026-12-10";
      expect(() => assertExportWindow(provider, "2026-12-01")).toThrow(
        "anteriores"
      );
      expect(() => assertExportWindow(provider, "2026-12-10")).not.toThrow();
    });
  }
});
