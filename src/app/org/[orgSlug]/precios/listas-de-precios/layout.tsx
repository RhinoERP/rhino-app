import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Listas proveedores") };

export default function PriceListsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
