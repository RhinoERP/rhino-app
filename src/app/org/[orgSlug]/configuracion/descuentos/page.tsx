import { PurchaseDiscountsSettings } from "@/components/configuration/purchase-discounts-settings";
import { getOrgSettings } from "@/modules/organizations/service/org-settings.service";

type DiscountsSettingsPageProps = {
  params: Promise<{
    orgSlug: string;
  }>;
};

export const metadata = { title: "Descuentos" };

export default async function DiscountsSettingsPage({
  params,
}: DiscountsSettingsPageProps) {
  const { orgSlug } = await params;
  const settings = await getOrgSettings(orgSlug);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl">Descuentos</h1>
        <p className="text-muted-foreground text-sm">
          Configurá los descuentos de compra y la base del costo operativo.
        </p>
      </div>

      <PurchaseDiscountsSettings
        enabled={settings.purchase_discounts_enabled}
        includeTaxes={settings.post_invoice_discounts_include_taxes}
        orgSlug={orgSlug}
        trackLotCosts={settings.lot_cost_tracking_enabled}
      />
    </div>
  );
}
