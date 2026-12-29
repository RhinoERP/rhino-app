import { sectionTitle } from "@/lib/section-title";
import {
  guardOrganizationModuleAccess,
  guardOrganizationPermissionAccess,
} from "@/modules/organizations/service/module-access.service";
import { READ_PERMISSIONS } from "@/modules/organizations/utils/permission-groups";

export const metadata = { title: sectionTitle("Ventas") };

type SalesModuleLayoutProps = {
  children: React.ReactNode;
  params: Promise<{
    orgSlug: string;
  }>;
};

export default async function SalesModuleLayout({
  children,
  params,
}: SalesModuleLayoutProps) {
  const { orgSlug } = await params;
  await guardOrganizationModuleAccess(orgSlug, "wholesale");
  await guardOrganizationPermissionAccess(orgSlug, READ_PERMISSIONS.sales);

  return children;
}
