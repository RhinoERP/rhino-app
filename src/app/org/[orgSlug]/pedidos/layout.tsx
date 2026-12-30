import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Pedidos") };

export default function OrdersLayout({ children }: { children: ReactNode }) {
  return children;
}
