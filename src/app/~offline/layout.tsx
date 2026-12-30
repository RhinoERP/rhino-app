import type { ReactNode } from "react";
import { OfflineSnapshotAuthorizationMonitor } from "@/components/offline/offline-snapshot-authorization-monitor";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Acceso sin conexión") };

export default function OfflineLayout({ children }: { children: ReactNode }) {
  return (
    <OfflineSnapshotAuthorizationMonitor>
      {children}
    </OfflineSnapshotAuthorizationMonitor>
  );
}
