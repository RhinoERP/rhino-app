import { NextResponse } from "next/server";
import { runDashboardSchedules } from "@/modules/commercial-ai/reports/dashboard-delivery.service";
import { runDueReportSchedules } from "@/modules/commercial-ai/reports/report-delivery.service";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Reportes programados y tablero diario por WhatsApp (Vercel Cron, cada
 * hora). Manda lo que toca en esta hora argentina. Vercel manda `Authorization: Bearer CRON_SECRET`.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const now = new Date();
  const [reportes, tablero] = await Promise.all([
    runDueReportSchedules(now),
    runDashboardSchedules(now),
  ]);
  return NextResponse.json({ reportes, tablero });
}
