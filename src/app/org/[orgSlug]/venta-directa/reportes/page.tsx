import { PosReportsView } from "@/components/pos-reports/pos-reports-view";
import { guardOrganizationModuleAccess } from "@/modules/organizations/service/module-access.service";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";

/** Reportes del local: solo para empresas con el módulo Venta directa. */
export const metadata = { title: "Reportes del local" };

export default async function PosReportsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  await guardOrganizationModuleAccess(orgSlug, "pos");
  await ensure(["pos.read", "pos.read.all", "pos.manage"], orgSlug);
  return <PosReportsView orgSlug={orgSlug} />;
}
