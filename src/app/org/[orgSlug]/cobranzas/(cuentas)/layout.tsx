import { CollectionsMetrics } from "@/components/collections/collections-metrics";
import { CollectionsSectionNav } from "@/components/collections/collections-section-nav";
import {
  getPayablesMetrics,
  getReceivablesMetrics,
} from "@/modules/collections/service/collections.service";
import { getCollectionsPageAccess } from "@/modules/collections/service/collections-access.service";

// These totals are independent of the table's search parameters. Next reuses
// this layout across searches and refreshes it after a payment invalidation.
export default async function AccountsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { layout, sections } = await getCollectionsPageAccess(
    orgSlug,
    "currentAccounts"
  );
  const [receivablesMetrics, payablesMetrics] = await Promise.all([
    getReceivablesMetrics(orgSlug),
    getPayablesMetrics(orgSlug),
  ]);

  return (
    <div className="w-full min-w-0 space-y-6">
      <div>
        <h1 className="font-heading text-2xl">Cobranzas</h1>
        <p className="text-muted-foreground text-sm">
          Gestiona cuentas por cobrar y por pagar con pagos parciales.
        </p>
      </div>
      {sections.mercadoLibre && (
        <CollectionsSectionNav
          active="currentAccounts"
          orgSlug={orgSlug}
          {...sections}
        />
      )}
      <CollectionsMetrics
        payablesMetrics={payablesMetrics}
        receivablesMetrics={receivablesMetrics}
        wholesaleEnabled={layout.currentOrganization.wholesale_enabled ?? true}
      />
      {children}
    </div>
  );
}
