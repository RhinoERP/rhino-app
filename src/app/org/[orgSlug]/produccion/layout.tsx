import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Producción") };

export default function ProductionLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
