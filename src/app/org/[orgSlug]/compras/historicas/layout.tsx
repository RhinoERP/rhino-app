import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Compras históricas CHESS") };

export default function HistoricalPurchasesLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
