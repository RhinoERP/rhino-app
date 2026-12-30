import type { ReactNode } from "react";

import { sectionTitle } from "@/lib/section-title";

export const metadata = {
  title: sectionTitle("Ventas históricas CHESS"),
  description: "Consulta comprobantes históricos importados desde CHESS",
};

export default function HistoricalSalesLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
