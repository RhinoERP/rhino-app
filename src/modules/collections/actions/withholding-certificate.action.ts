"use server";

import { createClient } from "@/lib/supabase/server";
import { ensureCollectionsRead } from "@/modules/collections/utils/permissions";
import { createDocumentSignedUrl } from "@/modules/documents/server/documents-storage.service";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";
import { readWithholdings } from "../utils/withholdings";

const MAX_SIZE = 10 * 1024 * 1024;
const FILE_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};

export async function uploadWithholdingCertificateAction(
  formData: FormData
): Promise<
  | { success: true; path: string; filename: string }
  | { success: false; error: string }
> {
  const orgSlug = formData.get("orgSlug");
  const file = formData.get("file");
  if (
    typeof orgSlug !== "string" ||
    !(file instanceof File) ||
    !FILE_TYPES[file.type] ||
    file.size === 0 ||
    file.size > MAX_SIZE
  ) {
    return {
      success: false,
      error: "Seleccioná un PDF, PNG o JPG de hasta 10 MB",
    };
  }
  await ensure("collections.manage", orgSlug);
  const org = await getOrganizationBySlug(orgSlug);
  if (!org) {
    return { success: false, error: "Organización no encontrada" };
  }
  const client = await createClient();
  const path = `${orgSlug}/retenciones/${crypto.randomUUID()}.${FILE_TYPES[file.type]}`;
  const { error } = await client.storage
    .from("documents")
    .upload(path, file, { contentType: file.type, upsert: false });
  return error
    ? { success: false, error: error.message }
    : { success: true, path, filename: file.name };
}

export async function getWithholdingCertificateUrlAction(
  orgSlug: string,
  paymentId: string,
  index: number
): Promise<{ success: true; url: string } | { success: false; error: string }> {
  await ensureCollectionsRead(orgSlug);
  const org = await getOrganizationBySlug(orgSlug);
  if (!org) {
    return { success: false, error: "Organización no encontrada" };
  }
  const client = await createClient();
  const { data, error } = await client
    .from("receivable_payments")
    .select("withholdings")
    .eq("organization_id", org.id)
    .eq("id", paymentId)
    .maybeSingle();
  const item = readWithholdings(data?.withholdings)[index];
  if (
    error ||
    !item?.certificateStoragePath?.startsWith(`${orgSlug}/retenciones/`)
  ) {
    return { success: false, error: "Comprobante no encontrado" };
  }
  try {
    return {
      success: true,
      url: await createDocumentSignedUrl(
        item.certificateStoragePath,
        client,
        item.certificateFileName ?? true
      ),
    };
  } catch (downloadError) {
    return {
      success: false,
      error:
        downloadError instanceof Error
          ? downloadError.message
          : "No se pudo descargar el comprobante",
    };
  }
}
