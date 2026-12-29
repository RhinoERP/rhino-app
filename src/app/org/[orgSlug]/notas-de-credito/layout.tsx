import type { ReactNode } from "react";
import { sectionTitle } from "@/lib/section-title";
import { guardOrganizationPermissionAccess } from "@/modules/organizations/service/module-access.service";
import { READ_PERMISSIONS } from "@/modules/organizations/utils/permission-groups";

export const metadata = { title: sectionTitle("Notas de Crédito") };

type CreditNotesLayoutProps = {
  children: ReactNode;
  params: Promise<{ orgSlug: string }>;
};

export default async function CreditNotesLayout({
  children,
  params,
}: CreditNotesLayoutProps) {
  const { orgSlug } = await params;
  await guardOrganizationPermissionAccess(
    orgSlug,
    READ_PERMISSIONS.creditnotes
  );

  return children;
}
