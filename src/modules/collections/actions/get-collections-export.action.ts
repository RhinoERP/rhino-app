"use server";

import {
  getAllPayablesForExport,
  getAllReceivablesForExport,
} from "@/modules/collections/service/collections.service";
import { ensureCollectionsRead } from "@/modules/collections/utils/permissions";

export async function getReceivablesExportAction(
  orgSlug: string,
  overdueOnly = false
): Promise<
  | {
      success: true;
      data: Awaited<ReturnType<typeof getAllReceivablesForExport>>;
    }
  | { success: false; error: string }
> {
  await ensureCollectionsRead(orgSlug);
  try {
    const data = await getAllReceivablesForExport(orgSlug, overdueOnly);
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Error al exportar cobranzas",
    };
  }
}

export async function getPayablesExportAction(
  orgSlug: string,
  overdueOnly = false
): Promise<
  | { success: true; data: Awaited<ReturnType<typeof getAllPayablesForExport>> }
  | { success: false; error: string }
> {
  await ensureCollectionsRead(orgSlug);
  try {
    const data = await getAllPayablesForExport(orgSlug, overdueOnly);
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Error al exportar cobranzas",
    };
  }
}
