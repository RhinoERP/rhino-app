import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Productos y Stock") };

export default function StockLayout({ children }: { children: ReactNode }) {
  return children;
}
