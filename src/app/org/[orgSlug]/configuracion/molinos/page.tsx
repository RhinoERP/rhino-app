import { BrandSettingsPanel } from "@/components/integrations/brand-settings-panel";
import { ExportWindowNotice } from "@/components/integrations/export-window-notice";
import { MolinosExportPanel } from "@/components/integrations/molinos-export-panel";

export default async function MolinosPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  return (
    <section className="space-y-4">
      <h1 className="font-semibold text-2xl">Integración Molinos</h1>
      <p className="text-muted-foreground">
        Descargá los archivos semanales de ancho fijo y probalos en SIG ETL.
        Cada reenvío reemplaza la información completa de esa semana y sucursal.
      </p>
      <ExportWindowNotice />
      <BrandSettingsPanel orgSlug={orgSlug} provider="MOLINOS" />
      <MolinosExportPanel orgSlug={orgSlug} />
    </section>
  );
}
