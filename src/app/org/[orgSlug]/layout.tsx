import { redirect } from "next/navigation";
import { Suspense } from "react";

import { PermissionsProvider } from "@/components/auth/permissions-provider";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { BottomNav } from "@/components/layout/bottom-nav";
import { MobileOrganizationSwitcher } from "@/components/layout/mobile-organization-switcher";
import { OfflineCommandSync } from "@/components/offline/offline-command-sync";
import { OfflineDataManager } from "@/components/offline/offline-data-manager";
import { OfflineLifecycle } from "@/components/offline/offline-lifecycle";
import { OfflineSalesRefresh } from "@/components/offline/offline-sales-refresh";
import { PwaInstallBanner } from "@/components/pwa/pwa-install-banner";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { getOrganizationLayoutData } from "@/modules/organizations/service/organizations.service";
import { organizationSettingsSchema } from "@/modules/organizations/types/organization-settings";

type OrganizationLayoutProps = {
  children: React.ReactNode;
  params: Promise<{
    orgSlug: string;
  }>;
};

function LoadingSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );
}

async function OrganizationLayoutContent({
  children,
  params,
}: OrganizationLayoutProps) {
  const { orgSlug } = await params;

  const layoutData = await getOrganizationLayoutData(orgSlug);

  if (!layoutData) {
    redirect("/");
  }

  const { permissions, user, organizations, currentOrganization } = layoutData;
  const { data: settingsRow } = await createAdminClient()
    .from("organization_settings")
    .select("settings")
    .eq("organization_id", currentOrganization.id)
    .maybeSingle();
  const sellerReportsEnabled =
    organizationSettingsSchema.safeParse(settingsRow?.settings ?? {}).data
      ?.seller_reports_enabled === true;
  const ownerUserId = String(user?.sub ?? "");

  return (
    <PermissionsProvider initialPermissions={permissions} orgSlug={orgSlug}>
      {ownerUserId && <OfflineLifecycle ownerUserId={ownerUserId} />}
      {ownerUserId && (
        <OfflineSalesRefresh
          organizationId={currentOrganization.id}
          orgSlug={orgSlug}
          ownerUserId={ownerUserId}
        />
      )}
      {ownerUserId && <OfflineCommandSync ownerUserId={ownerUserId} />}
      <SidebarProvider>
        <AppSidebar
          organizations={organizations}
          orgSlug={orgSlug}
          sellerReportsEnabled={sellerReportsEnabled}
          user={{
            email: user?.email as string | undefined,
            name: user?.user_metadata?.full_name as string | undefined,
            avatar: user?.picture as string | undefined,
          }}
        />
        <SidebarInset className="min-w-0">
          <MobileOrganizationSwitcher
            currentOrganization={currentOrganization}
            organizations={organizations}
          />
          <OfflineDataManager
            organizationId={currentOrganization.id}
            orgSlug={orgSlug}
            ownerUserId={ownerUserId}
            wholesaleEnabled={currentOrganization.wholesale_enabled ?? true}
          />
          <div className="flex flex-1 flex-col gap-4 p-2 pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-4">
            {children}
          </div>
          <BottomNav
            canManageSales={
              permissions.includes("sales.manage") ||
              permissions.includes("sales.manage.all") ||
              permissions.includes("organization.admin")
            }
            orgSlug={orgSlug}
            wholesaleEnabled={currentOrganization.wholesale_enabled ?? true}
          />
          <PwaInstallBanner
            wholesaleEnabled={currentOrganization.wholesale_enabled ?? true}
          />
        </SidebarInset>
      </SidebarProvider>
    </PermissionsProvider>
  );
}

export default function OrganizationLayout(props: OrganizationLayoutProps) {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <OrganizationLayoutContent {...props} />
    </Suspense>
  );
}
