import { type NextRequest, NextResponse } from "next/server";
import { requireAuthResponse } from "@/lib/supabase/auth";
import {
  type MolinosEnvironment,
  uploadSigEtl,
} from "@/modules/integrations/molinos/api";
import {
  buildSigEtlExport,
  loadContext,
} from "@/modules/integrations/molinos/data";
import type { MolinosKind } from "@/modules/integrations/molinos/format";
import { guardOrganizationPermissionAccess } from "@/modules/organizations/service/module-access.service";

export const runtime = "nodejs";
export const maxDuration = 300;
type Context = { params: Promise<{ orgSlug: string }> };

function params(request: NextRequest) {
  const kind = request.nextUrl.searchParams.get("kind");
  const date = request.nextUrl.searchParams.get("date");
  if (!(["pop", "zon", "sto", "sal", "mnc"].includes(kind ?? "") && date)) {
    throw new Error("Indicar kind=pop|zon|sto|sal|mnc y date=AAAA-MM-DD");
  }
  return { kind: kind as MolinosKind, date };
}

async function auth(slug: string) {
  const denial = await requireAuthResponse();
  if (denial) {
    return denial;
  }
  await guardOrganizationPermissionAccess(slug, "organization.admin");
  return null;
}

export async function GET(request: NextRequest, context: Context) {
  const { orgSlug } = await context.params;
  const denial = await auth(orgSlug);
  if (denial) {
    return denial;
  }
  try {
    const { kind, date } = params(request);
    const file = await buildSigEtlExport(
      await loadContext(orgSlug, "PERNOD"),
      kind,
      date
    );
    return new Response(file.content, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${file.name}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error al exportar" },
      { status: 400 }
    );
  }
}

export async function POST(request: NextRequest, context: Context) {
  const { orgSlug } = await context.params;
  const denial = await auth(orgSlug);
  if (denial) {
    return denial;
  }
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json(
      { error: "Origen no autorizado" },
      { status: 403 }
    );
  }
  try {
    const { kind, date } = params(request);
    const environment =
      request.nextUrl.searchParams.get("environment") ?? "develop";
    if (environment !== "develop" && environment !== "secure") {
      throw new Error("Entorno Pernod inválido");
    }
    if (
      environment === "secure" &&
      process.env.PERNOD_PRODUCTION_ENABLED !== "true"
    ) {
      throw new Error(
        "Producción Pernod deshabilitada hasta aprobar las pruebas"
      );
    }
    const ctx = await loadContext(orgSlug, "PERNOD");
    const file = await buildSigEtlExport(ctx, kind, date);
    const result = await uploadSigEtl(
      file,
      ctx.config.distributorCode,
      environment as MolinosEnvironment,
      "PERNOD"
    );
    return NextResponse.json(
      { file: file.name, rows: file.rows, ...result },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error al procesar" },
      { status: 400 }
    );
  }
}
