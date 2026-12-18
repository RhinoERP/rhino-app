import { BrandSettingsPanel } from "@/components/integrations/brand-settings-panel";
import { ExportWindowNotice } from "@/components/integrations/export-window-notice";
import { MolinosExportPanel } from "@/components/integrations/molinos-export-panel";

export default async function PernodPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  return (
    <section className="space-y-4">
      <h1 className="font-semibold text-2xl">Integración Pernod Ricard</h1>
      <p className="text-muted-foreground">
        Descargá y validá los archivos en SIG ETL develop antes de habilitar
        producción. Cada reenvío reemplaza la semana completa.
      </p>
      <ExportWindowNotice />
      <BrandSettingsPanel orgSlug={orgSlug} provider="PERNOD" />
      <MolinosExportPanel orgSlug={orgSlug} provider="pernod" />
    </section>
  );
}
