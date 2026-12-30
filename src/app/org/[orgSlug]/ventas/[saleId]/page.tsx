import { unstable_noStore as noStore } from "next/cache";
import { notFound } from "next/navigation";
import { DebitNotesCard } from "@/components/debit-notes/debit-notes-card";
import { SaleDetail } from "@/components/sales/detail/sale-detail";
import { getArcaSaleInvoiceReadiness } from "@/modules/arca/server/sale-invoicing.service";
import { COLLECTIONS_READ_PERMISSIONS } from "@/modules/collections/utils/permissions";
import { getCreditNotesBySaleId } from "@/modules/credit-notes/service/credit-notes.service";
import { getCustomersByOrgSlug } from "@/modules/customers/service/customers.service";
import { getDebitNotesBySaleId } from "@/modules/debit-notes/service/debit-notes.service";
import { getAvailableWarehouses } from "@/modules/inventory/service/warehouse-stock.service";
import { getOrderIdBySaleId } from "@/modules/orders/service/orders.service";
import { getRemittanceSettings } from "@/modules/organizations/actions/get-remittance-settings.action";
import { getOrganizationSalesMembersBySlug } from "@/modules/organizations/service/members.service";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { getPreSaleCreationSnapshot } from "@/modules/sales/service/pre-sale-creation-snapshot.service";
import { getSaleReturnsSummary } from "@/modules/sales/service/sale-return.service";
import {
  getSaleProducts,
  getSalesAccessContext,
  getSalesOrderById,
} from "@/modules/sales/service/sales.service";
import { isFullAdvanceQuoteForSale } from "@/modules/sales-advances/service/sales-advances.service";
import { getActiveTaxesByOrgSlug } from "@/modules/taxes/service/taxes.service";

type SaleDetailPageProps = {
  params: Promise<{
    orgSlug: string;
    saleId: string;
  }>;
  searchParams?: Promise<{
    modo?: string;
  }>;
};

type OrganizationWithSalesAdvances = {
  sales_advances_enabled?: boolean;
};

export const dynamic = "force-dynamic";

export default async function SaleDetailPage({
  params,
  searchParams,
}: SaleDetailPageProps) {
  noStore();

  const { orgSlug, saleId } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const initialMode =
    resolvedSearchParams?.modo === "devolucion" ? "return" : "default";
  const accessContext = await getSalesAccessContext(orgSlug);

  if (!accessContext.canRead) {
    notFound();
  }

  const [
    sale,
    customers,
    sellers,
    taxes,
    products,
    remittanceSettingsResult,
    saleReturns,
    creditNotes,
    debitNotes,
    arcaReadiness,
    organization,
    relatedOrder,
    isFullAdvanceQuote,
    warehouses,
  ] = await Promise.all([
    getSalesOrderById(orgSlug, saleId),
    getCustomersByOrgSlug(orgSlug),
    getOrganizationSalesMembersBySlug(orgSlug),
    getActiveTaxesByOrgSlug(orgSlug),
    getSaleProducts(orgSlug),
    getRemittanceSettings(orgSlug),
    getSaleReturnsSummary(orgSlug, saleId),
    getCreditNotesBySaleId(orgSlug, saleId),
    getDebitNotesBySaleId(orgSlug, saleId),
    getArcaSaleInvoiceReadiness(orgSlug),
    getOrganizationBySlug(orgSlug),
    getOrderIdBySaleId(orgSlug, saleId),
    isFullAdvanceQuoteForSale({ orgSlug, finalSalesOrderId: saleId }),
    getAvailableWarehouses(orgSlug, "wholesale"),
  ]);

  if (!(sale && organization)) {
    notFound();
  }

  if (sale.document_type === "ADVANCE") {
    notFound();
  }

  const originalSnapshot = accessContext.isOrganizationAdmin
    ? await getPreSaleCreationSnapshot(organization.id, saleId)
    : null;
  const preSaleCreationSnapshot =
    accessContext.isOrganizationAdmin &&
    (sale.status === "DRAFT" || originalSnapshot)
      ? originalSnapshot
      : undefined;

  return (
    <div className="space-y-6">
      <SaleDetail
        arcaReadiness={arcaReadiness}
        canApproveCommercialSale={
          accessContext.isOrganizationAdmin ||
          accessContext.permissions.includes("sales.commercial.approve")
        }
        canReadAllCollections={
          accessContext.isOrganizationAdmin ||
          accessContext.permissions.includes("collections.read.all") ||
          accessContext.permissions.includes("collections.manage")
        }
        canReadCollections={
          accessContext.isOrganizationAdmin ||
          COLLECTIONS_READ_PERMISSIONS.some((permission) =>
            accessContext.permissions.includes(permission)
          )
        }
        creditNotes={creditNotes}
        customers={customers}
        initialMode={initialMode}
        isFullAdvanceQuote={isFullAdvanceQuote}
        isProductionEnabled={organization.production_enabled === true}
        openConfirmation={resolvedSearchParams?.modo === "confirmar"}
        organizationName={organization.name}
        orgSlug={orgSlug}
        preSaleCreationSnapshot={preSaleCreationSnapshot}
        products={products}
        relatedOrder={relatedOrder}
        remittanceSettings={remittanceSettingsResult.data ?? null}
        sale={sale}
        saleReturns={saleReturns}
        salesAdvancesEnabled={
          (organization as OrganizationWithSalesAdvances)
            .sales_advances_enabled ?? true
        }
        sellers={sellers}
        taxes={taxes}
        warehouses={warehouses.map(({ id, name, is_default }) => ({
          id,
          name,
          is_default,
        }))}
      />
      <DebitNotesCard debitNotes={debitNotes} orgSlug={orgSlug} />
    </div>
  );
}
