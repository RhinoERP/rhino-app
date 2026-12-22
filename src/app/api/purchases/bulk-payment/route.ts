import { type NextRequest, NextResponse } from "next/server";
import { endorseReceivedChecksForGroupServer } from "@/lib/accounting-server";
import { guardOrganizationPermissionAccess } from "@/modules/organizations/service/module-access.service";
import { getOrgSettings } from "@/modules/organizations/service/org-settings.service";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { processBulkSupplierPayment } from "@/modules/purchases/service/purchases.service";

export async function POST(request: NextRequest) {
  const input = await request.json();

  await guardOrganizationPermissionAccess(input.orgSlug, "collections.manage");

  try {
    if (input.paymentMethod === "cheque" || input.paymentMethod === "e-cheq") {
      return NextResponse.json(
        {
          message:
            "Los pagos masivos con cheque no están habilitados. Registra cada pago individualmente.",
        },
        { status: 400 }
      );
    }

    if (input.paymentMethod === "cheque_endosado") {
      await guardOrganizationPermissionAccess(
        input.orgSlug,
        "treasury.checks.manage"
      );
      if (input.currency !== "ARS") {
        return NextResponse.json(
          {
            message:
              "Usá el pago individual para endosar cheques a deudas en USD.",
          },
          { status: 400 }
        );
      }
      const org = await getOrganizationBySlug(input.orgSlug);
      if (!org?.id) {
        return NextResponse.json(
          { message: "Organización no encontrada" },
          { status: 404 }
        );
      }
      const settings = await getOrgSettings(input.orgSlug);
      const result = await endorseReceivedChecksForGroupServer({
        orgId: org.id,
        supplierId: input.supplierId,
        operationId: input.operationId,
        receivedCheckIds: input.receivedCheckIds,
        paymentDate: input.paymentDate,
        referenceNumber: input.referenceNumber || undefined,
        notes: input.notes || undefined,
        accountingEnabled: settings.accounting_integration_enabled,
        accounts: input.accounts,
      });
      return NextResponse.json({ success: true, ...result });
    }

    const result = await processBulkSupplierPayment(input);

    if (!result.success) {
      return NextResponse.json(
        { message: result.error, code: result.code },
        { status: 400 }
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      {
        message:
          error instanceof Error
            ? error.message
            : "Error al procesar el pago masivo a proveedor",
      },
      { status: 500 }
    );
  }
}
