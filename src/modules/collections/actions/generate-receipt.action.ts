"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  COLLECTION_RECEIVABLE_ACCESS_SELECT,
  resolveCollectionsAccessContext,
} from "@/modules/collections/service/collections.service";
import { canAccessCollectionReceivable } from "@/modules/collections/utils/customer-access";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";
import { uploadPaymentDocument } from "@/modules/sales/server/documents-storage.service";
import {
  claimReceiptNumber,
  renderReceiptPdfDocument,
} from "../server/receipt-pdf-document.service";

type GenerateReceiptResult =
  | {
      success: true;
      html: string;
      receiptNumber: string;
      pdfUrl: string | null;
    }
  | { success: false; error: string };

/**
 * Server Action: generate receipt PDF for a customer payment
 * - Claims the next receipt number for the organization
 * - Renders the PDF with Puppeteer
 * - Uploads it to Supabase Storage
 * - Saves receipt_number / receipt_pdf_url on receivable_payments
 */
export async function generateReceiptAction(
  orgSlug: string,
  paymentId: string
): Promise<GenerateReceiptResult> {
  await ensure(["collections.read", "collections.manage"], orgSlug);

  try {
    const organization = await getOrganizationBySlug(orgSlug);
    if (!organization) {
      return { success: false, error: "Organización no encontrada" };
    }

    const supabase = await createClient();
    const access = await resolveCollectionsAccessContext(supabase, orgSlug);

    const { data: existing } = await supabase
      .from("receivable_payments")
      .select(
        `receipt_number, account:accounts_receivable(${COLLECTION_RECEIVABLE_ACCESS_SELECT})`
      )
      .eq("id", paymentId)
      .eq("organization_id", organization.id)
      .single();

    if (
      !existing ||
      (access.scope === "own" &&
        !(
          existing.account &&
          canAccessCollectionReceivable(existing.account, access)
        ))
    ) {
      return { success: false, error: "Pago no encontrado" };
    }

    // Reuse the existing receipt number when regenerating (e.g. after the
    // payment amount was edited) so the document keeps its identity.
    const receiptNumber =
      existing.receipt_number ?? (await claimReceiptNumber(organization.id));

    const pdfDoc = await renderReceiptPdfDocument({
      orgId: organization.id,
      paymentId,
      receiptNumber,
    });

    let pdfUrl: string | null = null;
    const uploadResult = await uploadPaymentDocument({
      orgSlug,
      paymentId,
      type: "recibos",
      filename: pdfDoc.filename,
      content: pdfDoc.content,
    });

    if (uploadResult.success) {
      pdfUrl = uploadResult.url;
    }

    const { error: updateError } = await supabase
      .from("receivable_payments")
      .update({
        receipt_number: receiptNumber,
        receipt_pdf_url: pdfUrl,
      })
      .eq("id", paymentId)
      .eq("organization_id", organization.id);

    if (updateError) {
      throw new Error(
        `No se pudo guardar el recibo en el pago: ${updateError.message}`
      );
    }

    revalidatePath(`/org/${orgSlug}/cobranzas`);

    return {
      success: true,
      html: pdfDoc.html,
      receiptNumber,
      pdfUrl,
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Error al generar el recibo",
    };
  }
}
