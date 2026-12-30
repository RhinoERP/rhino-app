import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Comisiones") };

export default function CommissionsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
