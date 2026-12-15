import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runDashboardSchedules } from "@/modules/reports/dashboard-delivery.service";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET;
  const received = request.headers.get("authorization")?.replace("Bearer ", "");
  const a = Buffer.from(expected ?? "");
  const b = Buffer.from(received ?? "");
  if (
    !(expected && received) ||
    a.length !== b.length ||
    !timingSafeEqual(a, b)
  ) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  try {
    return NextResponse.json(await runDashboardSchedules());
  } catch {
    return NextResponse.json(
      { error: "Falló el envío programado." },
      { status: 503 }
    );
  }
}
