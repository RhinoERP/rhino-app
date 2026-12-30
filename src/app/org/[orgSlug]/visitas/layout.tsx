import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Visitas") };

export default function VisitsLayout({ children }: { children: ReactNode }) {
  return children;
}
