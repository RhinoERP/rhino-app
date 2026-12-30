import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";

type ManualAdjustmentCostRow = {
  movement_id: string;
  organization_id: string;
  revision_id: string;
  unit_cost_ars: number;
  reason: string;
};

type Public = Database["public"];

// Schema delta until the generated types are refreshed from the migrated DB.
type ManualAdjustmentDatabase = Omit<Database, "public"> & {
  public: Omit<Public, "Tables" | "Functions"> & {
    Tables: Public["Tables"] & {
      kardex_manual_adjustment_costs: {
        Row: ManualAdjustmentCostRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Functions: Public["Functions"] & {
      record_kardex_manual_adjustment_cost: {
        Args: {
          p_org_id: string;
          p_movement_id: string;
          p_unit_cost_ars: number;
          p_reason: string;
          p_expected_revision?: string;
        };
        Returns: undefined;
      };
      apply_kardex_costed_adjustment: {
        Args: {
          p_org_id: string;
          p_warehouse_id: string;
          p_product_id: string;
          p_lot_id: string;
          p_quantity: number;
          p_unit_cost_ars: number;
          p_cost_reason: string;
          p_unit_quantity?: number;
          p_reason?: string;
        };
        Returns: string;
      };
    };
  };
};

export function manualAdjustmentDb(client: SupabaseClient<Database>) {
  return client as unknown as SupabaseClient<ManualAdjustmentDatabase>;
}
