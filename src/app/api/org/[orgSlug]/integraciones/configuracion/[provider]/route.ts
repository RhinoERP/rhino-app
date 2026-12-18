import { type NextRequest, NextResponse } from "next/server";
import { requireAuthResponse } from "@/lib/supabase/auth";
import {
  type BrandProvider,
  brandCatalog,
  getBrandDraft,
  providerSchema,
  saveBrandDraft,
} from "@/modules/integrations/brand-settings";
import { guardOrganizationPermissionAccess } from "@/modules/organizations/service/module-access.service";

export const runtime = "nodejs";
type Context = { params: Promise<{ orgSlug: string; provider: string }> };

async function access(
  context: Context
): Promise<
  | { error: Response; orgSlug?: never; provider?: never }
  | { error?: never; orgSlug: string; provider: BrandProvider }
> {
  const { orgSlug, provider } = await context.params;
  const parsed = providerSchema.safeParse(provider.toUpperCase());
  if (!parsed.success) {
    return {
      error: NextResponse.json({ error: "Marca inválida" }, { status: 404 }),
    };
  }
  const denial = await requireAuthResponse();
  if (denial) {
    return { error: denial };
  }
  await guardOrganizationPermissionAccess(orgSlug, "organization.admin");
  return { orgSlug, provider: parsed.data };
}

export async function GET(_request: NextRequest, context: Context) {
  const result = await access(context);
  if (result.error) {
    return result.error;
  }
  try {
    const [catalog, draft] = await Promise.all([
      brandCatalog(result.orgSlug, true),
      getBrandDraft(result.orgSlug, result.provider),
    ]);
    return NextResponse.json(
      { catalog, draft: draft ?? null },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error al cargar" },
      { status: 400 }
    );
  }
}

export async function PUT(request: NextRequest, context: Context) {
  const result = await access(context);
  if (result.error) {
    return result.error;
  }
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json(
      { error: "Origen no autorizado" },
      { status: 403 }
    );
  }
  try {
    const draft = await saveBrandDraft(
      result.orgSlug,
      result.provider,
      await request.json()
    );
    return NextResponse.json(
      { draft },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Configuración inválida",
      },
      { status: 400 }
    );
  }
}
