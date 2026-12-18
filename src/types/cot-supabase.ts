// Supplement to the generated Supabase schema until the local database can
// regenerate src/types/supabase.ts after the COT migration is applied.
import type { Json } from "./supabase";

type Relation<
  Name extends string,
  Columns extends string,
  TargetTable extends string,
  ReferencedColumns extends string,
> = {
  foreignKeyName: Name;
  columns: Columns[];
  isOneToOne: false;
  referencedRelation: TargetTable;
  referencedColumns: ReferencedColumns[];
};

type Table<
  Row,
  Optional extends keyof Row = never,
  Computed extends keyof Row = never,
  Relationships extends readonly object[] = [],
> = {
  Row: Row;
  ComputedFields: never;
  Insert: Omit<Row, Optional | Computed> & Partial<Pick<Row, Optional>>;
  Update: Partial<Omit<Row, Computed>>;
  Relationships: Relationships;
};

export type CotTables = {
  cot_settings: Table<
    {
      organization_id: string;
      issuer_business_name: string | null;
      default_departure_time: string | null;
      document_policy: string;
      dispatch_policy: string;
      updated_at: string;
    },
    | "issuer_business_name"
    | "default_departure_time"
    | "document_policy"
    | "dispatch_policy"
    | "updated_at",
    never,
    [
      Relation<
        "cot_settings_organization_id_fkey",
        "organization_id",
        "organizations",
        "id"
      >,
    ]
  >;
  cot_origins: Table<
    {
      id: string;
      organization_id: string;
      warehouse_id: string | null;
      name: string;
      street: string;
      street_number: string | null;
      street_complement: string | null;
      postal_code: string;
      locality: string;
      province_code: string;
      plant_code: string;
      door_code: string;
      is_active: boolean;
      created_at: string;
      updated_at: string;
    },
    | "id"
    | "warehouse_id"
    | "street_number"
    | "street_complement"
    | "plant_code"
    | "door_code"
    | "is_active"
    | "created_at"
    | "updated_at",
    never,
    [
      Relation<
        "cot_origins_organization_id_fkey",
        "organization_id",
        "organizations",
        "id"
      >,
      Relation<
        "cot_origins_organization_id_warehouse_id_fkey",
        "organization_id" | "warehouse_id",
        "warehouses",
        "organization_id" | "id"
      >,
    ]
  >;
  cot_regulation_periods: Table<
    {
      id: string;
      valid_from: string;
      valid_until: string;
      threshold_amount: number;
      threshold_weight_kg: number;
      regulation_reference: string;
    },
    "id"
  >;
  vehicles: Table<
    {
      id: string;
      organization_id: string;
      carrier_id: string | null;
      plate: string;
      trailer_plate: string | null;
      description: string | null;
      is_active: boolean;
      created_at: string;
      updated_at: string;
    },
    | "id"
    | "carrier_id"
    | "trailer_plate"
    | "description"
    | "is_active"
    | "created_at"
    | "updated_at",
    never,
    [
      Relation<
        "vehicles_organization_id_fkey",
        "organization_id",
        "organizations",
        "id"
      >,
      Relation<
        "vehicles_organization_id_carrier_id_fkey",
        "organization_id" | "carrier_id",
        "carriers",
        "organization_id" | "id"
      >,
    ]
  >;
  cot_evaluations: Table<
    {
      id: string;
      organization_id: string;
      route_sheet_id: string;
      departure_at: string | null;
      regulation_period_id: string | null;
      net_amount_ars: number | null;
      known_weight_kg: number | null;
      required_by_amount: boolean;
      required_by_weight: boolean;
      required_by_special_regime: boolean;
      result: string;
      issues: NonNullable<Json>;
      source_fingerprint: string;
      evaluated_at: string;
      evaluated_by: string | null;
    },
    | "id"
    | "departure_at"
    | "regulation_period_id"
    | "net_amount_ars"
    | "known_weight_kg"
    | "required_by_amount"
    | "required_by_weight"
    | "required_by_special_regime"
    | "issues"
    | "evaluated_at"
    | "evaluated_by"
  >;
  cot_submissions: Table<
    {
      id: string;
      organization_id: string;
      route_sheet_id: string;
      evaluation_id: string | null;
      origin_id: string;
      environment: string;
      mode: string;
      status: string;
      file_name: string;
      file_sequence: number;
      file_path: string | null;
      file_hash: string;
      source_snapshot: NonNullable<Json>;
      arba_receipt_number: string | null;
      arba_integrity_code: string | null;
      response_raw: string | null;
      error_message: string | null;
      created_by: string;
      created_at: string;
      submitted_at: string | null;
      resolved_at: string | null;
    },
    | "id"
    | "evaluation_id"
    | "status"
    | "file_path"
    | "arba_receipt_number"
    | "arba_integrity_code"
    | "response_raw"
    | "error_message"
    | "created_at"
    | "submitted_at"
    | "resolved_at"
  >;
  cot_submission_documents: Table<
    {
      id: string;
      organization_id: string;
      submission_id: string;
      sales_order_id: string | null;
      order_remittance_id: string | null;
      voucher_type: string;
      point_of_sale: string;
      voucher_number: string;
      voucher_unique_code: string;
      declared_amount: number;
      cot_number: string | null;
      status: string;
      errors: NonNullable<Json>;
      valid_until: string | null;
      created_at: string;
      updated_at: string;
    },
    | "id"
    | "sales_order_id"
    | "order_remittance_id"
    | "cot_number"
    | "status"
    | "errors"
    | "valid_until"
    | "created_at"
    | "updated_at",
    "voucher_unique_code"
  >;
  cot_file_sequences: Table<{
    organization_id: string;
    environment: string;
    issuer_cuit: string;
    plant_code: string;
    door_code: string;
    sequence_date: string;
    last_sequence: number;
  }>;
};

export type CotFunctions = {
  reserve_cot_file_sequence: {
    Args: {
      p_organization_id: string;
      p_environment: string;
      p_issuer_cuit: string;
      p_plant_code: string;
      p_door_code: string;
      p_sequence_date: string;
    };
    Returns: number;
  };
  can_read_cot: {
    Args: { p_organization_id: string };
    Returns: boolean;
  };
  can_manage_cot_settings: {
    Args: { p_organization_id: string };
    Returns: boolean;
  };
};
