import { type NextRequest, NextResponse } from "next/server";
import { searchBulkPaymentCustomers } from "@/modules/collections/service/collections.service";
import { guardOrganizationPermissionAccess } from "@/modules/organizations/service/module-access.service";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const orgSlug = searchParams.get("orgSlug");
    const search = searchParams.get("search") ?? "";
    const selectedCustomerId =
      searchParams.get("selectedCustomerId") ?? undefined;

    if (!orgSlug) {
      return NextResponse.json(
        { message: "Falta la organización" },
        { status: 400 }
      );
    }

    await guardOrganizationPermissionAccess(orgSlug, "collections.manage");
    const customers = await searchBulkPaymentCustomers(
      orgSlug,
      search,
      selectedCustomerId
    );

    return NextResponse.json(customers);
  } catch (error) {
    return NextResponse.json(
      {
        message:
          error instanceof Error
            ? error.message
            : "Error buscando clientes con saldo pendiente",
      },
      { status: 500 }
    );
  }
}
