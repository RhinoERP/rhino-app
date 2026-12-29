import { redirect } from "next/navigation";
import { ReportsPage } from "@/components/reports/reports-page";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import {
  availableDatasets,
  resolveReportAccess,
} from "@/modules/reports/run-report";

export const metadata = { title: "Reportes" };

export default async function ReportesPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const access = await resolveReportAccess(orgSlug).catch(() => null);
  if (!(access && availableDatasets(access).length)) {
    redirect(`/org/${orgSlug}`);
  }
  const organization = await getOrganizationBySlug(orgSlug);
  return (
    <ReportsPage
      isManager={access.isManager}
      orgName={organization?.name ?? orgSlug}
      orgSlug={orgSlug}
    />
  );
}
