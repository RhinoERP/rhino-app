"use server";

import { z } from "zod";
import { createAiMessage } from "@/modules/commercial-ai/service/ai-client";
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

/** Conclusiones de RHINO sobre el período (si la empresa tiene IA Comercial). */
export async function explainPosReportAction(
  orgSlug: string,
  input: { from: string; to: string }
): Promise<{ success: true; text: string } | Fail> {
  try {
    const range = rangeSchema.parse(input);
    const access = await resolvePosReportAccess(orgSlug);
    if (!access.aiEnabled) {
      throw new PosReportError(
        "Las conclusiones de RHINO necesitan IA Comercial activa."
      );
    }
    const report = await buildPosReport(access, range);
    const payload = {
      periodo: report.range,
      ventas: report.kpis,
      periodo_anterior: report.previousKpis,
      mismo_periodo_año_anterior: report.lastYearKpis,
      hora_pico: report.time.peakHour,
      mejor_franja: report.time.bestWindow,
      mejor_dia_semana: report.time.bestWeekday,
      top_productos: report.products.products.slice(0, 10),
      familias: report.products.categories.slice(0, 10),
      productos_80_20: report.products.pareto,
      medios_de_pago: report.payments,
      cajeros: report.cashiers,
      caja: {
        faltantes: report.cash.shortage,
        sobrantes: report.cash.surplus,
        por_cajero: report.cash.byCashier,
      },
      alertas: report.alerts.map((a) => a.title),
    };
    const result = await createAiMessage({
      meter: {
        organizationId: access.organizationId,
        userId: access.userId,
        userName: "Reportes del local",
        feature: "reporte",
      },
      system:
        'Sos RHINO, el analista de un comercio con venta al público (almacén, fiambrería, supermercado). Te paso los números del período ya calculados. Escribí en español rioplatense, con voseo, 4 a 6 viñetas ("- "): cómo vino la venta contra el período anterior y el año pasado, ticket promedio y cantidad de tickets, horarios y días fuertes, qué productos y familias mueven el negocio y con qué margen, la caja (faltantes) y las alertas. Cerrá con 1 o 2 acciones concretas. Usá **negrita** para lo clave y montos abreviados ($1,2M, $350k). No inventes nada que no esté en los datos. Máximo 170 palabras.',
      messages: [{ role: "user", content: JSON.stringify(payload) }],
      maxTokens: 3000,
    });
    if (!(result.ok && result.text.trim())) {
      throw new PosReportError("No pude analizar el período. Probá de nuevo.");
    }
    return { success: true, text: result.text };
  } catch (error) {
    return fail(error, "No pude analizar el período.");
  }
}
