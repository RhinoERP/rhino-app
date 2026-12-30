import Link from "next/link";
import { CollectionsSectionNav } from "@/components/collections/collections-section-nav";
import { PayablesTable } from "@/components/collections/payables-table";
import { ReceivablesTable } from "@/components/collections/receivables-table";
import { Button } from "@/components/ui/button";
import {
  parseDateRangeFilter,
  parseSearchParams,
} from "@/lib/parse-search-params";
import {
  getPayablesPaginated,
  getReceivableSupplierOptions,
  getReceivablesPaginated,
} from "@/modules/collections/service/collections.service";
import { getCollectionsPageAccess } from "@/modules/collections/service/collections-access.service";

type OverdueSearchParams = {
  vista?: string;
  page?: string;
  perPage?: string;
  sort?: string;
  search?: string;
  created_at?: string;
  due_date?: string;
  payment_date?: string;
  dispatched_at?: string;
  customer?: string;
  supplier?: string;
  seller?: string;
  status?: string;
};

export default async function OverdueCollectionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<OverdueSearchParams>;
}) {
  const { orgSlug } = await params;
  const sp = await searchParams;
  const { layout, sections } = await getCollectionsPageAccess(
    orgSlug,
    "currentAccounts"
  );
  const wholesaleEnabled = layout.currentOrganization.wholesale_enabled ?? true;
  const view = sp.vista === "cxp" || !wholesaleEnabled ? "cxp" : "cxc";
  const { page, pageSize, search, sort } = parseSearchParams(sp, 20);
  const createdAt = parseDateRangeFilter(sp.created_at);
  const dueDate = parseDateRangeFilter(sp.due_date);
  const statusFilter = sp.status
    ? sp.status.split(",").filter((status) => status !== "PAID")
    : undefined;

  const common = {
    page,
    pageSize,
    search,
    sort,
    createdAt,
    dueDate,
    paymentDate: parseDateRangeFilter(sp.payment_date),
    statusFilter,
    overdueOnly: true,
  };

  const receivables =
    view === "cxc"
      ? await getReceivablesPaginated(orgSlug, {
          ...common,
          dispatchedAt: parseDateRangeFilter(sp.dispatched_at),
          customerIds: sp.customer?.split(",").filter(Boolean),
          sellerIds: sp.seller?.split(",").filter(Boolean),
          supplierIds: sp.supplier?.split(",").filter(Boolean),
        })
      : null;
  const payables =
    view === "cxp"
      ? await getPayablesPaginated(orgSlug, {
          ...common,
          supplierIds: sp.supplier?.split(",").filter(Boolean),
        })
      : null;
  const supplierOptions =
    view === "cxc"
      ? await getReceivableSupplierOptions(layout.currentOrganization.id)
      : [];
  const result = receivables ?? payables;
  const pageCount = Math.max(
    1,
    Math.ceil((result?.totalCount ?? 0) / pageSize)
  );

  return (
    <div className="w-full min-w-0 space-y-6">
      <div>
        <h1 className="font-heading text-2xl">Vencidos</h1>
        <p className="text-muted-foreground text-sm">
          Cuentas con saldo pendiente y fecha de vencimiento anterior a hoy.
        </p>
      </div>
      <CollectionsSectionNav active="overdue" orgSlug={orgSlug} {...sections} />
      <nav aria-label="Tipo de cuenta vencida" className="flex flex-wrap gap-2">
        {wholesaleEnabled && (
          <Button asChild variant={view === "cxc" ? "default" : "outline"}>
            <Link href={`/org/${orgSlug}/cobranzas/vencidos`}>Por cobrar</Link>
          </Button>
        )}
        <Button asChild variant={view === "cxp" ? "default" : "outline"}>
          <Link href={`/org/${orgSlug}/cobranzas/vencidos?vista=cxp`}>
            Por pagar
          </Link>
        </Button>
      </nav>
      {receivables && (
        <ReceivablesTable
          initialData={receivables.data}
          orgSlug={orgSlug}
          overdueOnly
          pageCount={pageCount}
          supplierOptions={supplierOptions}
        />
      )}
      {payables && (
        <PayablesTable
          initialData={payables.data}
          orgId={layout.currentOrganization.id}
          orgSlug={orgSlug}
          overdueOnly
          pageCount={pageCount}
        />
      )}
    </div>
  );
}
