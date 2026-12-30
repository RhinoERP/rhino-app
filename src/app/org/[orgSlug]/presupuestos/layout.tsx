import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Presupuestos") };

export default function QuotesLayout({ children }: { children: ReactNode }) {
  return children;
}
