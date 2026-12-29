import { ConfigurablePriceListsSettings } from "@/components/configuration/configurable-price-lists-settings";
import { DueDaysSettings } from "@/components/configuration/due-days-settings";
import { InitialBalancesSettings } from "@/components/configuration/initial-balances-settings";
import { InvoiceBackedDebtSettings } from "@/components/configuration/invoice-backed-debt-settings";

type CondicionesDeVentaPageProps = {
  params: Promise<{
    orgSlug: string;
  }>;
};

export const metadata = { title: "Condiciones de Venta" };

export default async function CondicionesDeVentaPage({
  params,
}: CondicionesDeVentaPageProps) {
  const { orgSlug } = await params;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl">Condiciones de Venta</h1>
        <p className="text-muted-foreground text-sm">
          Configurá los plazos y condiciones que se aplican a las ventas por
          defecto.
        </p>
      </div>

      <DueDaysSettings orgSlug={orgSlug} />
      <InvoiceBackedDebtSettings orgSlug={orgSlug} />
      <ConfigurablePriceListsSettings orgSlug={orgSlug} />
      <InitialBalancesSettings orgSlug={orgSlug} />
    </div>
  );
}
