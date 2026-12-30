import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Cobranzas de Mercado Libre") };

export default function MeliCollectionsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
