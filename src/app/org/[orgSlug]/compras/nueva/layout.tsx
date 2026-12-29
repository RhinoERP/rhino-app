import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Nueva compra") };

export default function NewPurchaseLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
