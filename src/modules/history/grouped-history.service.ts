import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import {
  type HistoryGroupDocumentPage,
  type HistoryGroupPage,
  historyGroupFiltersSchema,
  historyKindSchema,
} from "./grouped-history";

const baseSchema = z.object({
  orgSlug: z.string().min(1),
  kind: historyKindSchema,
  filters: historyGroupFiltersSchema,
});
export const groupDocumentsRequestSchema = baseSchema.extend({
  partyKeys: z.array(z.string().min(1).max(100)).max(50).optional(),
  offset: z.number().int().min(0).max(2_000_000).default(0),
  limit: z.number().int().min(1).max(500).default(20),
});
export type GroupDocumentsRequest = z.input<typeof groupDocumentsRequestSchema>;

function rpcFilters(request: z.infer<typeof baseSchema>, orgId: string) {
  return {
    p_org: orgId,
    ...(request.kind === "purchases"
      ? { p_status: request.filters.settlementStatus ?? "" }
      : { p_kind: request.kind }),
    p_search: request.filters.search ?? "",
    p_type: request.filters.documentCode ?? "",
    p_from: request.filters.dateFrom ?? null,
    p_to: request.filters.dateTo ?? null,
  };
}

export async function getHistoryGroups(
  input: z.input<typeof baseSchema> & { page: number; pageSize: number }
) {
  const request = baseSchema
    .extend({
      page: z.number().int().min(1).max(100_000),
      pageSize: z.number().int().min(1).max(50),
    })
    .parse(input);
  const org = await getOrganizationBySlug(request.orgSlug);
  if (!org) {
    return null;
  }
  const client = await createClient();
  const { data, error } = await client.rpc(
    (request.kind === "purchases"
      ? "get_chess_purchase_history_groups"
      : "get_chess_history_groups") as never,
    {
      ...rpcFilters(request, org.id),
      p_offset: (request.page - 1) * request.pageSize,
      p_limit: request.pageSize,
    } as never
  );
  if (error?.code === "42501") {
    return null;
  }
  if (error) {
    throw new Error(
      `No se pudo consultar el historial agrupado: ${error.message}`
    );
  }
  return data as unknown as HistoryGroupPage;
}

export async function getHistoryGroupDocuments(input: GroupDocumentsRequest) {
  const request = groupDocumentsRequestSchema.parse(input);
  const org = await getOrganizationBySlug(request.orgSlug);
  if (!org) {
    throw new Error("Organización no encontrada");
  }
  const client = await createClient();
  const { data, error } = await client.rpc(
    (request.kind === "purchases"
      ? "get_chess_purchase_history_group_documents"
      : "get_chess_history_group_documents") as never,
    {
      ...rpcFilters(request, org.id),
      p_party_keys: request.partyKeys ?? null,
      p_offset: request.offset,
      p_limit: request.limit,
    } as never
  );
  if (error) {
    throw new Error(`No se pudieron cargar los comprobantes: ${error.message}`);
  }
  return data as unknown as HistoryGroupDocumentPage;
}
