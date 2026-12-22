"use server";

import { createClient } from "@/lib/supabase/server";
import {
  getCreditOnlyCustomers,
  getReceivablesByOrgSlug,
} from "@/modules/collections/service/collections.service";
import { ensureCollectionsRead } from "@/modules/collections/utils/permissions";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";

export type CustomerCreditBalance = {
  customerId: string;
  currency: string;
  amount: number;
};

export type CustomerCreditNoteForExport = {
  salesOrderId: string;
  number: string;
  issueDate: string;
  amount: number;
  appliedAmount: number;
  isReturn: boolean;
};

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: bounded pagination keeps linked credit notes complete for larger exports
export async function getCustomerCreditNotesForExportAction(
  orgSlug: string,
  salesOrderIds: string[]
): Promise<CustomerCreditNoteForExport[]> {
  await ensureCollectionsRead(orgSlug);
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id || salesOrderIds.length === 0) {
    return [];
  }
  const receivables = await getReceivablesByOrgSlug(orgSlug);
  const visibleSaleIds = new Set(
    receivables.map((account) => account.sales_order_id)
  );
  const requestedIds = salesOrderIds.filter((id) => visibleSaleIds.has(id));
  if (requestedIds.length === 0) {
    return [];
  }
  const supabase = await createClient();
  const notes: CustomerCreditNoteForExport[] = [];
  const seen = new Set<string>();
  const uniqueIds = [...new Set(requestedIds)];
  for (let start = 0; start < uniqueIds.length; start += 100) {
    const saleIds = uniqueIds.slice(start, start + 100);
    let offset = 0;
    let more = true;
    while (more) {
      const { data, error } = await supabase
        .from("credit_notes")
        .select(
          "id, sales_order_id, sales_return_id, credit_note_number, issue_date, amount, applied_to_receivable_amount"
        )
        .eq("organization_id", org.id)
        .eq("status", "CONFIRMED")
        .in("sales_order_id", saleIds)
        .order("id")
        .range(offset, offset + 999);
      if (error) {
        throw new Error("No se pudieron obtener las notas de crédito");
      }
      for (const note of data ?? []) {
        if (note.sales_order_id) {
          seen.add(`${note.id}:${note.sales_order_id}`);
          notes.push({
            salesOrderId: note.sales_order_id,
            number: note.credit_note_number ?? "—",
            issueDate: note.issue_date,
            amount: Number(note.amount ?? 0),
            appliedAmount: Number(note.applied_to_receivable_amount ?? 0),
            isReturn: Boolean(note.sales_return_id),
          });
        }
      }
      more = (data?.length ?? 0) === 1000;
      offset += 1000;
    }
    const sources: Array<{
      credit_note_id: string;
      sales_order_id: string | null;
      applied_amount: number;
    }> = [];
    offset = 0;
    more = true;
    while (more) {
      const { data, error } = await supabase
        .from("credit_note_source_documents")
        .select("credit_note_id, sales_order_id, applied_amount")
        .eq("organization_id", org.id)
        .in("sales_order_id", saleIds)
        .order("id")
        .range(offset, offset + 999);
      if (error) {
        throw new Error("No se pudieron obtener los comprobantes de las NC");
      }
      sources.push(...(data ?? []));
      more = (data?.length ?? 0) === 1000;
      offset += 1000;
    }
    const noteIds = [
      ...new Set(sources.map((source) => source.credit_note_id)),
    ];
    for (let index = 0; index < noteIds.length; index += 100) {
      const { data, error } = await supabase
        .from("credit_notes")
        .select(
          "id, sales_return_id, credit_note_number, issue_date, amount, applied_to_receivable_amount"
        )
        .eq("organization_id", org.id)
        .eq("status", "CONFIRMED")
        .in("id", noteIds.slice(index, index + 100));
      if (error) {
        throw new Error(
          "No se pudieron obtener las notas de crédito asociadas"
        );
      }
      for (const note of data ?? []) {
        for (const source of sources.filter(
          (entry) => entry.credit_note_id === note.id && entry.sales_order_id
        )) {
          const key = `${note.id}:${source.sales_order_id}`;
          if (!source.sales_order_id || seen.has(key)) {
            continue;
          }
          seen.add(key);
          notes.push({
            salesOrderId: source.sales_order_id,
            number: note.credit_note_number ?? "—",
            issueDate: note.issue_date,
            amount: Number(source.applied_amount || note.amount),
            appliedAmount: 0,
            isReturn: Boolean(note.sales_return_id),
          });
        }
      }
    }
  }
  return notes;
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: paginates credits in bounded customer batches to avoid incomplete export balances
export async function getCustomerCreditBalancesAction(
  orgSlug: string,
  customerIds: string[]
): Promise<CustomerCreditBalance[]> {
  await ensureCollectionsRead(orgSlug);
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id || customerIds.length === 0) {
    return [];
  }
  const receivables = await getReceivablesByOrgSlug(orgSlug);
  const visibleCustomerIds = new Set(
    receivables.map((account) => account.customer.id)
  );
  const pendingCustomerIds = new Set(
    receivables
      .filter((account) => account.status !== "PAID")
      .map((account) => account.customer.id)
  );
  const creditOnly = await getCreditOnlyCustomers(orgSlug, pendingCustomerIds);
  for (const customer of creditOnly) {
    visibleCustomerIds.add(customer.customerId);
  }
  const requestedIds = customerIds.filter((id) => visibleCustomerIds.has(id));
  if (requestedIds.length === 0) {
    return [];
  }

  const supabase = await createClient();
  const balances = new Map<string, CustomerCreditBalance>();
  const uniqueIds = [...new Set(requestedIds)];

  for (let start = 0; start < uniqueIds.length; start += 100) {
    const ids = uniqueIds.slice(start, start + 100);
    let offset = 0;
    let more = true;
    while (more) {
      const { data, error } = await supabase
        .from("customer_credits")
        .select("customer_id, currency, remaining_amount")
        .eq("organization_id", org.id)
        .in("customer_id", ids)
        .gt("remaining_amount", 0)
        .order("id")
        .range(offset, offset + 999);
      if (error) {
        throw new Error("No se pudieron obtener los créditos de los clientes");
      }
      for (const row of data ?? []) {
        const currency = row.currency ?? "ARS";
        const key = `${row.customer_id}:${currency}`;
        const existing = balances.get(key);
        balances.set(key, {
          customerId: row.customer_id,
          currency,
          amount:
            Math.round(
              ((existing?.amount ?? 0) + Number(row.remaining_amount ?? 0)) *
                100
            ) / 100,
        });
      }
      more = (data?.length ?? 0) === 1000;
      offset += 1000;
    }
  }

  return [...balances.values()];
}
