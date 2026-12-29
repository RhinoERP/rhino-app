import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { DirectSaleConfigForm } from "@/components/configuration/direct-sale-config-form";
import { DirectSaleSpecificPricesCard } from "@/components/configuration/direct-sale-specific-prices-card";
import { PosCheckoutSettingsCard } from "@/components/configuration/pos-checkout-settings-card";
import { MeliWarehouseConfig } from "@/components/mercadolibre/meli-warehouse-config";
import { getQueryClient } from "@/lib/get-query-client";
import { getDirectSaleTemplateProductsByOrgSlug } from "@/modules/inventory/service/inventory.service";
import { getMeliWarehouseConfiguration } from "@/modules/mercadolibre/service/meli-read.service";
import { getDirectSaleConfigByOrgSlug } from "@/modules/organizations/service/organizations.service";
import { taxesServerQueryOptions } from "@/modules/taxes/queries/queries.server";

type DirectSaleConfigPageProps = {
  params: Promise<{
    orgSlug: string;
  }>;
};

export const metadata = { title: "Configuración de venta directa" };

export default async function DirectSaleConfigPage({
  params,
}: DirectSaleConfigPageProps) {
  const { orgSlug } = await params;
  const queryClient = getQueryClient();

  const [config, templateProducts, meliConfig] = await Promise.all([
    getDirectSaleConfigByOrgSlug(orgSlug),
    getDirectSaleTemplateProductsByOrgSlug(orgSlug),
    getMeliWarehouseConfiguration(orgSlug),
    queryClient.prefetchQuery(taxesServerQueryOptions(orgSlug)),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl">Venta directa</h1>
        <p className="text-muted-foreground text-sm">
          Configura los valores predeterminados para operaciones de caja y
          consumidor final.
        </p>
      </div>

      <HydrationBoundary state={dehydrate(queryClient)}>
        <div className="space-y-6">
          <DirectSaleConfigForm initialConfig={config} orgSlug={orgSlug} />
          <MeliWarehouseConfig
            initial={meliConfig}
            key={orgSlug}
            orgSlug={orgSlug}
          />
          <DirectSaleSpecificPricesCard
            orgSlug={orgSlug}
            products={templateProducts}
          />
          <PosCheckoutSettingsCard
            orgSlug={orgSlug}
            products={templateProducts}
          />
        </div>
      </HydrationBoundary>
    </div>
  );
}
