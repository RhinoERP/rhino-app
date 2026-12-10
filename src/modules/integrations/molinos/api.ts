import type { SigEtlProvider } from "./config";

const BASES = {
  MOLINOS: {
    develop: "https://develop.sigetl.com/etl/molinos/modules/importaciones",
    secure: "https://secure.sigetl.com/etl/molinos/modules/importaciones",
  },
  PERNOD: {
    develop:
      "https://develop.sigetl.com/etl/pernodricard/modules/importaciones",
    secure: "https://secure.sigetl.com/etl/pernodricard/modules/importaciones",
  },
} as const;
const NUMBER = /^\d+$/;
const ERROR_STATE = /error|rechaz|fall|invalid|failed/i;

export type MolinosEnvironment = "develop" | "secure";
export type MolinosUpload = { importNumber: number; result: unknown };

export async function uploadSigEtl(
  file: { name: string; content: string },
  distributor: string,
  environment: MolinosEnvironment,
  provider: SigEtlProvider
): Promise<MolinosUpload> {
  if (
    environment === "secure" &&
    process.env[`${provider}_PRODUCTION_ENABLED`] !== "true"
  ) {
    throw new Error(`Producción ${provider} deshabilitada`);
  }
  const token =
    environment === "develop"
      ? process.env[`${provider}_TEST_TOKEN`]
      : process.env[`${provider}_PRODUCTION_TOKEN`];
  if (!token) {
    throw new Error(`Falta token de ${provider} para ${environment}`);
  }
  const base = BASES[provider][environment];
  const headers = { "X-Auth-Token": token };
  const ingreso = await fetch(
    `${base}/ingreso.php?nombre=${encodeURIComponent(file.name)}`,
    {
      method: "POST",
      headers: { ...headers, "Content-Type": "text/plain" },
      body: file.content,
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    }
  );
  const body = (await ingreso.text()).trim();
  if (!ingreso.ok) {
    throw new Error(
      `Ingreso ${provider} (${ingreso.status}): ${body.slice(0, 1000)}`
    );
  }
  if (
    !(NUMBER.test(body) && Number.isSafeInteger(Number(body))) ||
    Number(body) <= 0
  ) {
    throw new Error(
      `Ingreso ${provider} no devolvió número de importación válido: ${body.slice(0, 1000)}`
    );
  }
  const importNumber = Number(body);
  const procesar = await fetch(
    `${base}/procesar_api.php?impnum=${importNumber}&discod=${encodeURIComponent(distributor)}`,
    {
      method: "POST",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(120_000),
    }
  );
  const responseText = await procesar.text();
  if (!procesar.ok) {
    throw new Error(
      `${provider} importación ${importNumber}: error al procesar (${procesar.status}): ${responseText.slice(0, 2000)}`
    );
  }
  let result: unknown;
  try {
    result = JSON.parse(responseText);
  } catch {
    throw new Error(
      `${provider} importación ${importNumber}: respuesta de procesamiento no es JSON`
    );
  }
  if (
    !result ||
    typeof result !== "object" ||
    !("estado" in result) ||
    typeof result.estado !== "string" ||
    ERROR_STATE.test(result.estado) ||
    ("errores" in result &&
      Array.isArray(result.errores) &&
      result.errores.length > 0)
  ) {
    throw new Error(
      `${provider} importación ${importNumber}: respuesta con errores: ${responseText.slice(0, 2000)}`
    );
  }
  return { importNumber, result };
}

export function uploadMolinos(
  file: { name: string; content: string },
  distributor: string,
  environment: MolinosEnvironment
): Promise<MolinosUpload> {
  return uploadSigEtl(file, distributor, environment, "MOLINOS");
}
