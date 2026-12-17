"use server";

import { z } from "zod";
import {
  buildPosReport,
  type PosReport,
  PosReportError,
  resolvePosReportAccess,
} from "./pos-reports.service";

type Fail = { success: false; error: string };

const rangeSchema = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine((r) => r.from <= r.to, "La fecha desde es posterior a la hasta")
  .refine(
    (r) => Date.parse(r.to) - Date.parse(r.from) <= 400 * 86_400_000,
    "Elegí un período de hasta 13 meses"
  );

function fail(error: unknown, fallback: string): Fail {
  if (error instanceof PosReportError || error instanceof z.ZodError) {
    return {
      success: false,
      error:
        error instanceof z.ZodError
          ? (error.issues[0]?.message ?? fallback)
          : error.message,
    };
  }
  console.error("Reportes del local:", error);
  return { success: false, error: fallback };
}

/** Tablero, productos, caja y alertas del local para el período. */
export async function getPosReportAction(
  orgSlug: string,
  input: { from: string; to: string }
): Promise<{ success: true; report: PosReport } | Fail> {
  try {
    const range = rangeSchema.parse(input);
    const access = await resolvePosReportAccess(orgSlug);
    return { success: true, report: await buildPosReport(access, range) };
  } catch (error) {
    return fail(error, "No pude armar los reportes del local.");
  }
}

/**
 * Conclusiones de RHINO: llegan con IA Comercial (rama
 * feat/inteligencia-comercial). Mientras tanto el botón no se muestra.
 */
export async function explainPosReportAction(
  _orgSlug: string,
  _input: { from: string; to: string }
): Promise<{ success: true; text: string } | Fail> {
  return await Promise.resolve(
    fail(
      new PosReportError("Las conclusiones de RHINO llegan con IA Comercial."),
      "No disponible."
    )
  );
}
