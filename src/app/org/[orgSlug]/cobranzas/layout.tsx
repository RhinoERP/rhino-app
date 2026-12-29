import { sectionTitle } from "@/lib/section-title";
import { getCollectionsPageAccess } from "@/modules/collections/service/collections-access.service";

export const metadata = { title: sectionTitle("Cobranzas") };

type CollectionsModuleLayoutProps = {
  children: React.ReactNode;
  params: Promise<{
    orgSlug: string;
  }>;
};

export default async function CollectionsModuleLayout({
  children,
  params,
}: CollectionsModuleLayoutProps) {
  const { orgSlug } = await params;
  await getCollectionsPageAccess(orgSlug);

  return children;
}
