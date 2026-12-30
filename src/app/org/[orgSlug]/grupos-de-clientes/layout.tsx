import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Grupos de clientes") };

export default function CustomerGroupsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
