import type { SupabaseClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { requireAuthResponse } from "@/lib/supabase/auth";
import { assertExportWindow } from "@/modules/integrations/export-window";
import { loadContext } from "@/modules/integrations/molinos/data";
import { weekRange } from "@/modules/integrations/molinos/format";
import { guardOrganizationPermissionAccess } from "@/modules/organizations/service/module-access.service";

const entry = z.object({
  customerId: z.string().uuid(),
  sellerId: z.string().uuid(),
  date: z.iso.date(),
  reason: z.enum(["001", "002", "003", "004", "005"]),
});
type Context = { params: Promise<{ orgSlug: string }> };

async function authorized(slug: string) {
  const denial = await requireAuthResponse();
  if (denial) {
    return denial;
  }
  await guardOrganizationPermissionAccess(slug, "organization.admin");
  return null;
}

export async function GET(_request: NextRequest, context: Context) {
  const { orgSlug } = await context.params;
  const denial = await authorized(orgSlug);
  if (denial) {
    return denial;
  }
  try {
    const ctx = await loadContext(orgSlug);
    return NextResponse.json(
      {
        customers: [...ctx.customers.values()]
          .filter((c) => c.client_number)
          .map((c) => ({
            id: c.id,
            name: `${c.client_number} · ${c.business_name}`,
          })),
        sellers: Object.entries(ctx.sellers).map(([id, seller]) => ({
          id,
          name: `${seller.code} · ${seller.name}`,
        })),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error al consultar" },
      { status: 400 }
    );
  }
}

export async function POST(request: NextRequest, context: Context) {
  const { orgSlug } = await context.params;
  const denial = await authorized(orgSlug);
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
    const input = entry.parse(await request.json());
    assertExportWindow("MOLINOS", weekRange(input.date).monday);
    const ctx = await loadContext(orgSlug);
    if (!(ctx.customers.has(input.customerId) && ctx.sellers[input.sellerId])) {
      throw new Error("El cliente o vendedor no pertenece a esta integración");
    }
    if (input.date > new Date().toISOString().slice(0, 10)) {
      throw new Error("No se registran fechas futuras");
    }
    // RLS cerrado; la ruta admin controla organización y referencias.
    const admin = createAdminClient() as unknown as SupabaseClient;
    const { error } = await admin.from("molinos_no_purchase_events").upsert(
      {
        organization_id: ctx.orgId,
        customer_id: input.customerId,
        seller_id: input.sellerId,
        visit_date: input.date,
        reason: input.reason,
      },
      { onConflict: "organization_id,customer_id,seller_id,visit_date" }
    );
    if (error) {
      throw new Error(`No se pudo guardar el motivo: ${error.message}`);
    }
    return NextResponse.json({ saved: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error al guardar" },
      { status: 400 }
    );
  }
}
