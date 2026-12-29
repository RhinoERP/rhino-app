import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Proveedores") };

export default function SuppliersLayout({ children }: { children: ReactNode }) {
  return children;
}
