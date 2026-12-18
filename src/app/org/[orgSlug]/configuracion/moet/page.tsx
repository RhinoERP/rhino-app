import { BrandSettingsPanel } from "@/components/integrations/brand-settings-panel";
import { ExportWindowNotice } from "@/components/integrations/export-window-notice";
import { MoetExportPanel } from "@/components/integrations/moet-export-panel";

export default async function MoetPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  return (
    <section className="space-y-4">
      <h1 className="font-semibold text-2xl">Exportación Moët Hennessy</h1>
      <p className="text-muted-foreground">
        Descargá y verificá cada CSV antes de enviarlo al FTP. El sell-out
        incluye las operaciones desde el primer día del mes hasta la fecha
        elegida; el stock corresponde al cierre del mes de esa fecha.
      </p>
      <ExportWindowNotice />
      <BrandSettingsPanel orgSlug={orgSlug} provider="MOET" />
      <MoetExportPanel orgSlug={orgSlug} />
    </section>
  );
}
