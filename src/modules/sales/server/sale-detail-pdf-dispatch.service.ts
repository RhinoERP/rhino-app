import "server-only";

import { createClient } from "@/lib/supabase/server";
import {
  applyScopeFilter,
  resolveOrdersAccessContext,
} from "@/modules/orders/service/orders.service";
import type { SalesOrderDetail } from "../service/sales.service";
import type { SaleDetailPdfRemittance } from "./sale-detail-pdf-document";

type Batch = {
  dispatch_group_id: string;
  documents: { document_number: string; status: string }[];
};
type DispatchEvent = {
  dispatch_group_id: string | null;
  remito_number: string;
  dispatched_at: string;
};

// Call only after authorizing the sale and checking the Orders read permission.
// The session client retains order/remittance RLS, including the batch scope.
export async function getSaleDetailPdfLinkedRemittances(
  orgSlug: string,
  sale: Pick<SalesOrderDetail, "id" | "organization_id">
): Promise<SaleDetailPdfRemittance[]> {
  const supabase = await createClient();
  const access = await resolveOrdersAccessContext(supabase, orgSlug);
  const parentQuery = supabase
    .from("orders")
    .select("id")
    .eq("organization_id", sale.organization_id)
    .eq("sales_order_id", sale.id)
    .is("parent_order_id", null);
  const scopedParent = applyScopeFilter(parentQuery, access);
  if (!scopedParent) {
    return [];
  }
  const { data: parent, error: parentError } = await scopedParent.maybeSingle();

  if (parentError) {
    throw parentError;
  }
  if (!parent) {
    return [];
  }

  const [children, batches] = await Promise.all([
    supabase
      .from("orders")
      .select("id")
      .eq("organization_id", sale.organization_id)
      .eq("parent_order_id", parent.id),
    supabase
      .from("order_remittance_batches")
      .select(
        "dispatch_group_id, documents:order_remittances!order_remittances_batch_org_fk(document_number, status)"
      )
      .eq("organization_id", sale.organization_id)
      .eq("parent_order_id", parent.id)
      .order("created_at")
      .order("document_position", { referencedTable: "documents" }),
  ]);
  if (children.error || batches.error) {
    throw children.error ?? batches.error;
  }

  const { data: events, error: eventsError } = await supabase
    .from("order_dispatch_events")
    .select("remito_number, dispatched_at, dispatch_group_id")
    .in("order_id", [parent.id, ...children.data.map(({ id }) => id)])
    .order("dispatched_at", { ascending: true });
  if (eventsError) {
    throw eventsError;
  }

  return resolveLinkedRemittances(batches.data, events);
}

function resolveLinkedRemittances(
  batches: Batch[],
  events: DispatchEvent[]
): SaleDetailPdfRemittance[] {
  const batchesByGroup = new Map(
    batches.map(({ dispatch_group_id, documents }) => [
      dispatch_group_id,
      documents,
    ])
  );
  const dispatchDates = new Map<string, string>();
  const remittances: SaleDetailPdfRemittance[] = [];

  for (const event of events) {
    const group = event.dispatch_group_id;
    if (group && batchesByGroup.has(group)) {
      if (!dispatchDates.has(group)) {
        dispatchDates.set(group, event.dispatched_at);
      }
    } else {
      remittances.push({
        number: event.remito_number,
        dispatchedAt: event.dispatched_at,
      });
    }
  }

  // Documented batches can contain several real remitos; their events only
  // carry a representative number for each order.
  for (const [group, documents] of batchesByGroup) {
    for (const document of documents) {
      if (document.status === "ISSUED") {
        remittances.push({
          number: document.document_number,
          dispatchedAt: dispatchDates.get(group) ?? null,
        });
      }
    }
  }

  return remittances;
}
