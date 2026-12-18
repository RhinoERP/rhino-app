import { Readable } from "node:stream";
import { Client } from "basic-ftp";
import { type NextRequest, NextResponse } from "next/server";
import { requireAuthResponse } from "@/lib/supabase/auth";
import { chessCsvBytes, type MoetKind } from "@/modules/integrations/moet/csv";
import { buildMoetExport } from "@/modules/integrations/moet/export.service";
import { moetFtpPort } from "@/modules/integrations/moet/ftp-port";
import { guardOrganizationPermissionAccess } from "@/modules/organizations/service/module-access.service";

export const runtime = "nodejs";
export const maxDuration = 300;

type Context = { params: Promise<{ orgSlug: string }> };

function input(request: NextRequest) {
  const kind = request.nextUrl.searchParams.get("kind");
  const date = request.nextUrl.searchParams.get("date");
  if (!(["SO", "ST", "VE"].includes(kind ?? "") && date)) {
    throw new Error("Especificar kind=SO|ST|VE y date=AAAA-MM-DD");
  }
  return { kind: kind as MoetKind, date };
}

async function authorize(orgSlug: string) {
  const unauthenticated = await requireAuthResponse();
  if (unauthenticated) {
    return unauthenticated;
  }
  await guardOrganizationPermissionAccess(orgSlug, "organization.admin");
  return null;
}

export async function GET(request: NextRequest, context: Context) {
  const { orgSlug } = await context.params;
  const denial = await authorize(orgSlug);
  if (denial) {
    return denial;
  }
  try {
    const { kind, date } = input(request);
    const file = await buildMoetExport(orgSlug, kind, date);
    return new Response(new Uint8Array(chessCsvBytes(file.content)), {
      headers: {
        "Content-Type": "text/csv; charset=iso-8859-1",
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
  const denial = await authorize(orgSlug);
  if (denial) {
    return denial;
  }
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json(
      { error: "Origen no autorizado" },
      { status: 403 }
    );
  }
  if (process.env.MOET_FTP_SEND_ENABLED !== "true") {
    return NextResponse.json(
      {
        error:
          "Envío Moët deshabilitado: confirmar protocolo FTP/FTPS y alcance del depósito antes de activar MOET_FTP_SEND_ENABLED",
      },
      { status: 400 }
    );
  }
  try {
    const { kind, date } = input(request);
    const file = await buildMoetExport(orgSlug, kind, date);
    const host = process.env.MOET_FTP_HOST;
    const user = process.env.MOET_FTP_USER;
    const password = process.env.MOET_FTP_PASSWORD;
    const directory = process.env.MOET_FTP_DIRECTORY;
    if (!(host && user && password)) {
      throw new Error("Faltan credenciales FTP en el servidor");
    }
    if (!directory) {
      throw new Error("Falta configurar la carpeta FTP de Moët");
    }
    const port = moetFtpPort(process.env.MOET_FTP_PORT);
    const secure = process.env.MOET_FTP_TLS !== "false";
    if (!secure && process.env.MOET_FTP_ALLOW_INSECURE !== "true") {
      throw new Error("FTP sin TLS requiere autorización explícita");
    }
    const client = new Client(30_000);
    try {
      await client.access({ host, port, user, password, secure });
      await client.cd(directory);
      await client.uploadFrom(
        Readable.from([chessCsvBytes(file.content)]),
        file.name
      );
    } finally {
      client.close();
    }
    return NextResponse.json(
      { uploaded: file.name },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Error al subir archivo",
      },
      { status: 400 }
    );
  }
}
