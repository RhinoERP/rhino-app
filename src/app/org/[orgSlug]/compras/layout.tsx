import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Compras") };

export default function PurchasesLayout({ children }: { children: ReactNode }) {
  return children;
}
