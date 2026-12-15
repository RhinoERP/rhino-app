import type { FactRow } from "./aggregate";

export type ReportExclusions = {
  report_excluded_seller_ids: string[];
  report_excluded_customer_ids: string[];
};

/** Use the switch's requested value rather than flipping a possibly stale draft. */
export function setReportExclusion(
  current: ReportExclusions,
  key: keyof ReportExclusions,
  id: string,
  checked: boolean
): ReportExclusions {
  const values = current[key];
  if (checked && values.includes(id)) {
    return current;
  }
  return {
    ...current,
    [key]: checked ? [...values, id] : values.filter((value) => value !== id),
  };
}

/** Apply the same exclusions before every aggregation (including comparisons). */
export function excludeReportRows(
  rows: FactRow[],
  exclusions: ReportExclusions
): FactRow[] {
  const sellers = new Set(exclusions.report_excluded_seller_ids);
  const customers = new Set(exclusions.report_excluded_customer_ids);
  if (!(sellers.size || customers.size)) {
    return rows;
  }
  return rows.filter(
    (row) =>
      !(
        sellers.has(String(row.vendedor_id ?? "")) ||
        customers.has(String(row.cliente_id ?? ""))
      )
  );
}
