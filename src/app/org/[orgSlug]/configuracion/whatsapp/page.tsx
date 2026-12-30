import WhatsAppConfigurationPage from "../../whatsapp/configuracion/page";

export const metadata = { title: "Configuración de WhatsApp" };

export default function WhatsAppSettingsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  return <WhatsAppConfigurationPage params={params} />;
}
