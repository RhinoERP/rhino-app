// biome-ignore lint/style/noExportedImports: re-export needed for module consumers
import type { PaginatedResult, SortParam } from "@/types/pagination";
import type { Database } from "@/types/supabase";
export type { PaginatedResult, SortParam };

export type Customer = Database["public"]["Tables"]["customers"]["Row"] & {
  postal_code?: string | null;
  rubro?: string | null;
};

export type CustomerSale = {
  id: string;
  sale_number: number | null;
  status: Database["public"]["Enums"]["order_status"];
  sale_date: string;
  total_amount: number;
  invoice_type: Database["public"]["Enums"]["invoice_type"];
  invoice_number: string | null;
};

export type CustomerStats = {
  totalSales: number;
  totalAmount: number;
};

export type CustomerWithStats = Customer & {
  stats: CustomerStats;
  recentSales: CustomerSale[];
};

export type CustomerPaginatedParams = {
  page: number;
  pageSize: number;
  sort?: SortParam[];
  search?: string;
  status?: string;
  sellerId?: string;
};

export type CustomerMetrics = {
  totalCustomers: number;
  activeCustomers: number;
  archivedCustomers: number;
};
