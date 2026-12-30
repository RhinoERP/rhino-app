import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Gastos") };

export default function ExpensesLayout({ children }: { children: ReactNode }) {
  return children;
}
