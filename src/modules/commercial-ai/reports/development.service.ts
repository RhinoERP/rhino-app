import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { createClient } from "@/lib/supabase/server";
import { todayInArgentina } from "../service/commercial-ai.service";
import type { FactRow } from "./aggregate";
import { addDays, lastMonths } from "./collections";
import {
  type CoverageRow,
  coverage,
  type DevMonth,
  monthlyCustomers,
  type PenetrationRow,
  type ProductivityRow,
  penetration,
  productivity,
  type RetentionSummary,
  retentionSummary,
} from "./development";
import { createDatasetReader, MAX_ROWS } from "./loaders";
import {
  availableDatasets,
  type ReportAccess,
  ReportError,
} from "./run-report";

/* Desarrollo comercial con los permisos y la cartera del usuario. */

export type DevelopmentData = {
  today: string;
  months: DevMonth[];
  retention: RetentionSummary;
  coverageByZone: CoverageRow[];
  coverageBySeller: CoverageRow[];
  brands: PenetrationRow[];
  categories: PenetrationRow[];
  suppliers: PenetrationRow[];
  activos90: number;
  skusPorCliente: number | null;
  sellersMonth: ProductivityRow[];
  sellers90: ProductivityRow[];
  zones90: ProductivityRow[];
  cartera: number;
  notes: string[];
};

export async function loadDevelopment(
  access: ReportAccess,
  options: { sellerId?: string | null } = {}
): Promise<DevelopmentData> {
  const ids = new Set(availableDatasets(access).map((d) => d.id));
  if (!ids.has("ventas")) {
    throw new ReportError("No tenés permiso para ver las ventas.");
  }
  const today = todayInArgentina();
  const read = createDatasetReader({
    db: createAdminClient() as unknown as SupabaseClient,
    userDb: (await createClient()) as unknown as SupabaseClient,
    organizationId: access.organizationId,
    orgSlug: access.orgSlug,
    today,
    restrictToUserId: access.isManager ? null : access.userId,
  });
  const from13 = `${lastMonths(today, 13)[0]}-01`;
  const from90 = addDays(today, -89);
  const empty = { rows: [] as FactRow[], truncated: false, notes: [] };
  const [sales, lines, customers, activity] = await Promise.all([
    read("ventas", { from: from13, to: today }),
    ids.has("ventas_productos")
      ? read("ventas_productos", { from: from90, to: today })
      : Promise.resolve(empty),
    ids.has("clientes")
      ? read("clientes", { from: from13, to: today })
      : Promise.resolve(empty),
    ids.has("actividad")
      ? read("actividad", { from: from90, to: today })
      : Promise.resolve(empty),
  ]);
  const sellerId = access.isManager ? (options.sellerId ?? null) : null;
  const bySeller = (rows: FactRow[]) =>
    sellerId
      ? rows.filter((r) => String(r.vendedor_id ?? "") === sellerId)
      : rows;
  const s = bySeller(sales.rows);
  const p = bySeller(lines.rows);
  const c = bySeller(customers.rows);
  const brands = penetration(p, "marca");
  const notes: string[] = [];
  if (sales.truncated || lines.truncated) {
    notes.push(
      `Hay más de ${MAX_ROWS.toLocaleString("es-AR")} líneas: se usan las primeras.`
    );
  }
  const monthStart = `${today.slice(0, 7)}-01`;
  return {
    today,
    months: monthlyCustomers(s, today, 12),
    retention: retentionSummary(s, today),
    coverageByZone: coverage(c, s, today, "localidad"),
    coverageBySeller: coverage(c, s, today, "vendedor"),
    brands: brands.rows.slice(0, 40),
    categories: penetration(p, "categoria").rows.slice(0, 40),
    suppliers: penetration(p, "proveedor").rows.slice(0, 40),
    activos90: brands.activos,
    skusPorCliente: brands.skusPorCliente,
    sellersMonth: productivity({
      sales: s,
      customers: c,
      activity: activity.rows,
      from: monthStart,
      to: today,
      field: "vendedor",
    }),
    sellers90: productivity({
      sales: s,
      customers: c,
      activity: activity.rows,
      from: from90,
      to: today,
      field: "vendedor",
    }),
    zones90: productivity({
      sales: s,
      customers: c,
      activity: [],
      from: from90,
      to: today,
      field: "localidad",
    }),
    cartera: c.length,
    notes,
  };
}
