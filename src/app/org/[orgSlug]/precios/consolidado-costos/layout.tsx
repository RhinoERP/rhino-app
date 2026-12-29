import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Consolidado de costos") };

export default function ConsolidatedCostsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
