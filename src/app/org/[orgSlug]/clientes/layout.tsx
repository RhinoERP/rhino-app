import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Clientes") };

export default function CustomersLayout({ children }: { children: ReactNode }) {
  return children;
}
