import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Ventas de Mercado Libre") };

export default function MeliSalesLayout({ children }: { children: ReactNode }) {
  return children;
}
