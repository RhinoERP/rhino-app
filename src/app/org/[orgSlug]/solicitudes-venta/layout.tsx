import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = { title: sectionTitle("Mis cotizaciones") };

export default function QuoteRequestsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
