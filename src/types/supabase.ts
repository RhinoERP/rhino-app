import type { CotFunctions, CotTables } from "./cot-supabase";

export type Json = string | number | boolean | null | {
    [key: string]: Json | undefined;
} | Json[];
export type Database = {
    // Allows to automatically instantiate createClient with right options
    // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
    __InternalSupabase: {
        PostgrestVersion: "14.5";
    };
    public: {
        Tables: {
            accounting_pending_events: {
                Row: {
                    created_at: string;
                    error_message: string | null;
                    event_type: string;
                    id: string;
                    organization_id: string;
                    payload: NonNullable<Json>;
                    source_id: string;
                    source_table: string;
                    status: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    error_message?: string | null;
                    event_type: string;
                    id?: string;
                    organization_id: string;
                    payload: NonNullable<Json>;
                    source_id: string;
                    source_table: string;
                    status?: string;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    error_message?: string | null;
                    event_type?: string;
                    id?: string;
                    organization_id?: string;
                    payload?: NonNullable<Json>;
                    source_id?: string;
                    source_table?: string;
                    status?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "accounting_pending_events_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            accounts_payable: {
                Row: {
                    amount_ars: number | null;
                    created_at: string | null;
                    currency: string;
                    due_date: string;
                    exchange_rate: number | null;
                    id: string;
                    organization_id: string;
                    pending_balance: number;
                    purchase_order_id: string | null;
                    status: string;
                    supplier_id: string;
                    supplier_invoice_id: string | null;
                    total_amount: number;
                };
                ComputedFields: never;
                Insert: {
                    amount_ars?: number | null;
                    created_at?: string | null;
                    currency?: string;
                    due_date: string;
                    exchange_rate?: number | null;
                    id?: string;
                    organization_id: string;
                    pending_balance: number;
                    purchase_order_id?: string | null;
                    status?: string;
                    supplier_id: string;
                    supplier_invoice_id?: string | null;
                    total_amount: number;
                };
                Update: {
                    amount_ars?: number | null;
                    created_at?: string | null;
                    currency?: string;
                    due_date?: string;
                    exchange_rate?: number | null;
                    id?: string;
                    organization_id?: string;
                    pending_balance?: number;
                    purchase_order_id?: string | null;
                    status?: string;
                    supplier_id?: string;
                    supplier_invoice_id?: string | null;
                    total_amount?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "accounts_payable_po_fkey";
                        columns: [
                            "purchase_order_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "purchase_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "accounts_payable_supplier_fkey";
                        columns: [
                            "supplier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "suppliers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "accounts_payable_supplier_invoice_id_fkey";
                        columns: [
                            "supplier_invoice_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "supplier_invoices";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            accounts_receivable: {
                Row: {
                    created_at: string | null;
                    currency: string;
                    customer_id: string;
                    deferred_by_sales_advance_id: string | null;
                    due_date: string;
                    id: string;
                    is_collection_deferred: boolean;
                    manual_fiscal_invoice_id: string | null;
                    organization_id: string;
                    pending_balance: number;
                    sales_order_id: string | null;
                    status: Database["public"]["Enums"]["receivable_status"];
                    total_amount: number;
                    updated_at: string | null;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string | null;
                    currency?: string;
                    customer_id: string;
                    deferred_by_sales_advance_id?: string | null;
                    due_date: string;
                    id?: string;
                    is_collection_deferred?: boolean;
                    manual_fiscal_invoice_id?: string | null;
                    organization_id: string;
                    pending_balance: number;
                    sales_order_id?: string | null;
                    status?: Database["public"]["Enums"]["receivable_status"];
                    total_amount: number;
                    updated_at?: string | null;
                };
                Update: {
                    created_at?: string | null;
                    currency?: string;
                    customer_id?: string;
                    deferred_by_sales_advance_id?: string | null;
                    due_date?: string;
                    id?: string;
                    is_collection_deferred?: boolean;
                    manual_fiscal_invoice_id?: string | null;
                    organization_id?: string;
                    pending_balance?: number;
                    sales_order_id?: string | null;
                    status?: Database["public"]["Enums"]["receivable_status"];
                    total_amount?: number;
                    updated_at?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "accounts_receivable_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "accounts_receivable_deferred_by_sales_advance_id_fkey";
                        columns: [
                            "deferred_by_sales_advance_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_advances";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "accounts_receivable_manual_fiscal_invoice_id_fkey";
                        columns: [
                            "manual_fiscal_invoice_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "manual_fiscal_invoices";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "accounts_receivable_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "accounts_receivable_sales_order_id_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            advance_receipt_items: {
                Row: {
                    amount: number;
                    bank_name: string | null;
                    created_at: string;
                    due_date: string | null;
                    id: string;
                    item_type: string;
                    receipt_id: string;
                    reference: string | null;
                };
                ComputedFields: never;
                Insert: {
                    amount: number;
                    bank_name?: string | null;
                    created_at?: string;
                    due_date?: string | null;
                    id?: string;
                    item_type: string;
                    receipt_id: string;
                    reference?: string | null;
                };
                Update: {
                    amount?: number;
                    bank_name?: string | null;
                    created_at?: string;
                    due_date?: string | null;
                    id?: string;
                    item_type?: string;
                    receipt_id?: string;
                    reference?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "advance_receipt_items_receipt_id_fkey";
                        columns: [
                            "receipt_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "advance_receipts";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            advance_receipts: {
                Row: {
                    advance_id: string;
                    collected_at: string;
                    created_at: string;
                    id: string;
                    notes: string | null;
                    organization_id: string;
                    receipt_number: number;
                    total_amount: number;
                };
                ComputedFields: never;
                Insert: {
                    advance_id: string;
                    collected_at?: string;
                    created_at?: string;
                    id?: string;
                    notes?: string | null;
                    organization_id: string;
                    receipt_number?: number;
                    total_amount: number;
                };
                Update: {
                    advance_id?: string;
                    collected_at?: string;
                    created_at?: string;
                    id?: string;
                    notes?: string | null;
                    organization_id?: string;
                    receipt_number?: number;
                    total_amount?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "advance_receipts_advance_id_fkey";
                        columns: [
                            "advance_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sale_advances";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "advance_receipts_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            arca_operator_profiles: {
                Row: {
                    cert_alias: string;
                    cert_encrypted: string | null;
                    cert_expires_at: string | null;
                    created_at: string;
                    environment: string;
                    id: string;
                    key_encrypted: string | null;
                    last_error: string | null;
                    last_tested_at: string | null;
                    login_encrypted: string | null;
                    operator_cuit: string;
                    password_encrypted: string | null;
                    status: string;
                    updated_at: string;
                    wsfe_authorized_at: string | null;
                    wsfe_last_checked_at: string | null;
                    wsfe_last_error: string | null;
                };
                ComputedFields: never;
                Insert: {
                    cert_alias: string;
                    cert_encrypted?: string | null;
                    cert_expires_at?: string | null;
                    created_at?: string;
                    environment: string;
                    id?: string;
                    key_encrypted?: string | null;
                    last_error?: string | null;
                    last_tested_at?: string | null;
                    login_encrypted?: string | null;
                    operator_cuit: string;
                    password_encrypted?: string | null;
                    status?: string;
                    updated_at?: string;
                    wsfe_authorized_at?: string | null;
                    wsfe_last_checked_at?: string | null;
                    wsfe_last_error?: string | null;
                };
                Update: {
                    cert_alias?: string;
                    cert_encrypted?: string | null;
                    cert_expires_at?: string | null;
                    created_at?: string;
                    environment?: string;
                    id?: string;
                    key_encrypted?: string | null;
                    last_error?: string | null;
                    last_tested_at?: string | null;
                    login_encrypted?: string | null;
                    operator_cuit?: string;
                    password_encrypted?: string | null;
                    status?: string;
                    updated_at?: string;
                    wsfe_authorized_at?: string | null;
                    wsfe_last_checked_at?: string | null;
                    wsfe_last_error?: string | null;
                };
                Relationships: [
                ];
            };
            bank_accounts: {
                Row: {
                    account_number: string | null;
                    bank_name: string;
                    created_at: string;
                    currency: string;
                    current_balance: number;
                    id: string;
                    is_active: boolean;
                    name: string;
                    organization_id: string;
                };
                ComputedFields: never;
                Insert: {
                    account_number?: string | null;
                    bank_name: string;
                    created_at?: string;
                    currency?: string;
                    current_balance?: number;
                    id?: string;
                    is_active?: boolean;
                    name: string;
                    organization_id: string;
                };
                Update: {
                    account_number?: string | null;
                    bank_name?: string;
                    created_at?: string;
                    currency?: string;
                    current_balance?: number;
                    id?: string;
                    is_active?: boolean;
                    name?: string;
                    organization_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "bank_accounts_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            bank_movements: {
                Row: {
                    accounting_account_code: string | null;
                    accounting_account_name: string | null;
                    amount: number;
                    bank_account_id: string;
                    concept: string;
                    created_at: string;
                    created_by: string | null;
                    id: string;
                    movement_date: string;
                    movement_type: string;
                    notes: string | null;
                    organization_id: string;
                };
                ComputedFields: never;
                Insert: {
                    accounting_account_code?: string | null;
                    accounting_account_name?: string | null;
                    amount: number;
                    bank_account_id: string;
                    concept: string;
                    created_at?: string;
                    created_by?: string | null;
                    id?: string;
                    movement_date: string;
                    movement_type: string;
                    notes?: string | null;
                    organization_id: string;
                };
                Update: {
                    accounting_account_code?: string | null;
                    accounting_account_name?: string | null;
                    amount?: number;
                    bank_account_id?: string;
                    concept?: string;
                    created_at?: string;
                    created_by?: string | null;
                    id?: string;
                    movement_date?: string;
                    movement_type?: string;
                    notes?: string | null;
                    organization_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "bank_movements_bank_account_id_fkey";
                        columns: [
                            "bank_account_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "bank_accounts";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "bank_movements_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            carriers: {
                Row: {
                    created_at: string;
                    cuit: string | null;
                    email: string | null;
                    id: string;
                    is_active: boolean;
                    is_own_fleet: boolean | null;
                    name: string;
                    organization_id: string;
                    phone: string | null;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    cuit?: string | null;
                    email?: string | null;
                    id?: string;
                    is_active?: boolean;
                    is_own_fleet?: boolean | null;
                    name: string;
                    organization_id: string;
                    phone?: string | null;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    cuit?: string | null;
                    email?: string | null;
                    id?: string;
                    is_active?: boolean;
                    is_own_fleet?: boolean | null;
                    name?: string;
                    organization_id?: string;
                    phone?: string | null;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "carriers_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            categories: {
                Row: {
                    created_at: string | null;
                    id: string;
                    name: string;
                    organization_id: string;
                    parent_id: string | null;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string | null;
                    id?: string;
                    name: string;
                    organization_id: string;
                    parent_id?: string | null;
                };
                Update: {
                    created_at?: string | null;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                    parent_id?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "categories_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "categories_parent_id_fkey";
                        columns: [
                            "parent_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "categories";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            category_accounting_rules: {
                Row: {
                    account_code: string;
                    category_id: string;
                    created_at: string;
                    id: string;
                    organization_id: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    account_code: string;
                    category_id: string;
                    created_at?: string;
                    id?: string;
                    organization_id: string;
                    updated_at?: string;
                };
                Update: {
                    account_code?: string;
                    category_id?: string;
                    created_at?: string;
                    id?: string;
                    organization_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "category_accounting_rules_category_id_fkey";
                        columns: [
                            "category_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "categories";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "category_accounting_rules_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            commercial_ai_events: {
                Row: {
                    actor_id: string | null;
                    actor_name: string | null;
                    body: string;
                    created_at: string;
                    customer_id: string;
                    id: string;
                    kind: string;
                    opportunity_key: string | null;
                    organization_id: string;
                };
                ComputedFields: never;
                Insert: {
                    actor_id?: string | null;
                    actor_name?: string | null;
                    body: string;
                    created_at?: string;
                    customer_id: string;
                    id?: string;
                    kind?: string;
                    opportunity_key?: string | null;
                    organization_id: string;
                };
                Update: {
                    actor_id?: string | null;
                    actor_name?: string | null;
                    body?: string;
                    created_at?: string;
                    customer_id?: string;
                    id?: string;
                    kind?: string;
                    opportunity_key?: string | null;
                    organization_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "commercial_ai_events_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_ai_events_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            commercial_ai_goals: {
                Row: {
                    created_by: string | null;
                    id: string;
                    levers: NonNullable<Json>;
                    organization_id: string;
                    period_month: string;
                    seller_id: string | null;
                    target_amount: number;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    created_by?: string | null;
                    id?: string;
                    levers?: NonNullable<Json>;
                    organization_id: string;
                    period_month: string;
                    seller_id?: string | null;
                    target_amount: number;
                    updated_at?: string;
                };
                Update: {
                    created_by?: string | null;
                    id?: string;
                    levers?: NonNullable<Json>;
                    organization_id?: string;
                    period_month?: string;
                    seller_id?: string | null;
                    target_amount?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "commercial_ai_goals_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            commercial_ai_opportunity_states: {
                Row: {
                    contacted_at: string | null;
                    customer_id: string;
                    last_touched_at: string | null;
                    opportunity_key: string;
                    organization_id: string;
                    seller_id: string | null;
                    snooze_until: string | null;
                    stage: string;
                    updated_at: string;
                    updated_by: string | null;
                };
                ComputedFields: never;
                Insert: {
                    contacted_at?: string | null;
                    customer_id: string;
                    last_touched_at?: string | null;
                    opportunity_key: string;
                    organization_id: string;
                    seller_id?: string | null;
                    snooze_until?: string | null;
                    stage?: string;
                    updated_at?: string;
                    updated_by?: string | null;
                };
                Update: {
                    contacted_at?: string | null;
                    customer_id?: string;
                    last_touched_at?: string | null;
                    opportunity_key?: string;
                    organization_id?: string;
                    seller_id?: string | null;
                    snooze_until?: string | null;
                    stage?: string;
                    updated_at?: string;
                    updated_by?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "commercial_ai_opportunity_states_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_ai_opportunity_states_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            commercial_ai_settings: {
                Row: {
                    config: NonNullable<Json>;
                    organization_id: string;
                    updated_at: string;
                    updated_by: string | null;
                };
                ComputedFields: never;
                Insert: {
                    config?: NonNullable<Json>;
                    organization_id: string;
                    updated_at?: string;
                    updated_by?: string | null;
                };
                Update: {
                    config?: NonNullable<Json>;
                    organization_id?: string;
                    updated_at?: string;
                    updated_by?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "commercial_ai_settings_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            commercial_ai_tasks: {
                Row: {
                    body: string;
                    created_at: string;
                    created_by: string | null;
                    customer_id: string;
                    done_at: string | null;
                    due_date: string;
                    id: string;
                    organization_id: string;
                    seller_id: string | null;
                };
                ComputedFields: never;
                Insert: {
                    body: string;
                    created_at?: string;
                    created_by?: string | null;
                    customer_id: string;
                    done_at?: string | null;
                    due_date: string;
                    id?: string;
                    organization_id: string;
                    seller_id?: string | null;
                };
                Update: {
                    body?: string;
                    created_at?: string;
                    created_by?: string | null;
                    customer_id?: string;
                    done_at?: string | null;
                    due_date?: string;
                    id?: string;
                    organization_id?: string;
                    seller_id?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "commercial_ai_tasks_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_ai_tasks_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            commercial_customer_locations: {
                Row: {
                    approved_at: string | null;
                    approved_by: string | null;
                    created_at: string;
                    customer_id: string;
                    latitude: number;
                    longitude: number;
                    organization_id: string;
                    proposed_by_visit_id: string | null;
                };
                ComputedFields: never;
                Insert: {
                    approved_at?: string | null;
                    approved_by?: string | null;
                    created_at?: string;
                    customer_id: string;
                    latitude: number;
                    longitude: number;
                    organization_id: string;
                    proposed_by_visit_id?: string | null;
                };
                Update: {
                    approved_at?: string | null;
                    approved_by?: string | null;
                    created_at?: string;
                    customer_id?: string;
                    latitude?: number;
                    longitude?: number;
                    organization_id?: string;
                    proposed_by_visit_id?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "commercial_customer_locations_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_customer_locations_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_customer_locations_proposed_by_visit_id_fkey";
                        columns: [
                            "proposed_by_visit_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "commercial_visits";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            commercial_location_proposals: {
                Row: {
                    accuracy_m: number | null;
                    customer_id: string;
                    id: string;
                    latitude: number | null;
                    longitude: number | null;
                    method: string;
                    organization_id: string;
                    proposed_address: string | null;
                    proposed_at: string;
                    proposed_by: string;
                    proposed_city: string | null;
                    review_reason: string | null;
                    reviewed_at: string | null;
                    reviewed_by: string | null;
                    site_id: string | null;
                    status: string;
                    visit_id: string;
                };
                ComputedFields: never;
                Insert: {
                    accuracy_m?: number | null;
                    customer_id: string;
                    id?: string;
                    latitude?: number | null;
                    longitude?: number | null;
                    method: string;
                    organization_id: string;
                    proposed_address?: string | null;
                    proposed_at?: string;
                    proposed_by: string;
                    proposed_city?: string | null;
                    review_reason?: string | null;
                    reviewed_at?: string | null;
                    reviewed_by?: string | null;
                    site_id?: string | null;
                    status?: string;
                    visit_id: string;
                };
                Update: {
                    accuracy_m?: number | null;
                    customer_id?: string;
                    id?: string;
                    latitude?: number | null;
                    longitude?: number | null;
                    method?: string;
                    organization_id?: string;
                    proposed_address?: string | null;
                    proposed_at?: string;
                    proposed_by?: string;
                    proposed_city?: string | null;
                    review_reason?: string | null;
                    reviewed_at?: string | null;
                    reviewed_by?: string | null;
                    site_id?: string | null;
                    status?: string;
                    visit_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "commercial_location_proposals_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_location_proposals_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_location_proposals_visit_id_fkey";
                        columns: [
                            "visit_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "commercial_visits";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_proposals_site_customer_fkey";
                        columns: [
                            "organization_id",
                            "customer_id",
                            "site_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customer_sites";
                        referencedColumns: [
                            "organization_id",
                            "customer_id",
                            "id"
                        ];
                    }
                ];
            };
            commercial_route_events: {
                Row: {
                    action: string;
                    actor_id: string;
                    created_at: string;
                    details: NonNullable<Json>;
                    id: number;
                    route_id: string;
                };
                ComputedFields: never;
                Insert: {
                    action: string;
                    actor_id: string;
                    created_at?: string;
                    details?: NonNullable<Json>;
                    id?: never;
                    route_id: string;
                };
                Update: {
                    action?: string;
                    actor_id?: string;
                    created_at?: string;
                    details?: NonNullable<Json>;
                    id?: never;
                    route_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "commercial_route_events_route_id_fkey";
                        columns: [
                            "route_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "commercial_routes";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            commercial_routes: {
                Row: {
                    closed_at: string | null;
                    created_at: string;
                    id: string;
                    organization_id: string;
                    route_date: string;
                    route_number: number;
                    seller_id: string;
                    status: string;
                };
                ComputedFields: never;
                Insert: {
                    closed_at?: string | null;
                    created_at?: string;
                    id?: string;
                    organization_id: string;
                    route_date: string;
                    route_number: number;
                    seller_id: string;
                    status?: string;
                };
                Update: {
                    closed_at?: string | null;
                    created_at?: string;
                    id?: string;
                    organization_id?: string;
                    route_date?: string;
                    route_number?: number;
                    seller_id?: string;
                    status?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "commercial_routes_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            commercial_site_proposals: {
                Row: {
                    address: string;
                    city: string;
                    customer_id: string;
                    id: string;
                    latitude: number | null;
                    longitude: number | null;
                    name: string;
                    organization_id: string;
                    postal_code: string;
                    proposed_at: string;
                    proposed_by: string;
                    review_reason: string | null;
                    reviewed_at: string | null;
                    reviewed_by: string | null;
                    site_id: string | null;
                    status: string;
                };
                ComputedFields: never;
                Insert: {
                    address: string;
                    city: string;
                    customer_id: string;
                    id?: string;
                    latitude?: number | null;
                    longitude?: number | null;
                    name: string;
                    organization_id: string;
                    postal_code?: string;
                    proposed_at?: string;
                    proposed_by: string;
                    review_reason?: string | null;
                    reviewed_at?: string | null;
                    reviewed_by?: string | null;
                    site_id?: string | null;
                    status?: string;
                };
                Update: {
                    address?: string;
                    city?: string;
                    customer_id?: string;
                    id?: string;
                    latitude?: number | null;
                    longitude?: number | null;
                    name?: string;
                    organization_id?: string;
                    postal_code?: string;
                    proposed_at?: string;
                    proposed_by?: string;
                    review_reason?: string | null;
                    reviewed_at?: string | null;
                    reviewed_by?: string | null;
                    site_id?: string | null;
                    status?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "commercial_site_proposals_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_site_proposals_organization_id_customer_id_site_fkey";
                        columns: [
                            "organization_id",
                            "customer_id",
                            "site_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customer_sites";
                        referencedColumns: [
                            "organization_id",
                            "customer_id",
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_site_proposals_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            commercial_visit_document_events: {
                Row: {
                    action: string;
                    actor_id: string;
                    created_at: string;
                    document_id: string;
                    document_type: string;
                    from_visit_id: string | null;
                    id: number;
                    organization_id: string;
                    to_visit_id: string;
                };
                ComputedFields: never;
                Insert: {
                    action: string;
                    actor_id: string;
                    created_at?: string;
                    document_id: string;
                    document_type: string;
                    from_visit_id?: string | null;
                    id?: never;
                    organization_id: string;
                    to_visit_id: string;
                };
                Update: {
                    action?: string;
                    actor_id?: string;
                    created_at?: string;
                    document_id?: string;
                    document_type?: string;
                    from_visit_id?: string | null;
                    id?: never;
                    organization_id?: string;
                    to_visit_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "commercial_visit_document_events_from_visit_id_fkey";
                        columns: [
                            "from_visit_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "commercial_visits";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_visit_document_events_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_visit_document_events_to_visit_id_fkey";
                        columns: [
                            "to_visit_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "commercial_visits";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            commercial_visit_documents: {
                Row: {
                    id: string;
                    linked_at: string;
                    linked_by: string;
                    organization_id: string;
                    origin: string;
                    quote_id: string | null;
                    sales_order_id: string | null;
                    visit_id: string;
                };
                ComputedFields: never;
                Insert: {
                    id?: string;
                    linked_at?: string;
                    linked_by: string;
                    organization_id: string;
                    origin: string;
                    quote_id?: string | null;
                    sales_order_id?: string | null;
                    visit_id: string;
                };
                Update: {
                    id?: string;
                    linked_at?: string;
                    linked_by?: string;
                    organization_id?: string;
                    origin?: string;
                    quote_id?: string | null;
                    sales_order_id?: string | null;
                    visit_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "commercial_visit_documents_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_visit_documents_quote_id_fkey";
                        columns: [
                            "quote_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "sales_quote_requests";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_visit_documents_sales_order_id_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_visit_documents_visit_id_fkey";
                        columns: [
                            "visit_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "commercial_visits";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            commercial_visit_monthly_metrics: {
                Row: {
                    confirmed: number;
                    manual: number;
                    month: string;
                    organization_id: string;
                    seller_id: string;
                    visits: number;
                };
                ComputedFields: never;
                Insert: {
                    confirmed?: number;
                    manual?: number;
                    month: string;
                    organization_id: string;
                    seller_id: string;
                    visits?: number;
                };
                Update: {
                    confirmed?: number;
                    manual?: number;
                    month?: string;
                    organization_id?: string;
                    seller_id?: string;
                    visits?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "commercial_visit_monthly_metrics_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            commercial_visits: {
                Row: {
                    accuracy_m: number | null;
                    checked_in_at: string | null;
                    checkin_method: string | null;
                    corrected_at: string | null;
                    corrected_by: string | null;
                    correction_reason: string | null;
                    created_at: string;
                    customer_id: string;
                    id: string;
                    latitude: number | null;
                    longitude: number | null;
                    no_documents_at_checkin: boolean | null;
                    organization_id: string;
                    planned_position: number;
                    review_status: string;
                    reviewed_at: string | null;
                    reviewed_by: string | null;
                    route_id: string;
                    seller_id: string;
                    site_address_snapshot: string | null;
                    site_id: string | null;
                    site_name_snapshot: string | null;
                    skip_reason: string | null;
                    visit_date: string;
                };
                ComputedFields: never;
                Insert: {
                    accuracy_m?: number | null;
                    checked_in_at?: string | null;
                    checkin_method?: string | null;
                    corrected_at?: string | null;
                    corrected_by?: string | null;
                    correction_reason?: string | null;
                    created_at?: string;
                    customer_id: string;
                    id?: string;
                    latitude?: number | null;
                    longitude?: number | null;
                    no_documents_at_checkin?: boolean | null;
                    organization_id: string;
                    planned_position: number;
                    review_status?: string;
                    reviewed_at?: string | null;
                    reviewed_by?: string | null;
                    route_id: string;
                    seller_id: string;
                    site_address_snapshot?: string | null;
                    site_id?: string | null;
                    site_name_snapshot?: string | null;
                    skip_reason?: string | null;
                    visit_date: string;
                };
                Update: {
                    accuracy_m?: number | null;
                    checked_in_at?: string | null;
                    checkin_method?: string | null;
                    corrected_at?: string | null;
                    corrected_by?: string | null;
                    correction_reason?: string | null;
                    created_at?: string;
                    customer_id?: string;
                    id?: string;
                    latitude?: number | null;
                    longitude?: number | null;
                    no_documents_at_checkin?: boolean | null;
                    organization_id?: string;
                    planned_position?: number;
                    review_status?: string;
                    reviewed_at?: string | null;
                    reviewed_by?: string | null;
                    route_id?: string;
                    seller_id?: string;
                    site_address_snapshot?: string | null;
                    site_id?: string | null;
                    site_name_snapshot?: string | null;
                    skip_reason?: string | null;
                    visit_date?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "commercial_visits_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_visits_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_visits_route_id_fkey";
                        columns: [
                            "route_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "commercial_routes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commercial_visits_site_customer_fkey";
                        columns: [
                            "organization_id",
                            "customer_id",
                            "site_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customer_sites";
                        referencedColumns: [
                            "organization_id",
                            "customer_id",
                            "id"
                        ];
                    }
                ];
            };
            commissions: {
                Row: {
                    base_commission_rate: number;
                    commission_amount: number;
                    created_at: string;
                    extra_commission_rate: number;
                    id: string;
                    notes: string | null;
                    organization_id: string;
                    paid_amount: number;
                    receivable_payment_id: string | null;
                    sales_order_id: string;
                    sales_price_list_id: string | null;
                    supplier_commission_rate: number;
                    user_id: string;
                };
                ComputedFields: never;
                Insert: {
                    base_commission_rate?: number;
                    commission_amount: number;
                    created_at?: string;
                    extra_commission_rate?: number;
                    id?: string;
                    notes?: string | null;
                    organization_id: string;
                    paid_amount: number;
                    receivable_payment_id?: string | null;
                    sales_order_id: string;
                    sales_price_list_id?: string | null;
                    supplier_commission_rate?: number;
                    user_id: string;
                };
                Update: {
                    base_commission_rate?: number;
                    commission_amount?: number;
                    created_at?: string;
                    extra_commission_rate?: number;
                    id?: string;
                    notes?: string | null;
                    organization_id?: string;
                    paid_amount?: number;
                    receivable_payment_id?: string | null;
                    sales_order_id?: string;
                    sales_price_list_id?: string | null;
                    supplier_commission_rate?: number;
                    user_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "commissions_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commissions_receivable_payment_id_fkey";
                        columns: [
                            "receivable_payment_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "receivable_payments";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commissions_sales_order_id_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "commissions_sales_price_list_id_fkey";
                        columns: [
                            "sales_price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_price_lists";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            credit_note_item_taxes: {
                Row: {
                    base_amount: number;
                    created_at: string;
                    credit_note_id: string;
                    credit_note_item_id: string;
                    id: string;
                    name: string;
                    organization_id: string;
                    product_id: string | null;
                    rate: number;
                    sales_order_item_id: string | null;
                    source: string;
                    tax_amount: number;
                    tax_code_snapshot: string | null;
                    tax_id: string | null;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    base_amount?: number;
                    created_at?: string;
                    credit_note_id: string;
                    credit_note_item_id: string;
                    id?: string;
                    name: string;
                    organization_id: string;
                    product_id?: string | null;
                    rate?: number;
                    sales_order_item_id?: string | null;
                    source?: string;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                    updated_at?: string;
                };
                Update: {
                    base_amount?: number;
                    created_at?: string;
                    credit_note_id?: string;
                    credit_note_item_id?: string;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                    product_id?: string | null;
                    rate?: number;
                    sales_order_item_id?: string | null;
                    source?: string;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "credit_note_item_taxes_credit_note_id_fkey";
                        columns: [
                            "credit_note_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "credit_notes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_item_taxes_credit_note_item_id_fkey";
                        columns: [
                            "credit_note_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "credit_note_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_item_taxes_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_item_taxes_sales_order_item_id_fkey";
                        columns: [
                            "sales_order_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_order_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_item_taxes_tax_id_fkey";
                        columns: [
                            "tax_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "taxes";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            credit_note_items: {
                Row: {
                    accounting_account_code_snapshot: string | null;
                    accounting_concept_code: string | null;
                    created_at: string;
                    credit_note_id: string;
                    description: string;
                    discount_amount: number;
                    id: string;
                    net_amount: number;
                    organization_id: string;
                    product_id: string | null;
                    quantity: number;
                    sales_order_id: string | null;
                    sales_order_item_id: string | null;
                    sales_return_item_id: string | null;
                    tax_amount: number;
                    total_amount: number;
                    unit_price: number;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    accounting_account_code_snapshot?: string | null;
                    accounting_concept_code?: string | null;
                    created_at?: string;
                    credit_note_id: string;
                    description: string;
                    discount_amount?: number;
                    id?: string;
                    net_amount?: number;
                    organization_id: string;
                    product_id?: string | null;
                    quantity?: number;
                    sales_order_id?: string | null;
                    sales_order_item_id?: string | null;
                    sales_return_item_id?: string | null;
                    tax_amount?: number;
                    total_amount?: number;
                    unit_price?: number;
                    updated_at?: string;
                };
                Update: {
                    accounting_account_code_snapshot?: string | null;
                    accounting_concept_code?: string | null;
                    created_at?: string;
                    credit_note_id?: string;
                    description?: string;
                    discount_amount?: number;
                    id?: string;
                    net_amount?: number;
                    organization_id?: string;
                    product_id?: string | null;
                    quantity?: number;
                    sales_order_id?: string | null;
                    sales_order_item_id?: string | null;
                    sales_return_item_id?: string | null;
                    tax_amount?: number;
                    total_amount?: number;
                    unit_price?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "credit_note_items_credit_note_id_fkey";
                        columns: [
                            "credit_note_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "credit_notes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_items_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_items_sales_order_id_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_items_sales_order_item_id_fkey";
                        columns: [
                            "sales_order_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_order_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_items_sales_return_item_id_fkey";
                        columns: [
                            "sales_return_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_return_items";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            credit_note_source_documents: {
                Row: {
                    applied_amount: number;
                    arca_point_of_sale: number | null;
                    arca_status: string | null;
                    arca_voucher_date: string | null;
                    arca_voucher_number: number | null;
                    arca_voucher_type_code: number | null;
                    created_at: string;
                    credit_note_id: string;
                    id: string;
                    invoice_number: string | null;
                    invoice_type: Database["public"]["Enums"]["invoice_type"] | null;
                    organization_id: string;
                    sales_order_id: string | null;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    applied_amount?: number;
                    arca_point_of_sale?: number | null;
                    arca_status?: string | null;
                    arca_voucher_date?: string | null;
                    arca_voucher_number?: number | null;
                    arca_voucher_type_code?: number | null;
                    created_at?: string;
                    credit_note_id: string;
                    id?: string;
                    invoice_number?: string | null;
                    invoice_type?: Database["public"]["Enums"]["invoice_type"] | null;
                    organization_id: string;
                    sales_order_id?: string | null;
                    updated_at?: string;
                };
                Update: {
                    applied_amount?: number;
                    arca_point_of_sale?: number | null;
                    arca_status?: string | null;
                    arca_voucher_date?: string | null;
                    arca_voucher_number?: number | null;
                    arca_voucher_type_code?: number | null;
                    created_at?: string;
                    credit_note_id?: string;
                    id?: string;
                    invoice_number?: string | null;
                    invoice_type?: Database["public"]["Enums"]["invoice_type"] | null;
                    organization_id?: string;
                    sales_order_id?: string | null;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "credit_note_source_documents_credit_note_id_fkey";
                        columns: [
                            "credit_note_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "credit_notes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_source_documents_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_source_documents_sales_order_id_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            credit_note_taxes: {
                Row: {
                    base_amount: number;
                    created_at: string;
                    credit_note_id: string;
                    id: string;
                    name: string;
                    organization_id: string;
                    rate: number;
                    tax_amount: number;
                    tax_code_snapshot: string | null;
                    tax_id: string | null;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    base_amount?: number;
                    created_at?: string;
                    credit_note_id: string;
                    id?: string;
                    name: string;
                    organization_id: string;
                    rate?: number;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                    updated_at?: string;
                };
                Update: {
                    base_amount?: number;
                    created_at?: string;
                    credit_note_id?: string;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                    rate?: number;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "credit_note_taxes_credit_note_id_fkey";
                        columns: [
                            "credit_note_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "credit_notes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_taxes_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_note_taxes_tax_id_fkey";
                        columns: [
                            "tax_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "taxes";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            credit_notes: {
                Row: {
                    accounting_informal_entry_id: string | null;
                    accounting_journal_entry_id: string | null;
                    amount: number;
                    applied_to_receivable_amount: number;
                    apply_to_receivable: boolean;
                    arca_associated_point_of_sale: number | null;
                    arca_associated_voucher_date: string | null;
                    arca_associated_voucher_number: number | null;
                    arca_associated_voucher_type_code: number | null;
                    arca_authorized_at: string | null;
                    arca_cae: string | null;
                    arca_cae_expires_at: string | null;
                    arca_last_error: string | null;
                    arca_point_of_sale: number | null;
                    arca_request_json: Json | null;
                    arca_response_json: Json | null;
                    arca_status: string;
                    arca_voucher_number: number | null;
                    arca_voucher_type_code: number | null;
                    assoc_invoice_number: number | null;
                    assoc_invoice_point_of_sale: number | null;
                    assoc_invoice_type_code: number | null;
                    commercial_snapshot: Json | null;
                    created_at: string;
                    created_by: string | null;
                    credit_note_number: string | null;
                    currency: string;
                    customer_id: string | null;
                    fiscal_receiver_snapshot: Json | null;
                    id: string;
                    invoice_email_delivered_at: string | null;
                    invoice_email_last_attempt_at: string | null;
                    invoice_email_last_error: string | null;
                    invoice_email_last_event: string | null;
                    invoice_email_last_event_at: string | null;
                    invoice_email_recipient: string | null;
                    invoice_email_resend_id: string | null;
                    invoice_email_sent_at: string | null;
                    invoice_email_status: string;
                    invoice_type: Database["public"]["Enums"]["invoice_type"];
                    is_historical: boolean;
                    issue_date: string;
                    marketplace_idempotency_key: string | null;
                    observations: string | null;
                    organization_id: string;
                    origin_type: string;
                    purchase_target_credit_id: string | null;
                    reason: string | null;
                    sales_channel: string;
                    sales_order_id: string | null;
                    sales_return_id: string | null;
                    status: string;
                    supplier_id: string | null;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    accounting_informal_entry_id?: string | null;
                    accounting_journal_entry_id?: string | null;
                    amount: number;
                    applied_to_receivable_amount?: number;
                    apply_to_receivable?: boolean;
                    arca_associated_point_of_sale?: number | null;
                    arca_associated_voucher_date?: string | null;
                    arca_associated_voucher_number?: number | null;
                    arca_associated_voucher_type_code?: number | null;
                    arca_authorized_at?: string | null;
                    arca_cae?: string | null;
                    arca_cae_expires_at?: string | null;
                    arca_last_error?: string | null;
                    arca_point_of_sale?: number | null;
                    arca_request_json?: Json | null;
                    arca_response_json?: Json | null;
                    arca_status?: string;
                    arca_voucher_number?: number | null;
                    arca_voucher_type_code?: number | null;
                    assoc_invoice_number?: number | null;
                    assoc_invoice_point_of_sale?: number | null;
                    assoc_invoice_type_code?: number | null;
                    commercial_snapshot?: Json | null;
                    created_at?: string;
                    created_by?: string | null;
                    credit_note_number?: string | null;
                    currency?: string;
                    customer_id?: string | null;
                    fiscal_receiver_snapshot?: Json | null;
                    id?: string;
                    invoice_email_delivered_at?: string | null;
                    invoice_email_last_attempt_at?: string | null;
                    invoice_email_last_error?: string | null;
                    invoice_email_last_event?: string | null;
                    invoice_email_last_event_at?: string | null;
                    invoice_email_recipient?: string | null;
                    invoice_email_resend_id?: string | null;
                    invoice_email_sent_at?: string | null;
                    invoice_email_status?: string;
                    invoice_type: Database["public"]["Enums"]["invoice_type"];
                    is_historical?: boolean;
                    issue_date?: string;
                    marketplace_idempotency_key?: string | null;
                    observations?: string | null;
                    organization_id: string;
                    origin_type?: string;
                    purchase_target_credit_id?: string | null;
                    reason?: string | null;
                    sales_channel?: string;
                    sales_order_id?: string | null;
                    sales_return_id?: string | null;
                    status?: string;
                    supplier_id?: string | null;
                    updated_at?: string;
                };
                Update: {
                    accounting_informal_entry_id?: string | null;
                    accounting_journal_entry_id?: string | null;
                    amount?: number;
                    applied_to_receivable_amount?: number;
                    apply_to_receivable?: boolean;
                    arca_associated_point_of_sale?: number | null;
                    arca_associated_voucher_date?: string | null;
                    arca_associated_voucher_number?: number | null;
                    arca_associated_voucher_type_code?: number | null;
                    arca_authorized_at?: string | null;
                    arca_cae?: string | null;
                    arca_cae_expires_at?: string | null;
                    arca_last_error?: string | null;
                    arca_point_of_sale?: number | null;
                    arca_request_json?: Json | null;
                    arca_response_json?: Json | null;
                    arca_status?: string;
                    arca_voucher_number?: number | null;
                    arca_voucher_type_code?: number | null;
                    assoc_invoice_number?: number | null;
                    assoc_invoice_point_of_sale?: number | null;
                    assoc_invoice_type_code?: number | null;
                    commercial_snapshot?: Json | null;
                    created_at?: string;
                    created_by?: string | null;
                    credit_note_number?: string | null;
                    currency?: string;
                    customer_id?: string | null;
                    fiscal_receiver_snapshot?: Json | null;
                    id?: string;
                    invoice_email_delivered_at?: string | null;
                    invoice_email_last_attempt_at?: string | null;
                    invoice_email_last_error?: string | null;
                    invoice_email_last_event?: string | null;
                    invoice_email_last_event_at?: string | null;
                    invoice_email_recipient?: string | null;
                    invoice_email_resend_id?: string | null;
                    invoice_email_sent_at?: string | null;
                    invoice_email_status?: string;
                    invoice_type?: Database["public"]["Enums"]["invoice_type"];
                    is_historical?: boolean;
                    issue_date?: string;
                    marketplace_idempotency_key?: string | null;
                    observations?: string | null;
                    organization_id?: string;
                    origin_type?: string;
                    purchase_target_credit_id?: string | null;
                    reason?: string | null;
                    sales_channel?: string;
                    sales_order_id?: string | null;
                    sales_return_id?: string | null;
                    status?: string;
                    supplier_id?: string | null;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "credit_notes_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_notes_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_notes_purchase_target_credit_id_fkey";
                        columns: [
                            "purchase_target_credit_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "purchase_target_credits";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_notes_sales_order_id_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_notes_sales_return_id_fkey";
                        columns: [
                            "sales_return_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_returns";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "credit_notes_supplier_id_fkey";
                        columns: [
                            "supplier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "suppliers";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            customer_credit_applications: {
                Row: {
                    account_receivable_id: string | null;
                    amount: number;
                    created_at: string;
                    customer_credit_id: string | null;
                    customer_id: string;
                    id: string;
                    notes: string | null;
                    organization_id: string;
                    payment_date: string;
                    receivable_payment_id: string | null;
                    reference_number: string | null;
                };
                ComputedFields: never;
                Insert: {
                    account_receivable_id?: string | null;
                    amount: number;
                    created_at?: string;
                    customer_credit_id?: string | null;
                    customer_id: string;
                    id?: string;
                    notes?: string | null;
                    organization_id: string;
                    payment_date: string;
                    receivable_payment_id?: string | null;
                    reference_number?: string | null;
                };
                Update: {
                    account_receivable_id?: string | null;
                    amount?: number;
                    created_at?: string;
                    customer_credit_id?: string | null;
                    customer_id?: string;
                    id?: string;
                    notes?: string | null;
                    organization_id?: string;
                    payment_date?: string;
                    receivable_payment_id?: string | null;
                    reference_number?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "customer_credit_applications_account_receivable_id_fkey";
                        columns: [
                            "account_receivable_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "accounts_receivable";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "customer_credit_applications_customer_credit_id_fkey";
                        columns: [
                            "customer_credit_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customer_credits";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "customer_credit_applications_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "customer_credit_applications_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "customer_credit_applications_receivable_payment_id_fkey";
                        columns: [
                            "receivable_payment_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "receivable_payments";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            customer_credits: {
                Row: {
                    amount: number;
                    created_at: string | null;
                    credit_note_id: string | null;
                    currency: string;
                    customer_id: string;
                    id: string;
                    notes: string | null;
                    organization_id: string;
                    remaining_amount: number;
                    sales_return_id: string | null;
                    source_payment_id: string | null;
                    supplier_id: string | null;
                };
                ComputedFields: never;
                Insert: {
                    amount: number;
                    created_at?: string | null;
                    credit_note_id?: string | null;
                    currency?: string;
                    customer_id: string;
                    id?: string;
                    notes?: string | null;
                    organization_id: string;
                    remaining_amount: number;
                    sales_return_id?: string | null;
                    source_payment_id?: string | null;
                    supplier_id?: string | null;
                };
                Update: {
                    amount?: number;
                    created_at?: string | null;
                    credit_note_id?: string | null;
                    currency?: string;
                    customer_id?: string;
                    id?: string;
                    notes?: string | null;
                    organization_id?: string;
                    remaining_amount?: number;
                    sales_return_id?: string | null;
                    source_payment_id?: string | null;
                    supplier_id?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "customer_credits_credit_note_id_fkey";
                        columns: [
                            "credit_note_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "credit_notes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "customer_credits_sales_return_id_fkey";
                        columns: [
                            "sales_return_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_returns";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "customer_credits_supplier_id_fkey";
                        columns: [
                            "supplier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "suppliers";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            customer_group_members: {
                Row: {
                    customer_id: string;
                    group_id: string;
                    organization_id: string;
                };
                ComputedFields: never;
                Insert: {
                    customer_id: string;
                    group_id: string;
                    organization_id: string;
                };
                Update: {
                    customer_id?: string;
                    group_id?: string;
                    organization_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "customer_group_members_customer_id_organization_id_fkey";
                        columns: [
                            "customer_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        foreignKeyName: "customer_group_members_group_id_organization_id_fkey";
                        columns: [
                            "group_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customer_groups";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            customer_groups: {
                Row: {
                    created_at: string;
                    id: string;
                    name: string;
                    organization_id: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    id?: string;
                    name: string;
                    organization_id: string;
                };
                Update: {
                    created_at?: string;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "customer_groups_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            customer_sites: {
                Row: {
                    active: boolean;
                    address: string;
                    city: string;
                    cot_locality: string | null;
                    cot_province_code: string | null;
                    cot_street: string | null;
                    cot_street_complement: string | null;
                    cot_street_number: string | null;
                    created_at: string;
                    customer_id: string;
                    id: string;
                    latitude: number | null;
                    longitude: number | null;
                    name: string;
                    notes: string | null;
                    organization_id: string;
                    postal_code: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    active?: boolean;
                    address?: string;
                    city?: string;
                    cot_locality?: string | null;
                    cot_province_code?: string | null;
                    cot_street?: string | null;
                    cot_street_complement?: string | null;
                    cot_street_number?: string | null;
                    created_at?: string;
                    customer_id: string;
                    id?: string;
                    latitude?: number | null;
                    longitude?: number | null;
                    name: string;
                    notes?: string | null;
                    organization_id: string;
                    postal_code?: string;
                    updated_at?: string;
                };
                Update: {
                    active?: boolean;
                    address?: string;
                    city?: string;
                    cot_locality?: string | null;
                    cot_province_code?: string | null;
                    cot_street?: string | null;
                    cot_street_complement?: string | null;
                    cot_street_number?: string | null;
                    created_at?: string;
                    customer_id?: string;
                    id?: string;
                    latitude?: number | null;
                    longitude?: number | null;
                    name?: string;
                    notes?: string | null;
                    organization_id?: string;
                    postal_code?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "customer_sites_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "customer_sites_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            customer_supplier_assignments: {
                Row: {
                    created_at: string | null;
                    customer_id: string;
                    id: string;
                    organization_id: string;
                    price_level_id: string | null;
                    price_list_id: string | null;
                    sales_price_list_id: string | null;
                    supplier_id: string;
                    updated_at: string | null;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string | null;
                    customer_id: string;
                    id?: string;
                    organization_id: string;
                    price_level_id?: string | null;
                    price_list_id?: string | null;
                    sales_price_list_id?: string | null;
                    supplier_id: string;
                    updated_at?: string | null;
                };
                Update: {
                    created_at?: string | null;
                    customer_id?: string;
                    id?: string;
                    organization_id?: string;
                    price_level_id?: string | null;
                    price_list_id?: string | null;
                    sales_price_list_id?: string | null;
                    supplier_id?: string;
                    updated_at?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "customer_supplier_assignments_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "customer_supplier_assignments_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "customer_supplier_assignments_price_level_id_fkey";
                        columns: [
                            "price_level_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "price_levels";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "customer_supplier_assignments_price_list_id_fkey";
                        columns: [
                            "price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "price_lists";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "customer_supplier_assignments_price_list_id_fkey";
                        columns: [
                            "price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "price_lists_with_status";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "customer_supplier_assignments_price_list_id_fkey";
                        columns: [
                            "price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "active_price_list_id"
                        ];
                    },
                    {
                        foreignKeyName: "customer_supplier_assignments_price_list_id_fkey";
                        columns: [
                            "price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "active_price_list_id"
                        ];
                    },
                    {
                        foreignKeyName: "customer_supplier_assignments_sales_price_list_id_fkey";
                        columns: [
                            "sales_price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_price_lists";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "customer_supplier_assignments_supplier_id_fkey";
                        columns: [
                            "supplier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "suppliers";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            customers: {
                Row: {
                    address: string | null;
                    assigned_seller_id: string | null;
                    business_name: string;
                    city: string | null;
                    client_number: string | null;
                    cot_delivery_postal_code: string | null;
                    cot_delivery_street: string | null;
                    cot_delivery_street_complement: string | null;
                    cot_delivery_street_number: string | null;
                    cot_province_code: string | null;
                    created_at: string | null;
                    credit_limit: number | null;
                    cuit: string | null;
                    customer_channel: string;
                    delivery_address: string | null;
                    delivery_city: string | null;
                    due_days: number | null;
                    email: string | null;
                    fantasy_name: string | null;
                    id: string;
                    is_active: boolean | null;
                    organization_id: string;
                    phone: string | null;
                    preferred_carrier_id: string | null;
                    price_level_id: string | null;
                    province: string | null;
                    sales_price_list_id: string | null;
                    tax_condition: string | null;
                    updated_at: string | null;
                };
                ComputedFields: never;
                Insert: {
                    address?: string | null;
                    assigned_seller_id?: string | null;
                    business_name: string;
                    city?: string | null;
                    client_number?: string | null;
                    cot_delivery_postal_code?: string | null;
                    cot_delivery_street?: string | null;
                    cot_delivery_street_complement?: string | null;
                    cot_delivery_street_number?: string | null;
                    cot_province_code?: string | null;
                    created_at?: string | null;
                    credit_limit?: number | null;
                    cuit?: string | null;
                    customer_channel?: string;
                    delivery_address?: string | null;
                    delivery_city?: string | null;
                    due_days?: number | null;
                    email?: string | null;
                    fantasy_name?: string | null;
                    id?: string;
                    is_active?: boolean | null;
                    organization_id: string;
                    phone?: string | null;
                    preferred_carrier_id?: string | null;
                    price_level_id?: string | null;
                    province?: string | null;
                    sales_price_list_id?: string | null;
                    tax_condition?: string | null;
                    updated_at?: string | null;
                };
                Update: {
                    address?: string | null;
                    assigned_seller_id?: string | null;
                    business_name?: string;
                    city?: string | null;
                    client_number?: string | null;
                    cot_delivery_postal_code?: string | null;
                    cot_delivery_street?: string | null;
                    cot_delivery_street_complement?: string | null;
                    cot_delivery_street_number?: string | null;
                    cot_province_code?: string | null;
                    created_at?: string | null;
                    credit_limit?: number | null;
                    cuit?: string | null;
                    customer_channel?: string;
                    delivery_address?: string | null;
                    delivery_city?: string | null;
                    due_days?: number | null;
                    email?: string | null;
                    fantasy_name?: string | null;
                    id?: string;
                    is_active?: boolean | null;
                    organization_id?: string;
                    phone?: string | null;
                    preferred_carrier_id?: string | null;
                    price_level_id?: string | null;
                    province?: string | null;
                    sales_price_list_id?: string | null;
                    tax_condition?: string | null;
                    updated_at?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "customers_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "customers_preferred_carrier_id_fkey";
                        columns: [
                            "preferred_carrier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "carriers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "customers_price_level_id_fkey";
                        columns: [
                            "price_level_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "price_levels";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "customers_sales_price_list_id_fkey";
                        columns: [
                            "sales_price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_price_lists";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            debit_note_events: {
                Row: {
                    actor_id: string | null;
                    created_at: string;
                    debit_note_id: string;
                    event_type: string;
                    from_status: string | null;
                    id: string;
                    metadata: NonNullable<Json>;
                    organization_id: string;
                    to_status: string | null;
                };
                ComputedFields: never;
                Insert: {
                    actor_id?: string | null;
                    created_at?: string;
                    debit_note_id: string;
                    event_type: string;
                    from_status?: string | null;
                    id?: string;
                    metadata?: NonNullable<Json>;
                    organization_id: string;
                    to_status?: string | null;
                };
                Update: {
                    actor_id?: string | null;
                    created_at?: string;
                    debit_note_id?: string;
                    event_type?: string;
                    from_status?: string | null;
                    id?: string;
                    metadata?: NonNullable<Json>;
                    organization_id?: string;
                    to_status?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "debit_note_events_debit_note_id_fkey";
                        columns: [
                            "debit_note_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "debit_notes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "debit_note_events_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            debit_note_item_taxes: {
                Row: {
                    base_amount: number;
                    created_at: string;
                    debit_note_id: string;
                    debit_note_item_id: string;
                    id: string;
                    name: string;
                    organization_id: string;
                    rate: number;
                    tax_amount: number;
                    tax_code_snapshot: string | null;
                    tax_id: string | null;
                };
                ComputedFields: never;
                Insert: {
                    base_amount?: number;
                    created_at?: string;
                    debit_note_id: string;
                    debit_note_item_id: string;
                    id?: string;
                    name: string;
                    organization_id: string;
                    rate?: number;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                };
                Update: {
                    base_amount?: number;
                    created_at?: string;
                    debit_note_id?: string;
                    debit_note_item_id?: string;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                    rate?: number;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "debit_note_item_taxes_debit_note_id_fkey";
                        columns: [
                            "debit_note_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "debit_notes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "debit_note_item_taxes_debit_note_item_id_fkey";
                        columns: [
                            "debit_note_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "debit_note_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "debit_note_item_taxes_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "debit_note_item_taxes_tax_id_fkey";
                        columns: [
                            "tax_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "taxes";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            debit_note_items: {
                Row: {
                    created_at: string;
                    debit_note_id: string;
                    description: string;
                    id: string;
                    net_amount: number;
                    organization_id: string;
                    quantity: number;
                    tax_amount: number;
                    total_amount: number;
                    unit_price: number;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    debit_note_id: string;
                    description: string;
                    id?: string;
                    net_amount: number;
                    organization_id: string;
                    quantity: number;
                    tax_amount?: number;
                    total_amount: number;
                    unit_price: number;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    debit_note_id?: string;
                    description?: string;
                    id?: string;
                    net_amount?: number;
                    organization_id?: string;
                    quantity?: number;
                    tax_amount?: number;
                    total_amount?: number;
                    unit_price?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "debit_note_items_debit_note_id_fkey";
                        columns: [
                            "debit_note_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "debit_notes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "debit_note_items_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            debit_note_taxes: {
                Row: {
                    base_amount: number;
                    created_at: string;
                    debit_note_id: string;
                    id: string;
                    name: string;
                    organization_id: string;
                    rate: number;
                    tax_amount: number;
                    tax_code_snapshot: string | null;
                    tax_id: string | null;
                };
                ComputedFields: never;
                Insert: {
                    base_amount?: number;
                    created_at?: string;
                    debit_note_id: string;
                    id?: string;
                    name: string;
                    organization_id: string;
                    rate?: number;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                };
                Update: {
                    base_amount?: number;
                    created_at?: string;
                    debit_note_id?: string;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                    rate?: number;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "debit_note_taxes_debit_note_id_fkey";
                        columns: [
                            "debit_note_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "debit_notes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "debit_note_taxes_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "debit_note_taxes_tax_id_fkey";
                        columns: [
                            "tax_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "taxes";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            debit_notes: {
                Row: {
                    account_receivable_id: string | null;
                    amount: number;
                    arca_associated_point_of_sale: number | null;
                    arca_associated_voucher_date: string | null;
                    arca_associated_voucher_number: number | null;
                    arca_associated_voucher_type_code: number | null;
                    arca_authorized_at: string | null;
                    arca_cae: string | null;
                    arca_cae_expires_at: string | null;
                    arca_last_error: string | null;
                    arca_point_of_sale: number | null;
                    arca_request_json: Json | null;
                    arca_reserved_voucher_number: number | null;
                    arca_response_json: Json | null;
                    arca_voucher_number: number | null;
                    arca_voucher_type_code: number | null;
                    concept: string | null;
                    created_at: string;
                    created_by: string | null;
                    currency: string;
                    customer_id: string;
                    debit_note_number: string;
                    due_date: string | null;
                    emission_idempotency_key: string;
                    external_reference: string | null;
                    financial_applied_at: string | null;
                    id: string;
                    invoice_email_last_error: string | null;
                    invoice_email_recipient: string | null;
                    invoice_email_sent_at: string | null;
                    invoice_email_status: string;
                    invoice_type: Database["public"]["Enums"]["invoice_type"];
                    issue_date: string;
                    observations: string | null;
                    organization_id: string;
                    payment_condition: string | null;
                    reason: string;
                    reason_detail: string | null;
                    sales_order_id: string;
                    status: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    account_receivable_id?: string | null;
                    amount: number;
                    arca_associated_point_of_sale?: number | null;
                    arca_associated_voucher_date?: string | null;
                    arca_associated_voucher_number?: number | null;
                    arca_associated_voucher_type_code?: number | null;
                    arca_authorized_at?: string | null;
                    arca_cae?: string | null;
                    arca_cae_expires_at?: string | null;
                    arca_last_error?: string | null;
                    arca_point_of_sale?: number | null;
                    arca_request_json?: Json | null;
                    arca_reserved_voucher_number?: number | null;
                    arca_response_json?: Json | null;
                    arca_voucher_number?: number | null;
                    arca_voucher_type_code?: number | null;
                    concept?: string | null;
                    created_at?: string;
                    created_by?: string | null;
                    currency?: string;
                    customer_id: string;
                    debit_note_number: string;
                    due_date?: string | null;
                    emission_idempotency_key?: string;
                    external_reference?: string | null;
                    financial_applied_at?: string | null;
                    id?: string;
                    invoice_email_last_error?: string | null;
                    invoice_email_recipient?: string | null;
                    invoice_email_sent_at?: string | null;
                    invoice_email_status?: string;
                    invoice_type: Database["public"]["Enums"]["invoice_type"];
                    issue_date?: string;
                    observations?: string | null;
                    organization_id: string;
                    payment_condition?: string | null;
                    reason: string;
                    reason_detail?: string | null;
                    sales_order_id: string;
                    status?: string;
                    updated_at?: string;
                };
                Update: {
                    account_receivable_id?: string | null;
                    amount?: number;
                    arca_associated_point_of_sale?: number | null;
                    arca_associated_voucher_date?: string | null;
                    arca_associated_voucher_number?: number | null;
                    arca_associated_voucher_type_code?: number | null;
                    arca_authorized_at?: string | null;
                    arca_cae?: string | null;
                    arca_cae_expires_at?: string | null;
                    arca_last_error?: string | null;
                    arca_point_of_sale?: number | null;
                    arca_request_json?: Json | null;
                    arca_reserved_voucher_number?: number | null;
                    arca_response_json?: Json | null;
                    arca_voucher_number?: number | null;
                    arca_voucher_type_code?: number | null;
                    concept?: string | null;
                    created_at?: string;
                    created_by?: string | null;
                    currency?: string;
                    customer_id?: string;
                    debit_note_number?: string;
                    due_date?: string | null;
                    emission_idempotency_key?: string;
                    external_reference?: string | null;
                    financial_applied_at?: string | null;
                    id?: string;
                    invoice_email_last_error?: string | null;
                    invoice_email_recipient?: string | null;
                    invoice_email_sent_at?: string | null;
                    invoice_email_status?: string;
                    invoice_type?: Database["public"]["Enums"]["invoice_type"];
                    issue_date?: string;
                    observations?: string | null;
                    organization_id?: string;
                    payment_condition?: string | null;
                    reason?: string;
                    reason_detail?: string | null;
                    sales_order_id?: string;
                    status?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "debit_notes_account_receivable_id_fkey";
                        columns: [
                            "account_receivable_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "accounts_receivable";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "debit_notes_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "debit_notes_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "debit_notes_sales_order_id_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            direct_sale_prices: {
                Row: {
                    id: string;
                    organization_id: string;
                    price: number;
                    product_id: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    id?: string;
                    organization_id: string;
                    price: number;
                    product_id: string;
                    updated_at?: string;
                };
                Update: {
                    id?: string;
                    organization_id?: string;
                    price?: number;
                    product_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "direct_sale_prices_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "direct_sale_prices_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "direct_sale_prices_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "direct_sale_prices_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "direct_sale_prices_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    }
                ];
            };
            expense_categories: {
                Row: {
                    color: string;
                    created_at: string;
                    id: string;
                    is_fixed: boolean;
                    name: string;
                    organization_id: string;
                };
                ComputedFields: never;
                Insert: {
                    color?: string;
                    created_at?: string;
                    id: string;
                    is_fixed?: boolean;
                    name: string;
                    organization_id: string;
                };
                Update: {
                    color?: string;
                    created_at?: string;
                    id?: string;
                    is_fixed?: boolean;
                    name?: string;
                    organization_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "expense_categories_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            historical_purchase_document_items: {
                Row: {
                    base_unit_quantity: number | null;
                    boxes: number;
                    category: string;
                    concept: string;
                    cost_center: string;
                    description: string;
                    discount_percentage: number;
                    expense: string;
                    historical_document_id: string;
                    id: string;
                    net_amount: number;
                    organization_id: string;
                    product_chess_code: string | null;
                    product_id: string | null;
                    raw_data: NonNullable<Json>;
                    row_kind: string;
                    source_row: number;
                    subtotal: number;
                    unit_price: number;
                    units: number;
                    units_per_box: number | null;
                    vat_amount: number;
                    vat_rate: number;
                };
                ComputedFields: never;
                Insert: {
                    base_unit_quantity?: number | null;
                    boxes: number;
                    category: string;
                    concept: string;
                    cost_center: string;
                    description: string;
                    discount_percentage: number;
                    expense: string;
                    historical_document_id: string;
                    id: string;
                    net_amount: number;
                    organization_id: string;
                    product_chess_code?: string | null;
                    product_id?: string | null;
                    raw_data: NonNullable<Json>;
                    row_kind: string;
                    source_row: number;
                    subtotal: number;
                    unit_price: number;
                    units: number;
                    units_per_box?: number | null;
                    vat_amount: number;
                    vat_rate: number;
                };
                Update: {
                    base_unit_quantity?: number | null;
                    boxes?: number;
                    category?: string;
                    concept?: string;
                    cost_center?: string;
                    description?: string;
                    discount_percentage?: number;
                    expense?: string;
                    historical_document_id?: string;
                    id?: string;
                    net_amount?: number;
                    organization_id?: string;
                    product_chess_code?: string | null;
                    product_id?: string | null;
                    raw_data?: NonNullable<Json>;
                    row_kind?: string;
                    source_row?: number;
                    subtotal?: number;
                    unit_price?: number;
                    units?: number;
                    units_per_box?: number | null;
                    vat_amount?: number;
                    vat_rate?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "historical_purchase_document__historical_document_id_organ_fkey";
                        columns: [
                            "historical_document_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "historical_purchase_documents";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        foreignKeyName: "historical_purchase_document_items_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "historical_purchase_document_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "historical_purchase_document_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "historical_purchase_document_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "historical_purchase_document_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    }
                ];
            };
            historical_purchase_documents: {
                Row: {
                    branch_code: string;
                    company_code: string;
                    currency: string;
                    debt_sign: number;
                    discount_amount: number;
                    document_code: string;
                    document_date: string;
                    document_letter: string;
                    document_number: number;
                    document_series: number;
                    exchange_rate: number;
                    gross_amount: number;
                    id: string;
                    internal_tax_amount: number;
                    is_fiscal: boolean;
                    is_mipyme: boolean;
                    municipal_tax_amount: number;
                    net_taxable_amount: number;
                    non_taxable_amount: number;
                    organization_id: string;
                    payment_methods: string[];
                    payment_order_references: string[];
                    perception_3337_amount: number;
                    perception_5329_amount: number;
                    perception_iibb_amount: number;
                    printed_number: string;
                    purchase_sign: number;
                    source_file_sha256: string;
                    source_key: string;
                    source_sheet: string;
                    supplier_chess_code: string;
                    supplier_id: string | null;
                    supplier_name: string;
                    tax_date: string | null;
                    total_amount: number;
                    vat_amount: number;
                };
                ComputedFields: never;
                Insert: {
                    branch_code: string;
                    company_code: string;
                    currency: string;
                    debt_sign: number;
                    discount_amount: number;
                    document_code: string;
                    document_date: string;
                    document_letter: string;
                    document_number: number;
                    document_series: number;
                    exchange_rate: number;
                    gross_amount: number;
                    id: string;
                    internal_tax_amount: number;
                    is_fiscal: boolean;
                    is_mipyme: boolean;
                    municipal_tax_amount: number;
                    net_taxable_amount: number;
                    non_taxable_amount: number;
                    organization_id: string;
                    payment_methods?: string[];
                    payment_order_references?: string[];
                    perception_3337_amount: number;
                    perception_5329_amount: number;
                    perception_iibb_amount: number;
                    printed_number: string;
                    purchase_sign: number;
                    source_file_sha256: string;
                    source_key: string;
                    source_sheet: string;
                    supplier_chess_code: string;
                    supplier_id?: string | null;
                    supplier_name: string;
                    tax_date?: string | null;
                    total_amount: number;
                    vat_amount: number;
                };
                Update: {
                    branch_code?: string;
                    company_code?: string;
                    currency?: string;
                    debt_sign?: number;
                    discount_amount?: number;
                    document_code?: string;
                    document_date?: string;
                    document_letter?: string;
                    document_number?: number;
                    document_series?: number;
                    exchange_rate?: number;
                    gross_amount?: number;
                    id?: string;
                    internal_tax_amount?: number;
                    is_fiscal?: boolean;
                    is_mipyme?: boolean;
                    municipal_tax_amount?: number;
                    net_taxable_amount?: number;
                    non_taxable_amount?: number;
                    organization_id?: string;
                    payment_methods?: string[];
                    payment_order_references?: string[];
                    perception_3337_amount?: number;
                    perception_5329_amount?: number;
                    perception_iibb_amount?: number;
                    printed_number?: string;
                    purchase_sign?: number;
                    source_file_sha256?: string;
                    source_key?: string;
                    source_sheet?: string;
                    supplier_chess_code?: string;
                    supplier_id?: string | null;
                    supplier_name?: string;
                    tax_date?: string | null;
                    total_amount?: number;
                    vat_amount?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "historical_purchase_documents_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "historical_purchase_documents_supplier_id_fkey";
                        columns: [
                            "supplier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "suppliers";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            historical_purchase_metrics: {
                Row: {
                    created_at: string;
                    created_by: string | null;
                    id: string;
                    notes: string | null;
                    organization_id: string;
                    period: string;
                    total_amount: number;
                    total_orders: number;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    created_by?: string | null;
                    id?: string;
                    notes?: string | null;
                    organization_id: string;
                    period: string;
                    total_amount?: number;
                    total_orders?: number;
                };
                Update: {
                    created_at?: string;
                    created_by?: string | null;
                    id?: string;
                    notes?: string | null;
                    organization_id?: string;
                    period?: string;
                    total_amount?: number;
                    total_orders?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "historical_purchase_metrics_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            historical_purchase_payment_applications: {
                Row: {
                    delivery_amount: number;
                    document_code: string;
                    document_letter: string;
                    document_number: string;
                    document_series: string;
                    document_source_key: string | null;
                    historical_document_id: string | null;
                    id: string;
                    match_status: string;
                    order_id: string;
                    organization_id: string;
                    raw_data: NonNullable<Json>;
                    source_file: string;
                    source_row: number;
                    source_sha256: string;
                };
                ComputedFields: never;
                Insert: {
                    delivery_amount: number;
                    document_code: string;
                    document_letter: string;
                    document_number: string;
                    document_series: string;
                    document_source_key?: string | null;
                    historical_document_id?: string | null;
                    id: string;
                    match_status: string;
                    order_id: string;
                    organization_id: string;
                    raw_data: NonNullable<Json>;
                    source_file: string;
                    source_row: number;
                    source_sha256: string;
                };
                Update: {
                    delivery_amount?: number;
                    document_code?: string;
                    document_letter?: string;
                    document_number?: string;
                    document_series?: string;
                    document_source_key?: string | null;
                    historical_document_id?: string | null;
                    id?: string;
                    match_status?: string;
                    order_id?: string;
                    organization_id?: string;
                    raw_data?: NonNullable<Json>;
                    source_file?: string;
                    source_row?: number;
                    source_sha256?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "historical_purchase_payment_a_historical_document_id_organ_fkey";
                        columns: [
                            "historical_document_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "historical_purchase_documents";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        foreignKeyName: "historical_purchase_payment_appli_order_id_organization_id_fkey";
                        columns: [
                            "order_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "historical_purchase_payment_orders";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            historical_purchase_payment_imports: {
                Row: {
                    created_at: string;
                    dataset_key: string;
                    fingerprint: string;
                    id: string;
                    manifest: NonNullable<Json>;
                    organization_id: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    dataset_key: string;
                    fingerprint: string;
                    id: string;
                    manifest: NonNullable<Json>;
                    organization_id: string;
                };
                Update: {
                    created_at?: string;
                    dataset_key?: string;
                    fingerprint?: string;
                    id?: string;
                    manifest?: NonNullable<Json>;
                    organization_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "historical_purchase_payment_imports_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            historical_purchase_payment_orders: {
                Row: {
                    company_code: string;
                    currency: string;
                    exchange_rate: number;
                    id: string;
                    import_id: string;
                    issue_date: string;
                    net_delivery: number;
                    order_number: string;
                    organization_id: string;
                    source_key: string;
                    source_status: string;
                    supplier_chess_code: string;
                    total_amount: number;
                    total_local: number;
                };
                ComputedFields: never;
                Insert: {
                    company_code: string;
                    currency: string;
                    exchange_rate: number;
                    id: string;
                    import_id: string;
                    issue_date: string;
                    net_delivery: number;
                    order_number: string;
                    organization_id: string;
                    source_key: string;
                    source_status: string;
                    supplier_chess_code: string;
                    total_amount: number;
                    total_local: number;
                };
                Update: {
                    company_code?: string;
                    currency?: string;
                    exchange_rate?: number;
                    id?: string;
                    import_id?: string;
                    issue_date?: string;
                    net_delivery?: number;
                    order_number?: string;
                    organization_id?: string;
                    source_key?: string;
                    source_status?: string;
                    supplier_chess_code?: string;
                    total_amount?: number;
                    total_local?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "historical_purchase_payment_orde_import_id_organization_id_fkey";
                        columns: [
                            "import_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "historical_purchase_payment_imports";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            historical_purchase_reconciliations: {
                Row: {
                    currency: string;
                    document_source_key: string;
                    evidence: NonNullable<Json>;
                    historical_document_id: string;
                    id: string;
                    import_id: string;
                    issued_amount: number;
                    organization_id: string;
                    original_total: number;
                    settled_amount: number;
                    status: string;
                    unexplained_amount: number | null;
                };
                ComputedFields: never;
                Insert: {
                    currency: string;
                    document_source_key: string;
                    evidence: NonNullable<Json>;
                    historical_document_id: string;
                    id: string;
                    import_id: string;
                    issued_amount: number;
                    organization_id: string;
                    original_total: number;
                    settled_amount: number;
                    status: string;
                    unexplained_amount?: number | null;
                };
                Update: {
                    currency?: string;
                    document_source_key?: string;
                    evidence?: NonNullable<Json>;
                    historical_document_id?: string;
                    id?: string;
                    import_id?: string;
                    issued_amount?: number;
                    organization_id?: string;
                    original_total?: number;
                    settled_amount?: number;
                    status?: string;
                    unexplained_amount?: number | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "historical_purchase_reconcili_historical_document_id_organ_fkey";
                        columns: [
                            "historical_document_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "historical_purchase_documents";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        foreignKeyName: "historical_purchase_reconciliati_import_id_organization_id_fkey";
                        columns: [
                            "import_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "historical_purchase_payment_imports";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            historical_sales_document_items: {
                Row: {
                    base_unit_quantity: number | null;
                    cancelled: boolean;
                    created_at: string;
                    description: string;
                    detraccion_amount: number | null;
                    discount_amount: number;
                    discount_percentage: number;
                    exempt_amount: number | null;
                    final_price: number | null;
                    freight_amount: number | null;
                    generic_merchandise: boolean;
                    gross_amount: number | null;
                    historical_document_id: string;
                    id: string;
                    internal_tax_amount: number | null;
                    line_number: number;
                    line_type: string | null;
                    net_amount: number;
                    non_taxable_amount: number | null;
                    organization_id: string;
                    perception_212_amount: number | null;
                    perception_3337_amount: number | null;
                    perception_iibb_amount: number | null;
                    product_chess_code: string | null;
                    product_id: string | null;
                    quantity: number;
                    quantity_source: string | null;
                    remainder_quantity: number;
                    tax_iva_1: number;
                    tax_iva_2: number;
                    total_amount: number;
                    unit_price: number;
                    units_per_box: number | null;
                    weight: number;
                };
                ComputedFields: never;
                Insert: {
                    base_unit_quantity?: number | null;
                    cancelled?: boolean;
                    created_at?: string;
                    description?: string;
                    detraccion_amount?: number | null;
                    discount_amount?: number;
                    discount_percentage?: number;
                    exempt_amount?: number | null;
                    final_price?: number | null;
                    freight_amount?: number | null;
                    generic_merchandise?: boolean;
                    gross_amount?: number | null;
                    historical_document_id: string;
                    id: string;
                    internal_tax_amount?: number | null;
                    line_number: number;
                    line_type?: string | null;
                    net_amount?: number;
                    non_taxable_amount?: number | null;
                    organization_id: string;
                    perception_212_amount?: number | null;
                    perception_3337_amount?: number | null;
                    perception_iibb_amount?: number | null;
                    product_chess_code?: string | null;
                    product_id?: string | null;
                    quantity?: number;
                    quantity_source?: string | null;
                    remainder_quantity?: number;
                    tax_iva_1?: number;
                    tax_iva_2?: number;
                    total_amount?: number;
                    unit_price?: number;
                    units_per_box?: number | null;
                    weight?: number;
                };
                Update: {
                    base_unit_quantity?: number | null;
                    cancelled?: boolean;
                    created_at?: string;
                    description?: string;
                    detraccion_amount?: number | null;
                    discount_amount?: number;
                    discount_percentage?: number;
                    exempt_amount?: number | null;
                    final_price?: number | null;
                    freight_amount?: number | null;
                    generic_merchandise?: boolean;
                    gross_amount?: number | null;
                    historical_document_id?: string;
                    id?: string;
                    internal_tax_amount?: number | null;
                    line_number?: number;
                    line_type?: string | null;
                    net_amount?: number;
                    non_taxable_amount?: number | null;
                    organization_id?: string;
                    perception_212_amount?: number | null;
                    perception_3337_amount?: number | null;
                    perception_iibb_amount?: number | null;
                    product_chess_code?: string | null;
                    product_id?: string | null;
                    quantity?: number;
                    quantity_source?: string | null;
                    remainder_quantity?: number;
                    tax_iva_1?: number;
                    tax_iva_2?: number;
                    total_amount?: number;
                    unit_price?: number;
                    units_per_box?: number | null;
                    weight?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "historical_sales_document_items_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "historical_sales_document_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "historical_sales_document_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "historical_sales_document_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "historical_sales_document_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "historical_sales_items_document_org_fkey";
                        columns: [
                            "historical_document_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "historical_sales_documents";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            historical_sales_document_links: {
                Row: {
                    id: string;
                    organization_id: string;
                    related_quantity: number | null;
                    relation_type: string;
                    source_document_id: string;
                    source_snapshot_at: string;
                    target_description: string | null;
                    target_document_code: string;
                    target_document_date: string | null;
                    target_document_id: string | null;
                    target_document_name: string | null;
                    target_letter: string;
                    target_line_number: number | null;
                    target_number: number;
                    target_printed_number: string | null;
                    target_product_chess_code: string | null;
                    target_relation_type: string | null;
                    target_series: number;
                    target_source_key: string;
                };
                ComputedFields: never;
                Insert: {
                    id: string;
                    organization_id: string;
                    related_quantity?: number | null;
                    relation_type: string;
                    source_document_id: string;
                    source_snapshot_at?: string;
                    target_description?: string | null;
                    target_document_code: string;
                    target_document_date?: string | null;
                    target_document_id?: string | null;
                    target_document_name?: string | null;
                    target_letter?: string;
                    target_line_number?: number | null;
                    target_number: number;
                    target_printed_number?: string | null;
                    target_product_chess_code?: string | null;
                    target_relation_type?: string | null;
                    target_series?: number;
                    target_source_key: string;
                };
                Update: {
                    id?: string;
                    organization_id?: string;
                    related_quantity?: number | null;
                    relation_type?: string;
                    source_document_id?: string;
                    source_snapshot_at?: string;
                    target_description?: string | null;
                    target_document_code?: string;
                    target_document_date?: string | null;
                    target_document_id?: string | null;
                    target_document_name?: string | null;
                    target_letter?: string;
                    target_line_number?: number | null;
                    target_number?: number;
                    target_printed_number?: string | null;
                    target_product_chess_code?: string | null;
                    target_relation_type?: string | null;
                    target_series?: number;
                    target_source_key?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "historical_sales_document_links_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "historical_sales_links_source_org_fkey";
                        columns: [
                            "source_document_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "historical_sales_documents";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            historical_sales_documents: {
                Row: {
                    branch_code: string | null;
                    cancelled: boolean;
                    company_code: string;
                    created_at: string;
                    currency: string;
                    customer_chess_code: string | null;
                    customer_id: string | null;
                    detraccion_amount: number | null;
                    discount_amount: number | null;
                    document_class: string;
                    document_code: string;
                    document_date: string;
                    document_letter: string;
                    document_name: string;
                    document_number: number;
                    document_series: number;
                    due_date: string | null;
                    exempt_amount: number | null;
                    gross_amount: number | null;
                    id: string;
                    internal_tax_amount: number | null;
                    is_fiscal: boolean;
                    is_reference_only: boolean;
                    net_amount: number | null;
                    net_other_amount: number | null;
                    net_taxable_amount: number | null;
                    non_taxable_amount: number | null;
                    organization_id: string;
                    perception_212_amount: number | null;
                    perception_3337_amount: number | null;
                    perception_iibb_amount: number | null;
                    printed_number: string | null;
                    revenue_sign: number;
                    seller_chess_code: string | null;
                    settlement_status: string;
                    source_key: string;
                    source_snapshot_at: string;
                    tax_amount: number | null;
                    total_amount: number;
                    vat_1_amount: number | null;
                    vat_1_fiscal_amount: number | null;
                    vat_2_amount: number | null;
                };
                ComputedFields: never;
                Insert: {
                    branch_code?: string | null;
                    cancelled?: boolean;
                    company_code: string;
                    created_at?: string;
                    currency?: string;
                    customer_chess_code?: string | null;
                    customer_id?: string | null;
                    detraccion_amount?: number | null;
                    discount_amount?: number | null;
                    document_class: string;
                    document_code: string;
                    document_date: string;
                    document_letter?: string;
                    document_name?: string;
                    document_number: number;
                    document_series?: number;
                    due_date?: string | null;
                    exempt_amount?: number | null;
                    gross_amount?: number | null;
                    id: string;
                    internal_tax_amount?: number | null;
                    is_fiscal: boolean;
                    is_reference_only?: boolean;
                    net_amount?: number | null;
                    net_other_amount?: number | null;
                    net_taxable_amount?: number | null;
                    non_taxable_amount?: number | null;
                    organization_id: string;
                    perception_212_amount?: number | null;
                    perception_3337_amount?: number | null;
                    perception_iibb_amount?: number | null;
                    printed_number?: string | null;
                    revenue_sign: number;
                    seller_chess_code?: string | null;
                    settlement_status?: string;
                    source_key: string;
                    source_snapshot_at?: string;
                    tax_amount?: number | null;
                    total_amount?: number;
                    vat_1_amount?: number | null;
                    vat_1_fiscal_amount?: number | null;
                    vat_2_amount?: number | null;
                };
                Update: {
                    branch_code?: string | null;
                    cancelled?: boolean;
                    company_code?: string;
                    created_at?: string;
                    currency?: string;
                    customer_chess_code?: string | null;
                    customer_id?: string | null;
                    detraccion_amount?: number | null;
                    discount_amount?: number | null;
                    document_class?: string;
                    document_code?: string;
                    document_date?: string;
                    document_letter?: string;
                    document_name?: string;
                    document_number?: number;
                    document_series?: number;
                    due_date?: string | null;
                    exempt_amount?: number | null;
                    gross_amount?: number | null;
                    id?: string;
                    internal_tax_amount?: number | null;
                    is_fiscal?: boolean;
                    is_reference_only?: boolean;
                    net_amount?: number | null;
                    net_other_amount?: number | null;
                    net_taxable_amount?: number | null;
                    non_taxable_amount?: number | null;
                    organization_id?: string;
                    perception_212_amount?: number | null;
                    perception_3337_amount?: number | null;
                    perception_iibb_amount?: number | null;
                    printed_number?: string | null;
                    revenue_sign?: number;
                    seller_chess_code?: string | null;
                    settlement_status?: string;
                    source_key?: string;
                    source_snapshot_at?: string;
                    tax_amount?: number | null;
                    total_amount?: number;
                    vat_1_amount?: number | null;
                    vat_1_fiscal_amount?: number | null;
                    vat_2_amount?: number | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "historical_sales_documents_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "historical_sales_documents_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            historical_sales_metrics: {
                Row: {
                    created_at: string;
                    created_by: string | null;
                    id: string;
                    notes: string | null;
                    organization_id: string;
                    period: string;
                    total_amount: number;
                    total_orders: number;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    created_by?: string | null;
                    id?: string;
                    notes?: string | null;
                    organization_id: string;
                    period: string;
                    total_amount?: number;
                    total_orders?: number;
                };
                Update: {
                    created_at?: string;
                    created_by?: string | null;
                    id?: string;
                    notes?: string | null;
                    organization_id?: string;
                    period?: string;
                    total_amount?: number;
                    total_orders?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "historical_sales_metrics_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            issued_checks: {
                Row: {
                    amount: number;
                    bank_account_id: string;
                    check_number: string;
                    created_at: string;
                    id: string;
                    issue_date: string;
                    notes: string | null;
                    organization_id: string;
                    payee: string;
                    payment_date: string;
                    status: string;
                };
                ComputedFields: never;
                Insert: {
                    amount: number;
                    bank_account_id: string;
                    check_number: string;
                    created_at?: string;
                    id?: string;
                    issue_date: string;
                    notes?: string | null;
                    organization_id: string;
                    payee: string;
                    payment_date: string;
                    status?: string;
                };
                Update: {
                    amount?: number;
                    bank_account_id?: string;
                    check_number?: string;
                    created_at?: string;
                    id?: string;
                    issue_date?: string;
                    notes?: string | null;
                    organization_id?: string;
                    payee?: string;
                    payment_date?: string;
                    status?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "issued_checks_bank_account_id_fkey";
                        columns: [
                            "bank_account_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "bank_accounts";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "issued_checks_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            lot_purchase_cost_balances: {
                Row: {
                    lot_id: string;
                    snapshot_id: string;
                };
                ComputedFields: never;
                Insert: {
                    lot_id: string;
                    snapshot_id: string;
                };
                Update: {
                    lot_id?: string;
                    snapshot_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "lot_purchase_cost_balances_lot_id_fkey";
                        columns: [
                            "lot_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "product_lots";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "lot_purchase_cost_balances_snapshot_id_fkey";
                        columns: [
                            "snapshot_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "lot_purchase_cost_snapshots";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            lot_purchase_cost_snapshots: {
                Row: {
                    goods_discount_percentage: number;
                    id: string;
                    list_reference: Json | null;
                    organization_id: string;
                    post_invoice_discounts_include_taxes: boolean;
                    product_id: string;
                    prompt_payment_discount_percentage: number;
                    purchase_receipt_item_id: string;
                    quantity: number;
                    receipt_currency: string;
                    receipt_unit_cost: number;
                    received_at: string;
                    stock_unit: Database["public"]["Enums"]["unit_of_measure_type"];
                    units_per_box: number | null;
                    volume_discount_percentage: number;
                };
                ComputedFields: never;
                Insert: {
                    goods_discount_percentage: number;
                    id?: string;
                    list_reference?: Json | null;
                    organization_id: string;
                    post_invoice_discounts_include_taxes: boolean;
                    product_id: string;
                    prompt_payment_discount_percentage: number;
                    purchase_receipt_item_id: string;
                    quantity: number;
                    receipt_currency: string;
                    receipt_unit_cost: number;
                    received_at: string;
                    stock_unit: Database["public"]["Enums"]["unit_of_measure_type"];
                    units_per_box?: number | null;
                    volume_discount_percentage: number;
                };
                Update: {
                    goods_discount_percentage?: number;
                    id?: string;
                    list_reference?: Json | null;
                    organization_id?: string;
                    post_invoice_discounts_include_taxes?: boolean;
                    product_id?: string;
                    prompt_payment_discount_percentage?: number;
                    purchase_receipt_item_id?: string;
                    quantity?: number;
                    receipt_currency?: string;
                    receipt_unit_cost?: number;
                    received_at?: string;
                    stock_unit?: Database["public"]["Enums"]["unit_of_measure_type"];
                    units_per_box?: number | null;
                    volume_discount_percentage?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "lot_purchase_cost_snapshots_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "lot_purchase_cost_snapshots_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "lot_purchase_cost_snapshots_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "lot_purchase_cost_snapshots_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "lot_purchase_cost_snapshots_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "lot_purchase_cost_snapshots_purchase_receipt_item_id_fkey";
                        columns: [
                            "purchase_receipt_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "purchase_receipt_items";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            lot_purchase_invoice_cost_history: {
                Row: {
                    changed_at: string;
                    changed_by: string;
                    id: number;
                    previous_confirmation: NonNullable<Json>;
                    reason: string;
                    snapshot_id: string;
                };
                ComputedFields: never;
                Insert: {
                    changed_at?: string;
                    changed_by: string;
                    id?: never;
                    previous_confirmation: NonNullable<Json>;
                    reason: string;
                    snapshot_id: string;
                };
                Update: {
                    changed_at?: string;
                    changed_by?: string;
                    id?: never;
                    previous_confirmation?: NonNullable<Json>;
                    reason?: string;
                    snapshot_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "lot_purchase_invoice_cost_history_snapshot_id_fkey";
                        columns: [
                            "snapshot_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "lot_purchase_cost_snapshots";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            lot_purchase_invoice_costs: {
                Row: {
                    confirmed_at: string;
                    confirmed_by: string;
                    currency: string;
                    internal_tax_amount: number;
                    invoice_date: string;
                    invoice_line_reference: string;
                    invoice_reference: string;
                    net_amount: number;
                    snapshot_id: string;
                    supplier_invoice_id: string | null;
                    vat_amount: number;
                };
                ComputedFields: never;
                Insert: {
                    confirmed_at?: string;
                    confirmed_by: string;
                    currency: string;
                    internal_tax_amount: number;
                    invoice_date: string;
                    invoice_line_reference: string;
                    invoice_reference: string;
                    net_amount: number;
                    snapshot_id: string;
                    supplier_invoice_id?: string | null;
                    vat_amount: number;
                };
                Update: {
                    confirmed_at?: string;
                    confirmed_by?: string;
                    currency?: string;
                    internal_tax_amount?: number;
                    invoice_date?: string;
                    invoice_line_reference?: string;
                    invoice_reference?: string;
                    net_amount?: number;
                    snapshot_id?: string;
                    supplier_invoice_id?: string | null;
                    vat_amount?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "lot_purchase_invoice_costs_snapshot_id_fkey";
                        columns: [
                            "snapshot_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "lot_purchase_cost_snapshots";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "lot_purchase_invoice_costs_supplier_invoice_id_fkey";
                        columns: [
                            "supplier_invoice_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "supplier_invoices";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            manual_fiscal_invoice_items: {
                Row: {
                    created_at: string;
                    description: string;
                    id: string;
                    iva_rate: number;
                    manual_fiscal_invoice_id: string;
                    net_amount: number;
                    quantity: number;
                    tax_amount: number;
                    total_amount: number;
                    unit_price: number;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    description: string;
                    id?: string;
                    iva_rate: number;
                    manual_fiscal_invoice_id: string;
                    net_amount: number;
                    quantity: number;
                    tax_amount: number;
                    total_amount: number;
                    unit_price: number;
                };
                Update: {
                    created_at?: string;
                    description?: string;
                    id?: string;
                    iva_rate?: number;
                    manual_fiscal_invoice_id?: string;
                    net_amount?: number;
                    quantity?: number;
                    tax_amount?: number;
                    total_amount?: number;
                    unit_price?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "manual_fiscal_invoice_items_manual_fiscal_invoice_id_fkey";
                        columns: [
                            "manual_fiscal_invoice_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "manual_fiscal_invoices";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            manual_fiscal_invoices: {
                Row: {
                    accounting_informal_entry_id: string | null;
                    arca_authorized_at: string | null;
                    arca_cae: string | null;
                    arca_cae_expires_at: string | null;
                    arca_last_error: string | null;
                    arca_point_of_sale: number | null;
                    arca_request_json: Json | null;
                    arca_response_json: Json | null;
                    arca_voucher_number: number | null;
                    arca_voucher_type_code: number | null;
                    created_at: string;
                    created_by: string | null;
                    currency: string;
                    custom_message: string | null;
                    customer_id: string;
                    due_date: string | null;
                    email_body: string | null;
                    email_recipients: string | null;
                    email_subject: string | null;
                    exchange_rate: number | null;
                    id: string;
                    invoice_number: string | null;
                    invoice_type: Database["public"]["Enums"]["invoice_type"];
                    issue_date: string;
                    organization_id: string;
                    status: string;
                    sub_total: number;
                    total_amount: number;
                    total_tax_amount: number;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    accounting_informal_entry_id?: string | null;
                    arca_authorized_at?: string | null;
                    arca_cae?: string | null;
                    arca_cae_expires_at?: string | null;
                    arca_last_error?: string | null;
                    arca_point_of_sale?: number | null;
                    arca_request_json?: Json | null;
                    arca_response_json?: Json | null;
                    arca_voucher_number?: number | null;
                    arca_voucher_type_code?: number | null;
                    created_at?: string;
                    created_by?: string | null;
                    currency?: string;
                    custom_message?: string | null;
                    customer_id: string;
                    due_date?: string | null;
                    email_body?: string | null;
                    email_recipients?: string | null;
                    email_subject?: string | null;
                    exchange_rate?: number | null;
                    id?: string;
                    invoice_number?: string | null;
                    invoice_type?: Database["public"]["Enums"]["invoice_type"];
                    issue_date?: string;
                    organization_id: string;
                    status?: string;
                    sub_total?: number;
                    total_amount?: number;
                    total_tax_amount?: number;
                    updated_at?: string;
                };
                Update: {
                    accounting_informal_entry_id?: string | null;
                    arca_authorized_at?: string | null;
                    arca_cae?: string | null;
                    arca_cae_expires_at?: string | null;
                    arca_last_error?: string | null;
                    arca_point_of_sale?: number | null;
                    arca_request_json?: Json | null;
                    arca_response_json?: Json | null;
                    arca_voucher_number?: number | null;
                    arca_voucher_type_code?: number | null;
                    created_at?: string;
                    created_by?: string | null;
                    currency?: string;
                    custom_message?: string | null;
                    customer_id?: string;
                    due_date?: string | null;
                    email_body?: string | null;
                    email_recipients?: string | null;
                    email_subject?: string | null;
                    exchange_rate?: number | null;
                    id?: string;
                    invoice_number?: string | null;
                    invoice_type?: Database["public"]["Enums"]["invoice_type"];
                    issue_date?: string;
                    organization_id?: string;
                    status?: string;
                    sub_total?: number;
                    total_amount?: number;
                    total_tax_amount?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "manual_fiscal_invoices_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "manual_fiscal_invoices_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            mercadolibre_accounting_breakdown_drafts: {
                Row: {
                    active: boolean;
                    created_at: string;
                    created_by: string;
                    currency: string;
                    expected_version: number;
                    gross_amount: number;
                    id: string;
                    idempotency_key: string;
                    organization_id: string;
                    payment_date: string;
                    payment_id: string;
                    request_payload: NonNullable<Json>;
                    version: number;
                };
                ComputedFields: never;
                Insert: {
                    active?: boolean;
                    created_at?: string;
                    created_by: string;
                    currency: string;
                    expected_version: number;
                    gross_amount: number;
                    id?: string;
                    idempotency_key: string;
                    organization_id: string;
                    payment_date: string;
                    payment_id: string;
                    request_payload: NonNullable<Json>;
                    version: number;
                };
                Update: {
                    active?: boolean;
                    created_at?: string;
                    created_by?: string;
                    currency?: string;
                    expected_version?: number;
                    gross_amount?: number;
                    id?: string;
                    idempotency_key?: string;
                    organization_id?: string;
                    payment_date?: string;
                    payment_id?: string;
                    request_payload?: NonNullable<Json>;
                    version?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "mercadolibre_accounting_breakdown_drafts_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_accounting_breakdown_drafts_payment_id_fkey";
                        columns: [
                            "payment_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "mercadolibre_payments";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            mercadolibre_accounting_payment_dispatches: {
                Row: {
                    component_key: string;
                    initiated_at: string;
                    initiated_by: string;
                    journal_entry_id: string | null;
                    preparation_id: string;
                    published_at: string | null;
                    published_by: string | null;
                    request_key: string;
                    request_payload: NonNullable<Json>;
                    status: string;
                };
                ComputedFields: never;
                Insert: {
                    component_key: string;
                    initiated_at?: string;
                    initiated_by: string;
                    journal_entry_id?: string | null;
                    preparation_id: string;
                    published_at?: string | null;
                    published_by?: string | null;
                    request_key: string;
                    request_payload: NonNullable<Json>;
                    status: string;
                };
                Update: {
                    component_key?: string;
                    initiated_at?: string;
                    initiated_by?: string;
                    journal_entry_id?: string | null;
                    preparation_id?: string;
                    published_at?: string | null;
                    published_by?: string | null;
                    request_key?: string;
                    request_payload?: NonNullable<Json>;
                    status?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "mercadolibre_accounting_payme_preparation_id_component_key_fkey";
                        columns: [
                            "preparation_id",
                            "component_key"
                        ];
                        isOneToOne: true;
                        referencedRelation: "mercadolibre_accounting_payment_preparation_components";
                        referencedColumns: [
                            "preparation_id",
                            "component_key"
                        ];
                    }
                ];
            };
            mercadolibre_accounting_payment_preparation_components: {
                Row: {
                    amount: number;
                    component_key: string;
                    credit_account: NonNullable<Json>;
                    debit_account: NonNullable<Json>;
                    description: string;
                    preparation_id: string;
                };
                ComputedFields: never;
                Insert: {
                    amount: number;
                    component_key: string;
                    credit_account: NonNullable<Json>;
                    debit_account: NonNullable<Json>;
                    description: string;
                    preparation_id: string;
                };
                Update: {
                    amount?: number;
                    component_key?: string;
                    credit_account?: NonNullable<Json>;
                    debit_account?: NonNullable<Json>;
                    description?: string;
                    preparation_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "mercadolibre_accounting_payment_preparation_preparation_id_fkey";
                        columns: [
                            "preparation_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "mercadolibre_accounting_payment_preparations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            mercadolibre_accounting_payment_preparations: {
                Row: {
                    cancelled_at: string | null;
                    cancelled_by: string | null;
                    created_at: string;
                    created_by: string;
                    draft_id: string;
                    id: string;
                    idempotency_key: string;
                    organization_id: string;
                    payment_id: string;
                    status: string;
                };
                ComputedFields: never;
                Insert: {
                    cancelled_at?: string | null;
                    cancelled_by?: string | null;
                    created_at?: string;
                    created_by: string;
                    draft_id: string;
                    id?: string;
                    idempotency_key: string;
                    organization_id: string;
                    payment_id: string;
                    status?: string;
                };
                Update: {
                    cancelled_at?: string | null;
                    cancelled_by?: string | null;
                    created_at?: string;
                    created_by?: string;
                    draft_id?: string;
                    id?: string;
                    idempotency_key?: string;
                    organization_id?: string;
                    payment_id?: string;
                    status?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "mercadolibre_accounting_payment_preparatio_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_accounting_payment_preparations_draft_id_fkey";
                        columns: [
                            "draft_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "mercadolibre_accounting_breakdown_drafts";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_accounting_payment_preparations_payment_id_fkey";
                        columns: [
                            "payment_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "mercadolibre_payments";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            mercadolibre_fiscal_accounting_dispatches: {
                Row: {
                    initiated_at: string;
                    initiated_by: string;
                    journal_entry_id: string | null;
                    preparation_id: string;
                    published_at: string | null;
                    published_by: string | null;
                    request_key: string;
                    request_payload: NonNullable<Json>;
                    status: string;
                };
                ComputedFields: never;
                Insert: {
                    initiated_at?: string;
                    initiated_by: string;
                    journal_entry_id?: string | null;
                    preparation_id: string;
                    published_at?: string | null;
                    published_by?: string | null;
                    request_key: string;
                    request_payload: NonNullable<Json>;
                    status: string;
                };
                Update: {
                    initiated_at?: string;
                    initiated_by?: string;
                    journal_entry_id?: string | null;
                    preparation_id?: string;
                    published_at?: string | null;
                    published_by?: string | null;
                    request_key?: string;
                    request_payload?: NonNullable<Json>;
                    status?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "mercadolibre_fiscal_accounting_dispatches_preparation_id_fkey";
                        columns: [
                            "preparation_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "mercadolibre_fiscal_accounting_preparations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            mercadolibre_fiscal_accounting_preparations: {
                Row: {
                    created_at: string;
                    created_by: string;
                    id: string;
                    organization_id: string;
                    origin_id: string;
                    origin_type: string;
                    request_key: string;
                    sale_id: string;
                    source_snapshot: NonNullable<Json>;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    created_by: string;
                    id?: string;
                    organization_id: string;
                    origin_id: string;
                    origin_type: string;
                    request_key: string;
                    sale_id: string;
                    source_snapshot: NonNullable<Json>;
                };
                Update: {
                    created_at?: string;
                    created_by?: string;
                    id?: string;
                    organization_id?: string;
                    origin_id?: string;
                    origin_type?: string;
                    request_key?: string;
                    sale_id?: string;
                    source_snapshot?: NonNullable<Json>;
                };
                Relationships: [
                    {
                        foreignKeyName: "mercadolibre_fiscal_accounting_preparation_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_fiscal_accounting_preparations_sale_id_fkey";
                        columns: [
                            "sale_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            mercadolibre_fiscal_automatic_configuration_audit: {
                Row: {
                    accounts: NonNullable<Json>;
                    actor_id: string;
                    created_at: string;
                    currency: string;
                    id: string;
                    organization_id: string;
                };
                ComputedFields: never;
                Insert: {
                    accounts: NonNullable<Json>;
                    actor_id: string;
                    created_at?: string;
                    currency: string;
                    id?: string;
                    organization_id: string;
                };
                Update: {
                    accounts?: NonNullable<Json>;
                    actor_id?: string;
                    created_at?: string;
                    currency?: string;
                    id?: string;
                    organization_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "mercadolibre_fiscal_automatic_configurati_organization_id_fkey1";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            mercadolibre_fiscal_automatic_configurations: {
                Row: {
                    accounts: NonNullable<Json>;
                    currency: string;
                    organization_id: string;
                    updated_at: string;
                    updated_by: string;
                };
                ComputedFields: never;
                Insert: {
                    accounts: NonNullable<Json>;
                    currency: string;
                    organization_id: string;
                    updated_at?: string;
                    updated_by: string;
                };
                Update: {
                    accounts?: NonNullable<Json>;
                    currency?: string;
                    organization_id?: string;
                    updated_at?: string;
                    updated_by?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "mercadolibre_fiscal_automatic_configuratio_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            mercadolibre_fiscal_automatic_pending: {
                Row: {
                    created_at: string;
                    organization_id: string;
                    origin_id: string;
                    origin_type: string;
                    request_key: string;
                    sale_id: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    organization_id: string;
                    origin_id: string;
                    origin_type: string;
                    request_key?: string;
                    sale_id: string;
                };
                Update: {
                    created_at?: string;
                    organization_id?: string;
                    origin_id?: string;
                    origin_type?: string;
                    request_key?: string;
                    sale_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "mercadolibre_fiscal_automatic_pending_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_fiscal_automatic_pending_sale_id_fkey";
                        columns: [
                            "sale_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            mercadolibre_payment_reversal_components: {
                Row: {
                    component_key: string;
                    confirmed_at: string | null;
                    confirmed_by: string | null;
                    original_entry_id: string;
                    request_key: string;
                    reservation_id: string;
                    reversal_entry_id: string | null;
                };
                ComputedFields: never;
                Insert: {
                    component_key: string;
                    confirmed_at?: string | null;
                    confirmed_by?: string | null;
                    original_entry_id: string;
                    request_key?: string;
                    reservation_id: string;
                    reversal_entry_id?: string | null;
                };
                Update: {
                    component_key?: string;
                    confirmed_at?: string | null;
                    confirmed_by?: string | null;
                    original_entry_id?: string;
                    request_key?: string;
                    reservation_id?: string;
                    reversal_entry_id?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "mercadolibre_payment_reversal_components_reservation_id_fkey";
                        columns: [
                            "reservation_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "mercadolibre_payment_reversal_reservations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            mercadolibre_payment_reversal_reservations: {
                Row: {
                    created_at: string;
                    created_by: string;
                    finalized_at: string | null;
                    finalized_by: string | null;
                    id: string;
                    organization_id: string;
                    payment_id: string;
                    preparation_id: string;
                    reason: string;
                    request_key: string;
                    reversal_date: string;
                    reversal_description: string;
                    status: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    created_by: string;
                    finalized_at?: string | null;
                    finalized_by?: string | null;
                    id?: string;
                    organization_id: string;
                    payment_id: string;
                    preparation_id: string;
                    reason: string;
                    request_key: string;
                    reversal_date: string;
                    reversal_description: string;
                    status?: string;
                };
                Update: {
                    created_at?: string;
                    created_by?: string;
                    finalized_at?: string | null;
                    finalized_by?: string | null;
                    id?: string;
                    organization_id?: string;
                    payment_id?: string;
                    preparation_id?: string;
                    reason?: string;
                    request_key?: string;
                    reversal_date?: string;
                    reversal_description?: string;
                    status?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "mercadolibre_payment_reversal_reservations_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_payment_reversal_reservations_payment_id_fkey";
                        columns: [
                            "payment_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "mercadolibre_payments";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_payment_reversal_reservations_preparation_id_fkey";
                        columns: [
                            "preparation_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "mercadolibre_accounting_payment_preparations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            mercadolibre_payments: {
                Row: {
                    amount: number;
                    created_at: string;
                    created_by: string;
                    currency: string;
                    destination: string;
                    fiscal_receiver_snapshot: NonNullable<Json>;
                    id: string;
                    idempotency_key: string;
                    notes: string;
                    organization_id: string;
                    payment_date: string;
                    reference_number: string;
                    request_payload: NonNullable<Json>;
                    sales_order_id: string;
                    status: string;
                    void_reason: string | null;
                    voided_at: string | null;
                    voided_by: string | null;
                    warehouse_id: string;
                };
                ComputedFields: never;
                Insert: {
                    amount: number;
                    created_at?: string;
                    created_by: string;
                    currency: string;
                    destination?: string;
                    fiscal_receiver_snapshot: NonNullable<Json>;
                    id?: string;
                    idempotency_key: string;
                    notes?: string;
                    organization_id: string;
                    payment_date: string;
                    reference_number: string;
                    request_payload: NonNullable<Json>;
                    sales_order_id: string;
                    status?: string;
                    void_reason?: string | null;
                    voided_at?: string | null;
                    voided_by?: string | null;
                    warehouse_id: string;
                };
                Update: {
                    amount?: number;
                    created_at?: string;
                    created_by?: string;
                    currency?: string;
                    destination?: string;
                    fiscal_receiver_snapshot?: NonNullable<Json>;
                    id?: string;
                    idempotency_key?: string;
                    notes?: string;
                    organization_id?: string;
                    payment_date?: string;
                    reference_number?: string;
                    request_payload?: NonNullable<Json>;
                    sales_order_id?: string;
                    status?: string;
                    void_reason?: string | null;
                    voided_at?: string | null;
                    voided_by?: string | null;
                    warehouse_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "mercadolibre_payments_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_payments_sales_order_id_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_payments_warehouse_id_fkey";
                        columns: [
                            "warehouse_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "warehouses";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            mercadolibre_return_items: {
                Row: {
                    id: string;
                    organization_id: string;
                    product_id: string;
                    product_variant_id: string | null;
                    quantity: number;
                    restock: boolean;
                    return_id: string;
                    sales_order_item_id: string;
                    source_lot_id: string;
                    source_movement_id: string;
                    unit_quantity: number;
                };
                ComputedFields: never;
                Insert: {
                    id?: string;
                    organization_id: string;
                    product_id: string;
                    product_variant_id?: string | null;
                    quantity: number;
                    restock: boolean;
                    return_id: string;
                    sales_order_item_id: string;
                    source_lot_id: string;
                    source_movement_id: string;
                    unit_quantity?: number;
                };
                Update: {
                    id?: string;
                    organization_id?: string;
                    product_id?: string;
                    product_variant_id?: string | null;
                    quantity?: number;
                    restock?: boolean;
                    return_id?: string;
                    sales_order_item_id?: string;
                    source_lot_id?: string;
                    source_movement_id?: string;
                    unit_quantity?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "mercadolibre_return_items_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_return_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_return_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_return_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_return_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_return_items_product_variant_id_fkey";
                        columns: [
                            "product_variant_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_variants";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_return_items_return_id_fkey";
                        columns: [
                            "return_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "mercadolibre_returns";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_return_items_sales_order_item_id_fkey";
                        columns: [
                            "sales_order_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_order_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_return_items_source_lot_id_fkey";
                        columns: [
                            "source_lot_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_lots";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_return_items_source_movement_id_fkey";
                        columns: [
                            "source_movement_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "stock_movements";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            mercadolibre_returns: {
                Row: {
                    created_by: string;
                    creation_txid: number;
                    id: string;
                    idempotency_key: string;
                    organization_id: string;
                    reason: string;
                    received_at: string;
                    request_payload: NonNullable<Json>;
                    return_date: string;
                    sales_order_id: string;
                    source_warehouse_id: string;
                    warehouse_id: string;
                };
                ComputedFields: never;
                Insert: {
                    created_by: string;
                    creation_txid?: number;
                    id?: string;
                    idempotency_key: string;
                    organization_id: string;
                    reason: string;
                    received_at?: string;
                    request_payload: NonNullable<Json>;
                    return_date: string;
                    sales_order_id: string;
                    source_warehouse_id: string;
                    warehouse_id: string;
                };
                Update: {
                    created_by?: string;
                    creation_txid?: number;
                    id?: string;
                    idempotency_key?: string;
                    organization_id?: string;
                    reason?: string;
                    received_at?: string;
                    request_payload?: NonNullable<Json>;
                    return_date?: string;
                    sales_order_id?: string;
                    source_warehouse_id?: string;
                    warehouse_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "mercadolibre_returns_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_returns_sales_order_id_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_returns_source_warehouse_id_fkey";
                        columns: [
                            "source_warehouse_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "warehouses";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_returns_warehouse_id_fkey";
                        columns: [
                            "warehouse_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "warehouses";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            mercadolibre_settings: {
                Row: {
                    organization_id: string;
                    updated_at: string;
                    warehouse_id: string;
                };
                ComputedFields: never;
                Insert: {
                    organization_id: string;
                    updated_at?: string;
                    warehouse_id: string;
                };
                Update: {
                    organization_id?: string;
                    updated_at?: string;
                    warehouse_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "mercadolibre_settings_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "mercadolibre_settings_warehouse_id_organization_id_fkey";
                        columns: [
                            "warehouse_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "warehouses";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            notifications: {
                Row: {
                    archived: boolean | null;
                    body: string;
                    created_at: string | null;
                    data: Json | null;
                    id: string;
                    is_read: boolean | null;
                    link: string | null;
                    organization_id: string;
                    read_at: string | null;
                    title: string;
                    type: string;
                    user_id: string;
                };
                ComputedFields: never;
                Insert: {
                    archived?: boolean | null;
                    body: string;
                    created_at?: string | null;
                    data?: Json | null;
                    id?: string;
                    is_read?: boolean | null;
                    link?: string | null;
                    organization_id: string;
                    read_at?: string | null;
                    title: string;
                    type: string;
                    user_id: string;
                };
                Update: {
                    archived?: boolean | null;
                    body?: string;
                    created_at?: string | null;
                    data?: Json | null;
                    id?: string;
                    is_read?: boolean | null;
                    link?: string | null;
                    organization_id?: string;
                    read_at?: string | null;
                    title?: string;
                    type?: string;
                    user_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "notifications_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            offline_sale_commands: {
                Row: {
                    command_id: string;
                    command_type: string;
                    completed_at: string | null;
                    created_at: string;
                    id: string;
                    organization_id: string;
                    payload_hash: string;
                    sales_order_id: string | null;
                    schema_version: number;
                    snapshot_id: string;
                    submitted_by: string;
                };
                ComputedFields: never;
                Insert: {
                    command_id: string;
                    command_type: string;
                    completed_at?: string | null;
                    created_at?: string;
                    id?: string;
                    organization_id: string;
                    payload_hash: string;
                    sales_order_id?: string | null;
                    schema_version: number;
                    snapshot_id: string;
                    submitted_by: string;
                };
                Update: {
                    command_id?: string;
                    command_type?: string;
                    completed_at?: string | null;
                    created_at?: string;
                    id?: string;
                    organization_id?: string;
                    payload_hash?: string;
                    sales_order_id?: string | null;
                    schema_version?: number;
                    snapshot_id?: string;
                    submitted_by?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "offline_sale_commands_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "offline_sale_commands_sales_order_id_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            order_designs: {
                Row: {
                    client_approved_at: string | null;
                    created_at: string | null;
                    created_by: string | null;
                    general_notes: string | null;
                    id: string;
                    order_id: string;
                    products: NonNullable<Json>;
                    updated_at: string | null;
                };
                ComputedFields: never;
                Insert: {
                    client_approved_at?: string | null;
                    created_at?: string | null;
                    created_by?: string | null;
                    general_notes?: string | null;
                    id?: string;
                    order_id: string;
                    products?: NonNullable<Json>;
                    updated_at?: string | null;
                };
                Update: {
                    client_approved_at?: string | null;
                    created_at?: string | null;
                    created_by?: string | null;
                    general_notes?: string | null;
                    id?: string;
                    order_id?: string;
                    products?: NonNullable<Json>;
                    updated_at?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "order_designs_order_id_fkey";
                        columns: [
                            "order_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            order_dispatch_events: {
                Row: {
                    declared_value: number | null;
                    dispatch_group_id: string | null;
                    dispatched_at: string;
                    id: string;
                    notes: string | null;
                    order_id: string;
                    package_count: number | null;
                    remito_number: string;
                    remittance_pdf_url: string | null;
                };
                ComputedFields: never;
                Insert: {
                    declared_value?: number | null;
                    dispatch_group_id?: string | null;
                    dispatched_at?: string;
                    id?: string;
                    notes?: string | null;
                    order_id: string;
                    package_count?: number | null;
                    remito_number: string;
                    remittance_pdf_url?: string | null;
                };
                Update: {
                    declared_value?: number | null;
                    dispatch_group_id?: string | null;
                    dispatched_at?: string;
                    id?: string;
                    notes?: string | null;
                    order_id?: string;
                    package_count?: number | null;
                    remito_number?: string;
                    remittance_pdf_url?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "order_dispatch_events_order_id_fkey";
                        columns: [
                            "order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            order_items: {
                Row: {
                    created_at: string;
                    description: string;
                    id: string;
                    item_status: Database["public"]["Enums"]["order_flow_status"];
                    order_id: string;
                    product_id: string;
                    quantity: number;
                    sale_order_item_id: string;
                    subtotal: number;
                    unit_price: number;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    description?: string;
                    id?: string;
                    item_status?: Database["public"]["Enums"]["order_flow_status"];
                    order_id: string;
                    product_id: string;
                    quantity?: number;
                    sale_order_item_id: string;
                    subtotal?: number;
                    unit_price?: number;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    description?: string;
                    id?: string;
                    item_status?: Database["public"]["Enums"]["order_flow_status"];
                    order_id?: string;
                    product_id?: string;
                    quantity?: number;
                    sale_order_item_id?: string;
                    subtotal?: number;
                    unit_price?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "order_items_order_id_fkey";
                        columns: [
                            "order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "order_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "order_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "order_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "order_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "order_items_sale_order_item_id_fkey";
                        columns: [
                            "sale_order_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_order_items";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            order_remittance_batches: {
                Row: {
                    created_at: string;
                    created_by: string;
                    dispatch_group_id: string;
                    id: string;
                    idempotency_key: string;
                    organization_id: string;
                    parent_order_id: string;
                    request_fingerprint: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    created_by: string;
                    dispatch_group_id: string;
                    id?: string;
                    idempotency_key: string;
                    organization_id: string;
                    parent_order_id: string;
                    request_fingerprint: string;
                };
                Update: {
                    created_at?: string;
                    created_by?: string;
                    dispatch_group_id?: string;
                    id?: string;
                    idempotency_key?: string;
                    organization_id?: string;
                    parent_order_id?: string;
                    request_fingerprint?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "order_remittance_batches_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "order_remittance_batches_parent_order_id_fkey";
                        columns: [
                            "parent_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            order_remittance_line_sources: {
                Row: {
                    id: string;
                    line_id: string;
                    order_id: string;
                    organization_id: string;
                    quantity: number;
                    quote_item_id: string;
                };
                ComputedFields: never;
                Insert: {
                    id?: string;
                    line_id: string;
                    order_id: string;
                    organization_id: string;
                    quantity: number;
                    quote_item_id: string;
                };
                Update: {
                    id?: string;
                    line_id?: string;
                    order_id?: string;
                    organization_id?: string;
                    quantity?: number;
                    quote_item_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "order_remittance_line_sources_order_id_fkey";
                        columns: [
                            "order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "order_remittance_line_sources_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "order_remittance_line_sources_quote_item_id_fkey";
                        columns: [
                            "quote_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "quote_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "order_remittance_sources_line_org_fk";
                        columns: [
                            "organization_id",
                            "line_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "order_remittance_lines";
                        referencedColumns: [
                            "organization_id",
                            "id"
                        ];
                    }
                ];
            };
            order_remittance_lines: {
                Row: {
                    brand: string | null;
                    discount_percentage: number | null;
                    extras_snapshot: NonNullable<Json>;
                    id: string;
                    line_position: number;
                    organization_id: string;
                    product_id: string | null;
                    product_name: string;
                    product_variant_id: string | null;
                    quantity: number;
                    remittance_id: string;
                    sku: string;
                    subtotal: number;
                    unit_of_measure: Database["public"]["Enums"]["unit_of_measure_type"];
                    unit_price: number;
                    variant_name: string | null;
                    weight_quantity: number | null;
                };
                ComputedFields: never;
                Insert: {
                    brand?: string | null;
                    discount_percentage?: number | null;
                    extras_snapshot?: NonNullable<Json>;
                    id?: string;
                    line_position: number;
                    organization_id: string;
                    product_id?: string | null;
                    product_name: string;
                    product_variant_id?: string | null;
                    quantity: number;
                    remittance_id: string;
                    sku: string;
                    subtotal: number;
                    unit_of_measure: Database["public"]["Enums"]["unit_of_measure_type"];
                    unit_price: number;
                    variant_name?: string | null;
                    weight_quantity?: number | null;
                };
                Update: {
                    brand?: string | null;
                    discount_percentage?: number | null;
                    extras_snapshot?: NonNullable<Json>;
                    id?: string;
                    line_position?: number;
                    organization_id?: string;
                    product_id?: string | null;
                    product_name?: string;
                    product_variant_id?: string | null;
                    quantity?: number;
                    remittance_id?: string;
                    sku?: string;
                    subtotal?: number;
                    unit_of_measure?: Database["public"]["Enums"]["unit_of_measure_type"];
                    unit_price?: number;
                    variant_name?: string | null;
                    weight_quantity?: number | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "order_remittance_lines_document_org_fk";
                        columns: [
                            "organization_id",
                            "remittance_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "order_remittances";
                        referencedColumns: [
                            "organization_id",
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "order_remittance_lines_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "order_remittance_lines_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "order_remittance_lines_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "order_remittance_lines_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "order_remittance_lines_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "order_remittance_lines_product_variant_id_fkey";
                        columns: [
                            "product_variant_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_variants";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            order_remittances: {
                Row: {
                    batch_id: string;
                    created_at: string;
                    currency: string;
                    declared_value: number | null;
                    discount_total: number;
                    document_number: string;
                    document_position: number;
                    header_snapshot: NonNullable<Json>;
                    id: string;
                    issue_date: string;
                    organization_id: string;
                    package_count: number | null;
                    pdf_url: string | null;
                    snapshot_version: number;
                    status: string;
                    subtotal: number;
                    total: number;
                    void_reason: string | null;
                    voided_at: string | null;
                };
                ComputedFields: never;
                Insert: {
                    batch_id: string;
                    created_at?: string;
                    currency: string;
                    declared_value?: number | null;
                    discount_total: number;
                    document_number: string;
                    document_position: number;
                    header_snapshot: NonNullable<Json>;
                    id?: string;
                    issue_date: string;
                    organization_id: string;
                    package_count?: number | null;
                    pdf_url?: string | null;
                    snapshot_version?: number;
                    status?: string;
                    subtotal: number;
                    total: number;
                    void_reason?: string | null;
                    voided_at?: string | null;
                };
                Update: {
                    batch_id?: string;
                    created_at?: string;
                    currency?: string;
                    declared_value?: number | null;
                    discount_total?: number;
                    document_number?: string;
                    document_position?: number;
                    header_snapshot?: NonNullable<Json>;
                    id?: string;
                    issue_date?: string;
                    organization_id?: string;
                    package_count?: number | null;
                    pdf_url?: string | null;
                    snapshot_version?: number;
                    status?: string;
                    subtotal?: number;
                    total?: number;
                    void_reason?: string | null;
                    voided_at?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "order_remittances_batch_org_fk";
                        columns: [
                            "organization_id",
                            "batch_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "order_remittance_batches";
                        referencedColumns: [
                            "organization_id",
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "order_remittances_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            order_status_history: {
                Row: {
                    changed_at: string | null;
                    changed_by: string | null;
                    from_status: Database["public"]["Enums"]["order_flow_status"] | null;
                    id: string;
                    notes: string | null;
                    order_id: string;
                    to_status: Database["public"]["Enums"]["order_flow_status"];
                };
                ComputedFields: never;
                Insert: {
                    changed_at?: string | null;
                    changed_by?: string | null;
                    from_status?: Database["public"]["Enums"]["order_flow_status"] | null;
                    id?: string;
                    notes?: string | null;
                    order_id: string;
                    to_status: Database["public"]["Enums"]["order_flow_status"];
                };
                Update: {
                    changed_at?: string | null;
                    changed_by?: string | null;
                    from_status?: Database["public"]["Enums"]["order_flow_status"] | null;
                    id?: string;
                    notes?: string | null;
                    order_id?: string;
                    to_status?: Database["public"]["Enums"]["order_flow_status"];
                };
                Relationships: [
                    {
                        foreignKeyName: "order_status_history_order_id_fkey";
                        columns: [
                            "order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            orders: {
                Row: {
                    created_at: string | null;
                    created_by: string | null;
                    id: string;
                    observations: string | null;
                    order_number: string;
                    organization_id: string;
                    parent_order_id: string | null;
                    purchase_order_file: string | null;
                    purchase_order_id: string | null;
                    quote_id: string;
                    sales_order_id: string | null;
                    status: Database["public"]["Enums"]["order_flow_status"];
                    tracking_number: string | null;
                    updated_at: string | null;
                    warehouse_id: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string | null;
                    created_by?: string | null;
                    id?: string;
                    observations?: string | null;
                    order_number: string;
                    organization_id: string;
                    parent_order_id?: string | null;
                    purchase_order_file?: string | null;
                    purchase_order_id?: string | null;
                    quote_id: string;
                    sales_order_id?: string | null;
                    status?: Database["public"]["Enums"]["order_flow_status"];
                    tracking_number?: string | null;
                    updated_at?: string | null;
                    warehouse_id: string;
                };
                Update: {
                    created_at?: string | null;
                    created_by?: string | null;
                    id?: string;
                    observations?: string | null;
                    order_number?: string;
                    organization_id?: string;
                    parent_order_id?: string | null;
                    purchase_order_file?: string | null;
                    purchase_order_id?: string | null;
                    quote_id?: string;
                    sales_order_id?: string | null;
                    status?: Database["public"]["Enums"]["order_flow_status"];
                    tracking_number?: string | null;
                    updated_at?: string | null;
                    warehouse_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "orders_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "orders_parent_order_id_fkey";
                        columns: [
                            "parent_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "orders_quote_id_fkey";
                        columns: [
                            "quote_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "quotes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "orders_sales_order_id_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "orders_warehouse_org_fk";
                        columns: [
                            "warehouse_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "warehouses";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            organization_arca_delegations: {
                Row: {
                    automation_trace: Json | null;
                    connected_at: string | null;
                    created_at: string;
                    delegation_accepted_at: string | null;
                    delegation_requested_at: string | null;
                    environment: string;
                    id: string;
                    last_error: string | null;
                    last_tested_at: string | null;
                    operator_cuit_snapshot: string;
                    operator_profile_id: string;
                    organization_id: string;
                    point_of_sale: number;
                    represented_cuit: string;
                    sales_point_profile: string;
                    service: string;
                    status: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    automation_trace?: Json | null;
                    connected_at?: string | null;
                    created_at?: string;
                    delegation_accepted_at?: string | null;
                    delegation_requested_at?: string | null;
                    environment: string;
                    id?: string;
                    last_error?: string | null;
                    last_tested_at?: string | null;
                    operator_cuit_snapshot: string;
                    operator_profile_id: string;
                    organization_id: string;
                    point_of_sale: number;
                    represented_cuit: string;
                    sales_point_profile: string;
                    service?: string;
                    status?: string;
                    updated_at?: string;
                };
                Update: {
                    automation_trace?: Json | null;
                    connected_at?: string | null;
                    created_at?: string;
                    delegation_accepted_at?: string | null;
                    delegation_requested_at?: string | null;
                    environment?: string;
                    id?: string;
                    last_error?: string | null;
                    last_tested_at?: string | null;
                    operator_cuit_snapshot?: string;
                    operator_profile_id?: string;
                    organization_id?: string;
                    point_of_sale?: number;
                    represented_cuit?: string;
                    sales_point_profile?: string;
                    service?: string;
                    status?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "organization_arca_delegations_operator_profile_id_fkey";
                        columns: [
                            "operator_profile_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "arca_operator_profiles";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "organization_arca_delegations_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            organization_arca_settings: {
                Row: {
                    fce_enabled: boolean;
                    fce_cbu: string | null;
                    fce_transfer_option: string | null;
                    cert_encrypted: string | null;
                    cert_expires_at: string | null;
                    created_at: string;
                    delegated_to_cuit: string | null;
                    delegation_accepted_at: string | null;
                    delegation_requested_at: string | null;
                    environment: string;
                    invoice_a_authorization_type: string;
                    issuer_activity_start_date: string | null;
                    issuer_business_name: string | null;
                    issuer_gross_income_number: string | null;
                    issuer_legal_address: string | null;
                    issuer_logo_data_url: string | null;
                    issuer_vat_condition: string | null;
                    key_encrypted: string | null;
                    last_error: string | null;
                    last_tested_at: string | null;
                    mode: string;
                    operator_profile_id: string | null;
                    organization_id: string;
                    point_of_sale: number;
                    status: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    fce_enabled?: boolean;
                    fce_cbu?: string | null;
                    fce_transfer_option?: string | null;
                    cert_encrypted?: string | null;
                    cert_expires_at?: string | null;
                    created_at?: string;
                    delegated_to_cuit?: string | null;
                    delegation_accepted_at?: string | null;
                    delegation_requested_at?: string | null;
                    environment: string;
                    invoice_a_authorization_type?: string;
                    issuer_activity_start_date?: string | null;
                    issuer_business_name?: string | null;
                    issuer_gross_income_number?: string | null;
                    issuer_legal_address?: string | null;
                    issuer_logo_data_url?: string | null;
                    issuer_vat_condition?: string | null;
                    key_encrypted?: string | null;
                    last_error?: string | null;
                    last_tested_at?: string | null;
                    mode?: string;
                    operator_profile_id?: string | null;
                    organization_id: string;
                    point_of_sale: number;
                    status?: string;
                    updated_at?: string;
                };
                Update: {
                    fce_enabled?: boolean;
                    fce_cbu?: string | null;
                    fce_transfer_option?: string | null;
                    cert_encrypted?: string | null;
                    cert_expires_at?: string | null;
                    created_at?: string;
                    delegated_to_cuit?: string | null;
                    delegation_accepted_at?: string | null;
                    delegation_requested_at?: string | null;
                    environment?: string;
                    invoice_a_authorization_type?: string;
                    issuer_activity_start_date?: string | null;
                    issuer_business_name?: string | null;
                    issuer_gross_income_number?: string | null;
                    issuer_legal_address?: string | null;
                    issuer_logo_data_url?: string | null;
                    issuer_vat_condition?: string | null;
                    key_encrypted?: string | null;
                    last_error?: string | null;
                    last_tested_at?: string | null;
                    mode?: string;
                    operator_profile_id?: string | null;
                    organization_id?: string;
                    point_of_sale?: number;
                    status?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "organization_arca_settings_operator_profile_id_fkey";
                        columns: [
                            "operator_profile_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "arca_operator_profiles";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "organization_arca_settings_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            organization_expenses: {
                Row: {
                    amount: number;
                    category_id: string | null;
                    created_at: string;
                    description: string;
                    expense_date: string;
                    id: string;
                    notes: string | null;
                    organization_id: string;
                    payment_method: string | null;
                    reference_number: string | null;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    amount: number;
                    category_id?: string | null;
                    created_at?: string;
                    description: string;
                    expense_date: string;
                    id: string;
                    notes?: string | null;
                    organization_id: string;
                    payment_method?: string | null;
                    reference_number?: string | null;
                    updated_at?: string;
                };
                Update: {
                    amount?: number;
                    category_id?: string | null;
                    created_at?: string;
                    description?: string;
                    expense_date?: string;
                    id?: string;
                    notes?: string | null;
                    organization_id?: string;
                    payment_method?: string | null;
                    reference_number?: string | null;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "organization_expenses_category_id_fkey";
                        columns: [
                            "category_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "expense_categories";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "organization_expenses_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            organization_invitations: {
                Row: {
                    created_at: string;
                    expires_at: string;
                    id: string;
                    invitation_type: Database["public"]["Enums"]["invitation_type"];
                    invited_by_user_id: string;
                    invited_email: string;
                    is_owner: boolean;
                    organization_id: string;
                    role_id: string;
                    token: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    expires_at?: string;
                    id?: string;
                    invitation_type?: Database["public"]["Enums"]["invitation_type"];
                    invited_by_user_id: string;
                    invited_email: string;
                    is_owner?: boolean;
                    organization_id: string;
                    role_id: string;
                    token?: string;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    expires_at?: string;
                    id?: string;
                    invitation_type?: Database["public"]["Enums"]["invitation_type"];
                    invited_by_user_id?: string;
                    invited_email?: string;
                    is_owner?: boolean;
                    organization_id?: string;
                    role_id?: string;
                    token?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "organization_invitations_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "organization_invitations_role_id_fkey";
                        columns: [
                            "role_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "roles";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            organization_members: {
                Row: {
                    base_commission_rate: number | null;
                    created_at: string | null;
                    disabled_at: string | null;
                    disabled_by: string | null;
                    is_active: boolean;
                    is_owner: boolean;
                    organization_id: string;
                    role_id: string;
                    user_id: string;
                };
                ComputedFields: never;
                Insert: {
                    base_commission_rate?: number | null;
                    created_at?: string | null;
                    disabled_at?: string | null;
                    disabled_by?: string | null;
                    is_active?: boolean;
                    is_owner?: boolean;
                    organization_id: string;
                    role_id: string;
                    user_id: string;
                };
                Update: {
                    base_commission_rate?: number | null;
                    created_at?: string | null;
                    disabled_at?: string | null;
                    disabled_by?: string | null;
                    is_active?: boolean;
                    is_owner?: boolean;
                    organization_id?: string;
                    role_id?: string;
                    user_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "organization_members_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "organization_members_role_id_fkey";
                        columns: [
                            "role_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "roles";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            organization_settings: {
                Row: {
                    organization_id: string;
                    settings: NonNullable<Json>;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    organization_id: string;
                    settings?: NonNullable<Json>;
                    updated_at?: string;
                };
                Update: {
                    organization_id?: string;
                    settings?: NonNullable<Json>;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "organization_settings_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            organizations: {
                Row: {
                    accounting_enabled: boolean;
                    commissions_enabled: boolean | null;
                    cot_enabled: boolean;
                    created_at: string | null;
                    credit_note_last_number: number;
                    credit_note_prefix: string;
                    cuit: string | null;
                    disabled_at: string | null;
                    disabled_by: string | null;
                    id: string;
                    is_active: boolean;
                    logo_url: string | null;
                    monthly_report_day_of_week: number | null;
                    monthly_report_enabled: boolean;
                    name: string;
                    orders_last_number: number;
                    pos_enabled: boolean;
                    production_enabled: boolean;
                    remittance_auto_enabled: boolean;
                    remittance_last_number: number;
                    remittance_prefix: string;
                    route_sheets_enabled: boolean;
                    sales_advances_enabled: boolean;
                    slug: string | null;
                    supplier_differentiated_credits: boolean;
                    weekly_report_day_of_week: number | null;
                    weekly_report_enabled: boolean;
                    whatsapp_enabled: boolean;
                    whatsapp_sandbox_enabled: boolean;
                    wholesale_enabled: boolean;
                    whatsapp_audio_enabled: boolean;
                    whatsapp_sandbox_audio_enabled: boolean;
                };
                ComputedFields: never;
                Insert: {
                    accounting_enabled?: boolean;
                    commissions_enabled?: boolean | null;
                    cot_enabled?: boolean;
                    created_at?: string | null;
                    credit_note_last_number?: number;
                    credit_note_prefix?: string;
                    cuit?: string | null;
                    disabled_at?: string | null;
                    disabled_by?: string | null;
                    id?: string;
                    is_active?: boolean;
                    logo_url?: string | null;
                    monthly_report_day_of_week?: number | null;
                    monthly_report_enabled?: boolean;
                    name: string;
                    orders_last_number?: number;
                    pos_enabled?: boolean;
                    production_enabled?: boolean;
                    remittance_auto_enabled?: boolean;
                    remittance_last_number?: number;
                    remittance_prefix?: string;
                    route_sheets_enabled?: boolean;
                    sales_advances_enabled?: boolean;
                    slug?: string | null;
                    supplier_differentiated_credits?: boolean;
                    weekly_report_day_of_week?: number | null;
                    weekly_report_enabled?: boolean;
                    whatsapp_enabled?: boolean;
                    whatsapp_sandbox_enabled?: boolean;
                    wholesale_enabled?: boolean;
                    whatsapp_audio_enabled?: boolean;
                    whatsapp_sandbox_audio_enabled?: boolean;
                };
                Update: {
                    accounting_enabled?: boolean;
                    commissions_enabled?: boolean | null;
                    cot_enabled?: boolean;
                    created_at?: string | null;
                    credit_note_last_number?: number;
                    credit_note_prefix?: string;
                    cuit?: string | null;
                    disabled_at?: string | null;
                    disabled_by?: string | null;
                    id?: string;
                    is_active?: boolean;
                    logo_url?: string | null;
                    monthly_report_day_of_week?: number | null;
                    monthly_report_enabled?: boolean;
                    name?: string;
                    orders_last_number?: number;
                    pos_enabled?: boolean;
                    production_enabled?: boolean;
                    remittance_auto_enabled?: boolean;
                    remittance_last_number?: number;
                    remittance_prefix?: string;
                    route_sheets_enabled?: boolean;
                    sales_advances_enabled?: boolean;
                    slug?: string | null;
                    supplier_differentiated_credits?: boolean;
                    weekly_report_day_of_week?: number | null;
                    weekly_report_enabled?: boolean;
                    whatsapp_enabled?: boolean;
                    whatsapp_sandbox_enabled?: boolean;
                    wholesale_enabled?: boolean;
                    whatsapp_audio_enabled?: boolean;
                    whatsapp_sandbox_audio_enabled?: boolean;
                };
                Relationships: [
                ];
            };
            payable_payments: {
                Row: {
                    account_payable_id: string;
                    accounting_pending: boolean;
                    accounting_informal_entry_id: string | null;
                    accounting_journal_entry_id: string | null;
                    amount: number;
                    amount_ars: number | null;
                    cancelled_at: string | null;
                    cancelled_by: string | null;
                    cancelled_reason: string | null;
                    created_at: string | null;
                    currency: string;
                    exchange_rate: number | null;
                    id: string;
                    invoice_filename: string | null;
                    invoice_pdf_url: string | null;
                    notes: string | null;
                    organization_id: string;
                    payment_date: string;
                    payment_group_id: string | null;
                    payment_method: Database["public"]["Enums"]["payment_method_type"];
                    reference_number: string | null;
                    status: string;
                };
                ComputedFields: never;
                Insert: {
                    account_payable_id: string;
                    accounting_pending?: boolean;
                    accounting_informal_entry_id?: string | null;
                    accounting_journal_entry_id?: string | null;
                    amount: number;
                    amount_ars?: number | null;
                    cancelled_at?: string | null;
                    cancelled_by?: string | null;
                    cancelled_reason?: string | null;
                    created_at?: string | null;
                    currency?: string;
                    exchange_rate?: number | null;
                    id?: string;
                    invoice_filename?: string | null;
                    invoice_pdf_url?: string | null;
                    notes?: string | null;
                    organization_id: string;
                    payment_date?: string;
                    payment_group_id?: string | null;
                    payment_method: Database["public"]["Enums"]["payment_method_type"];
                    reference_number?: string | null;
                    status?: string;
                };
                Update: {
                    account_payable_id?: string;
                    accounting_pending?: boolean;
                    accounting_informal_entry_id?: string | null;
                    accounting_journal_entry_id?: string | null;
                    amount?: number;
                    amount_ars?: number | null;
                    cancelled_at?: string | null;
                    cancelled_by?: string | null;
                    cancelled_reason?: string | null;
                    created_at?: string | null;
                    currency?: string;
                    exchange_rate?: number | null;
                    id?: string;
                    invoice_filename?: string | null;
                    invoice_pdf_url?: string | null;
                    notes?: string | null;
                    organization_id?: string;
                    payment_date?: string;
                    payment_group_id?: string | null;
                    payment_method?: Database["public"]["Enums"]["payment_method_type"];
                    reference_number?: string | null;
                    status?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "payable_payments_ap_fkey";
                        columns: [
                            "account_payable_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "accounts_payable";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            payment_order_invoices: {
                Row: {
                    amount_applied: number;
                    created_at: string;
                    id: string;
                    payment_order_id: string;
                    purchase_order_id: string;
                };
                ComputedFields: never;
                Insert: {
                    amount_applied: number;
                    created_at?: string;
                    id?: string;
                    payment_order_id: string;
                    purchase_order_id: string;
                };
                Update: {
                    amount_applied?: number;
                    created_at?: string;
                    id?: string;
                    payment_order_id?: string;
                    purchase_order_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "payment_order_invoices_payment_order_id_fkey";
                        columns: [
                            "payment_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "payment_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "payment_order_invoices_purchase_order_id_fkey";
                        columns: [
                            "purchase_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "purchase_orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            payment_order_methods: {
                Row: {
                    amount: number;
                    bank_name: string | null;
                    created_at: string;
                    due_date: string | null;
                    id: string;
                    method_type: string;
                    payment_order_id: string;
                    reference: string | null;
                };
                ComputedFields: never;
                Insert: {
                    amount: number;
                    bank_name?: string | null;
                    created_at?: string;
                    due_date?: string | null;
                    id?: string;
                    method_type: string;
                    payment_order_id: string;
                    reference?: string | null;
                };
                Update: {
                    amount?: number;
                    bank_name?: string | null;
                    created_at?: string;
                    due_date?: string | null;
                    id?: string;
                    method_type?: string;
                    payment_order_id?: string;
                    reference?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "payment_order_methods_payment_order_id_fkey";
                        columns: [
                            "payment_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "payment_orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            payment_orders: {
                Row: {
                    created_at: string;
                    created_by: string | null;
                    id: string;
                    notes: string | null;
                    organization_id: string;
                    payment_date: string;
                    payment_number: number;
                    status: string;
                    supplier_id: string;
                    total_amount: number;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    created_by?: string | null;
                    id?: string;
                    notes?: string | null;
                    organization_id: string;
                    payment_date?: string;
                    payment_number?: number;
                    status?: string;
                    supplier_id: string;
                    total_amount: number;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    created_by?: string | null;
                    id?: string;
                    notes?: string | null;
                    organization_id?: string;
                    payment_date?: string;
                    payment_number?: number;
                    status?: string;
                    supplier_id?: string;
                    total_amount?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "payment_orders_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "payment_orders_supplier_id_fkey";
                        columns: [
                            "supplier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "suppliers";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            permissions: {
                Row: {
                    description: string | null;
                    id: string;
                    key: string;
                };
                ComputedFields: never;
                Insert: {
                    description?: string | null;
                    id?: string;
                    key: string;
                };
                Update: {
                    description?: string | null;
                    id?: string;
                    key?: string;
                };
                Relationships: [
                ];
            };
            platform_admins: {
                Row: {
                    user_id: string;
                };
                ComputedFields: never;
                Insert: {
                    user_id: string;
                };
                Update: {
                    user_id?: string;
                };
                Relationships: [
                ];
            };
            pos_payments: {
                Row: {
                    amount: number;
                    card_brand: string | null;
                    created_at: string | null;
                    generated_receivable_id: string | null;
                    id: string;
                    payment_method: Database["public"]["Enums"]["pos_payment_method"];
                    pos_sale_id: string;
                    reference_number: string | null;
                };
                ComputedFields: never;
                Insert: {
                    amount: number;
                    card_brand?: string | null;
                    created_at?: string | null;
                    generated_receivable_id?: string | null;
                    id?: string;
                    payment_method: Database["public"]["Enums"]["pos_payment_method"];
                    pos_sale_id: string;
                    reference_number?: string | null;
                };
                Update: {
                    amount?: number;
                    card_brand?: string | null;
                    created_at?: string | null;
                    generated_receivable_id?: string | null;
                    id?: string;
                    payment_method?: Database["public"]["Enums"]["pos_payment_method"];
                    pos_sale_id?: string;
                    reference_number?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "pos_payments_receivable_fkey";
                        columns: [
                            "generated_receivable_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "accounts_receivable";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_payments_sale_fkey";
                        columns: [
                            "pos_sale_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "pos_sales";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            pos_sale_item_taxes: {
                Row: {
                    base_amount: number;
                    created_at: string;
                    id: string;
                    name: string;
                    organization_id: string;
                    pos_sale_id: string;
                    pos_sale_item_id: string;
                    product_id: string | null;
                    rate: number;
                    source: string;
                    tax_amount: number;
                    tax_code_snapshot: string | null;
                    tax_id: string | null;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    base_amount?: number;
                    created_at?: string;
                    id?: string;
                    name: string;
                    organization_id: string;
                    pos_sale_id: string;
                    pos_sale_item_id: string;
                    product_id?: string | null;
                    rate?: number;
                    source?: string;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                    updated_at?: string;
                };
                Update: {
                    base_amount?: number;
                    created_at?: string;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                    pos_sale_id?: string;
                    pos_sale_item_id?: string;
                    product_id?: string | null;
                    rate?: number;
                    source?: string;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "pos_sale_item_taxes_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sale_item_taxes_pos_sale_id_fkey";
                        columns: [
                            "pos_sale_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "pos_sales";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sale_item_taxes_pos_sale_item_id_fkey";
                        columns: [
                            "pos_sale_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "pos_sale_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sale_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sale_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sale_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sale_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sale_item_taxes_tax_id_fkey";
                        columns: [
                            "tax_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "taxes";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            pos_sale_items: {
                Row: {
                    discount_amount: number | null;
                    id: string;
                    lot_id: string | null;
                    pos_sale_id: string;
                    product_id: string;
                    product_variant_id: string | null;
                    quantity: number;
                    subtotal: number;
                    tax_rate: number | null;
                    unit_price: number;
                };
                ComputedFields: never;
                Insert: {
                    discount_amount?: number | null;
                    id?: string;
                    lot_id?: string | null;
                    pos_sale_id: string;
                    product_id: string;
                    product_variant_id?: string | null;
                    quantity: number;
                    subtotal: number;
                    tax_rate?: number | null;
                    unit_price: number;
                };
                Update: {
                    discount_amount?: number | null;
                    id?: string;
                    lot_id?: string | null;
                    pos_sale_id?: string;
                    product_id?: string;
                    product_variant_id?: string | null;
                    quantity?: number;
                    subtotal?: number;
                    tax_rate?: number | null;
                    unit_price?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "pos_sale_items_lot_fkey";
                        columns: [
                            "lot_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_lots";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sale_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sale_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sale_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sale_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sale_items_product_variant_id_fkey";
                        columns: [
                            "product_variant_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_variants";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sale_items_sale_fkey";
                        columns: [
                            "pos_sale_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "pos_sales";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            pos_sale_taxes: {
                Row: {
                    base_amount: number;
                    created_at: string;
                    id: string;
                    name: string;
                    organization_id: string;
                    pos_sale_id: string;
                    rate: number;
                    tax_amount: number;
                    tax_code_snapshot: string | null;
                    tax_id: string | null;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    base_amount?: number;
                    created_at?: string;
                    id?: string;
                    name: string;
                    organization_id: string;
                    pos_sale_id: string;
                    rate?: number;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                    updated_at?: string;
                };
                Update: {
                    base_amount?: number;
                    created_at?: string;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                    pos_sale_id?: string;
                    rate?: number;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "pos_sale_taxes_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sale_taxes_pos_sale_id_fkey";
                        columns: [
                            "pos_sale_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "pos_sales";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sale_taxes_tax_id_fkey";
                        columns: [
                            "tax_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "taxes";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            pos_sales: {
                Row: {
                    accounting_last_error: string | null;
                    accounting_payment_entry_id: string | null;
                    accounting_payment_event_snapshot: Json | null;
                    accounting_sale_entry_id: string | null;
                    accounting_sale_event_snapshot: Json | null;
                    accounting_status: string;
                    accounting_updated_at: string | null;
                    arca_authorized_at: string | null;
                    arca_last_error: string | null;
                    arca_point_of_sale: number | null;
                    arca_request_json: Json | null;
                    arca_requested_at: string | null;
                    arca_response_json: Json | null;
                    arca_status: string;
                    arca_voucher_number: number | null;
                    arca_voucher_type_code: number | null;
                    cae: string | null;
                    cae_expiration_date: string | null;
                    customer_id: string | null;
                    discount_amount: number | null;
                    id: string;
                    invoice_number: string | null;
                    invoice_type: Database["public"]["Enums"]["invoice_type_enum"];
                    organization_id: string;
                    receipt_number: string | null;
                    sale_date: string | null;
                    session_id: string;
                    status: string | null;
                    subtotal_amount: number;
                    tax_amount: number | null;
                    total_amount: number;
                    user_id: string | null;
                };
                ComputedFields: never;
                Insert: {
                    accounting_last_error?: string | null;
                    accounting_payment_entry_id?: string | null;
                    accounting_payment_event_snapshot?: Json | null;
                    accounting_sale_entry_id?: string | null;
                    accounting_sale_event_snapshot?: Json | null;
                    accounting_status?: string;
                    accounting_updated_at?: string | null;
                    arca_authorized_at?: string | null;
                    arca_last_error?: string | null;
                    arca_point_of_sale?: number | null;
                    arca_request_json?: Json | null;
                    arca_requested_at?: string | null;
                    arca_response_json?: Json | null;
                    arca_status?: string;
                    arca_voucher_number?: number | null;
                    arca_voucher_type_code?: number | null;
                    cae?: string | null;
                    cae_expiration_date?: string | null;
                    customer_id?: string | null;
                    discount_amount?: number | null;
                    id?: string;
                    invoice_number?: string | null;
                    invoice_type?: Database["public"]["Enums"]["invoice_type_enum"];
                    organization_id: string;
                    receipt_number?: string | null;
                    sale_date?: string | null;
                    session_id: string;
                    status?: string | null;
                    subtotal_amount?: number;
                    tax_amount?: number | null;
                    total_amount?: number;
                    user_id?: string | null;
                };
                Update: {
                    accounting_last_error?: string | null;
                    accounting_payment_entry_id?: string | null;
                    accounting_payment_event_snapshot?: Json | null;
                    accounting_sale_entry_id?: string | null;
                    accounting_sale_event_snapshot?: Json | null;
                    accounting_status?: string;
                    accounting_updated_at?: string | null;
                    arca_authorized_at?: string | null;
                    arca_last_error?: string | null;
                    arca_point_of_sale?: number | null;
                    arca_request_json?: Json | null;
                    arca_requested_at?: string | null;
                    arca_response_json?: Json | null;
                    arca_status?: string;
                    arca_voucher_number?: number | null;
                    arca_voucher_type_code?: number | null;
                    cae?: string | null;
                    cae_expiration_date?: string | null;
                    customer_id?: string | null;
                    discount_amount?: number | null;
                    id?: string;
                    invoice_number?: string | null;
                    invoice_type?: Database["public"]["Enums"]["invoice_type_enum"];
                    organization_id?: string;
                    receipt_number?: string | null;
                    sale_date?: string | null;
                    session_id?: string;
                    status?: string | null;
                    subtotal_amount?: number;
                    tax_amount?: number | null;
                    total_amount?: number;
                    user_id?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "pos_sales_customer_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sales_org_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sales_session_fkey";
                        columns: [
                            "session_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "pos_sessions";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            pos_sales_return_items: {
                Row: {
                    created_at: string;
                    discount_amount: number | null;
                    id: string;
                    lot_id: string | null;
                    organization_id: string;
                    pos_sale_id: string;
                    pos_sale_item_id: string;
                    pos_sale_return_id: string;
                    product_id: string;
                    quantity: number;
                    reason: string | null;
                    subtotal: number;
                    tax_rate: number | null;
                    unit_price: number;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    discount_amount?: number | null;
                    id?: string;
                    lot_id?: string | null;
                    organization_id: string;
                    pos_sale_id: string;
                    pos_sale_item_id: string;
                    pos_sale_return_id: string;
                    product_id: string;
                    quantity: number;
                    reason?: string | null;
                    subtotal?: number;
                    tax_rate?: number | null;
                    unit_price?: number;
                };
                Update: {
                    created_at?: string;
                    discount_amount?: number | null;
                    id?: string;
                    lot_id?: string | null;
                    organization_id?: string;
                    pos_sale_id?: string;
                    pos_sale_item_id?: string;
                    pos_sale_return_id?: string;
                    product_id?: string;
                    quantity?: number;
                    reason?: string | null;
                    subtotal?: number;
                    tax_rate?: number | null;
                    unit_price?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "pos_sales_return_items_lot_id_fkey";
                        columns: [
                            "lot_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_lots";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sales_return_items_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sales_return_items_pos_sale_id_fkey";
                        columns: [
                            "pos_sale_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "pos_sales";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sales_return_items_pos_sale_item_id_fkey";
                        columns: [
                            "pos_sale_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "pos_sale_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sales_return_items_pos_sale_return_id_fkey";
                        columns: [
                            "pos_sale_return_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "pos_sales_returns";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sales_return_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sales_return_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sales_return_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sales_return_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    }
                ];
            };
            pos_sales_returns: {
                Row: {
                    created_at: string;
                    created_by: string | null;
                    credit_note_amount: number | null;
                    id: string;
                    organization_id: string;
                    pos_sale_id: string;
                    reason: string | null;
                    refund_amount: number | null;
                    refund_method: string | null;
                    resolution: string;
                    restock: boolean;
                    return_date: string;
                    total_amount: number;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    created_by?: string | null;
                    credit_note_amount?: number | null;
                    id?: string;
                    organization_id: string;
                    pos_sale_id: string;
                    reason?: string | null;
                    refund_amount?: number | null;
                    refund_method?: string | null;
                    resolution: string;
                    restock?: boolean;
                    return_date?: string;
                    total_amount?: number;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    created_by?: string | null;
                    credit_note_amount?: number | null;
                    id?: string;
                    organization_id?: string;
                    pos_sale_id?: string;
                    reason?: string | null;
                    refund_amount?: number | null;
                    refund_method?: string | null;
                    resolution?: string;
                    restock?: boolean;
                    return_date?: string;
                    total_amount?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "pos_sales_returns_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sales_returns_pos_sale_id_fkey";
                        columns: [
                            "pos_sale_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "pos_sales";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            pos_sessions: {
                Row: {
                    cash_sales_amount: number | null;
                    closed_at: string | null;
                    difference_amount: number | null;
                    expected_cash_end: number | null;
                    id: string;
                    notes: string | null;
                    opened_at: string | null;
                    organization_id: string;
                    real_cash_end: number | null;
                    starting_cash: number;
                    status: Database["public"]["Enums"]["pos_session_status"];
                    terminal_id: string;
                    user_id: string;
                    warehouse_id: string | null;
                };
                ComputedFields: never;
                Insert: {
                    cash_sales_amount?: number | null;
                    closed_at?: string | null;
                    difference_amount?: number | null;
                    expected_cash_end?: number | null;
                    id?: string;
                    notes?: string | null;
                    opened_at?: string | null;
                    organization_id: string;
                    real_cash_end?: number | null;
                    starting_cash?: number;
                    status?: Database["public"]["Enums"]["pos_session_status"];
                    terminal_id: string;
                    user_id: string;
                    warehouse_id?: string | null;
                };
                Update: {
                    cash_sales_amount?: number | null;
                    closed_at?: string | null;
                    difference_amount?: number | null;
                    expected_cash_end?: number | null;
                    id?: string;
                    notes?: string | null;
                    opened_at?: string | null;
                    organization_id?: string;
                    real_cash_end?: number | null;
                    starting_cash?: number;
                    status?: Database["public"]["Enums"]["pos_session_status"];
                    terminal_id?: string;
                    user_id?: string;
                    warehouse_id?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "pos_sessions_org_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sessions_terminal_fkey";
                        columns: [
                            "terminal_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "pos_terminals";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_sessions_warehouse_org_fk";
                        columns: [
                            "warehouse_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "warehouses";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            pos_terminals: {
                Row: {
                    cash_register_number: number | null;
                    code: string | null;
                    created_at: string | null;
                    default_price_list_id: string | null;
                    id: string;
                    is_active: boolean | null;
                    mac_address: string | null;
                    name: string;
                    organization_id: string;
                };
                ComputedFields: never;
                Insert: {
                    cash_register_number?: number | null;
                    code?: string | null;
                    created_at?: string | null;
                    default_price_list_id?: string | null;
                    id?: string;
                    is_active?: boolean | null;
                    mac_address?: string | null;
                    name: string;
                    organization_id: string;
                };
                Update: {
                    cash_register_number?: number | null;
                    code?: string | null;
                    created_at?: string | null;
                    default_price_list_id?: string | null;
                    id?: string;
                    is_active?: boolean | null;
                    mac_address?: string | null;
                    name?: string;
                    organization_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "pos_terminals_org_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pos_terminals_price_list_fkey";
                        columns: [
                            "default_price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_price_lists";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            pre_sale_creation_snapshots: {
                Row: {
                    captured_at: string;
                    credit_days: number | null;
                    expiration_date: string | null;
                    items: NonNullable<Json>;
                    organization_id: string;
                    sale_date: string;
                    sales_order_id: string;
                };
                ComputedFields: never;
                Insert: {
                    captured_at?: string;
                    credit_days?: number | null;
                    expiration_date?: string | null;
                    items: NonNullable<Json>;
                    organization_id: string;
                    sale_date: string;
                    sales_order_id: string;
                };
                Update: {
                    captured_at?: string;
                    credit_days?: number | null;
                    expiration_date?: string | null;
                    items?: NonNullable<Json>;
                    organization_id?: string;
                    sale_date?: string;
                    sales_order_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "pre_sale_creation_snapshots_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "pre_sale_creation_snapshots_sales_order_id_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            pre_sale_snapshot_activation: {
                Row: {
                    activated_at: string;
                    id: boolean;
                };
                ComputedFields: never;
                Insert: {
                    activated_at?: string;
                    id?: boolean;
                };
                Update: {
                    activated_at?: string;
                    id?: boolean;
                };
                Relationships: [
                ];
            };
            price_levels: {
                Row: {
                    created_at: string;
                    extra_commission_rate: number;
                    id: string;
                    is_active: boolean;
                    margin: number;
                    name: string;
                    organization_id: string;
                    updated_at: string;
                    valid_from: string | null;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    extra_commission_rate?: number;
                    id?: string;
                    is_active?: boolean;
                    margin?: number;
                    name: string;
                    organization_id: string;
                    updated_at?: string;
                    valid_from?: string | null;
                };
                Update: {
                    created_at?: string;
                    extra_commission_rate?: number;
                    id?: string;
                    is_active?: boolean;
                    margin?: number;
                    name?: string;
                    organization_id?: string;
                    updated_at?: string;
                    valid_from?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "price_levels_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            price_list_items: {
                Row: {
                    cost_price: number;
                    currency: string;
                    discount_1_percentage: number;
                    discount_2_percentage: number;
                    discount_3_percentage: number;
                    discount_4_percentage: number;
                    discount_5_percentage: number;
                    id: string;
                    list_price: number | null;
                    price_list_id: string;
                    product_id: string;
                };
                ComputedFields: never;
                Insert: {
                    cost_price: number;
                    currency?: string;
                    discount_1_percentage?: number;
                    discount_2_percentage?: number;
                    discount_3_percentage?: number;
                    discount_4_percentage?: number;
                    discount_5_percentage?: number;
                    id?: string;
                    list_price?: number | null;
                    price_list_id: string;
                    product_id: string;
                };
                Update: {
                    cost_price?: number;
                    currency?: string;
                    discount_1_percentage?: number;
                    discount_2_percentage?: number;
                    discount_3_percentage?: number;
                    discount_4_percentage?: number;
                    discount_5_percentage?: number;
                    id?: string;
                    list_price?: number | null;
                    price_list_id?: string;
                    product_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "price_list_items_list_fkey";
                        columns: [
                            "price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "price_lists";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "price_list_items_list_fkey";
                        columns: [
                            "price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "price_lists_with_status";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "price_list_items_list_fkey";
                        columns: [
                            "price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "active_price_list_id"
                        ];
                    },
                    {
                        foreignKeyName: "price_list_items_list_fkey";
                        columns: [
                            "price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "active_price_list_id"
                        ];
                    },
                    {
                        foreignKeyName: "price_list_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "price_list_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "price_list_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "price_list_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    }
                ];
            };
            price_lists: {
                Row: {
                    created_at: string | null;
                    created_by: string | null;
                    currency: string;
                    habitual_discount_method: Database["public"]["Enums"]["purchase_discount_method"];
                    id: string;
                    is_active: boolean | null;
                    name: string;
                    notes: string | null;
                    organization_id: string;
                    replaced_by_list_id: string | null;
                    supplier_id: string;
                    updated_at: string | null;
                    valid_from: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string | null;
                    created_by?: string | null;
                    currency?: string;
                    habitual_discount_method?: Database["public"]["Enums"]["purchase_discount_method"];
                    id?: string;
                    is_active?: boolean | null;
                    name: string;
                    notes?: string | null;
                    organization_id: string;
                    replaced_by_list_id?: string | null;
                    supplier_id: string;
                    updated_at?: string | null;
                    valid_from: string;
                };
                Update: {
                    created_at?: string | null;
                    created_by?: string | null;
                    currency?: string;
                    habitual_discount_method?: Database["public"]["Enums"]["purchase_discount_method"];
                    id?: string;
                    is_active?: boolean | null;
                    name?: string;
                    notes?: string | null;
                    organization_id?: string;
                    replaced_by_list_id?: string | null;
                    supplier_id?: string;
                    updated_at?: string | null;
                    valid_from?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "price_lists_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "price_lists_replaced_by_list_id_fkey";
                        columns: [
                            "replaced_by_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "price_lists";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "price_lists_replaced_by_list_id_fkey";
                        columns: [
                            "replaced_by_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "price_lists_with_status";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "price_lists_replaced_by_list_id_fkey";
                        columns: [
                            "replaced_by_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "active_price_list_id"
                        ];
                    },
                    {
                        foreignKeyName: "price_lists_replaced_by_list_id_fkey";
                        columns: [
                            "replaced_by_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "active_price_list_id"
                        ];
                    },
                    {
                        foreignKeyName: "price_lists_supplier_id_fkey";
                        columns: [
                            "supplier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "suppliers";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            product_extras: {
                Row: {
                    cost: number;
                    created_at: string;
                    id: string;
                    is_active: boolean;
                    name: string;
                    organization_id: string;
                    price: number;
                    type: string;
                };
                ComputedFields: never;
                Insert: {
                    cost?: number;
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    name: string;
                    organization_id: string;
                    price?: number;
                    type: string;
                };
                Update: {
                    cost?: number;
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    name?: string;
                    organization_id?: string;
                    price?: number;
                    type?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "product_extras_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            product_lots: {
                Row: {
                    created_at: string | null;
                    expiration_date: string | null;
                    id: string;
                    lot_number: string;
                    organization_id: string;
                    product_id: string;
                    product_variant_id: string | null;
                    quantity_available: number;
                    unit_quantity_available: number | null;
                    updated_at: string | null;
                    warehouse_id: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string | null;
                    expiration_date?: string | null;
                    id?: string;
                    lot_number: string;
                    organization_id: string;
                    product_id: string;
                    product_variant_id?: string | null;
                    quantity_available?: number;
                    unit_quantity_available?: number | null;
                    updated_at?: string | null;
                    warehouse_id: string;
                };
                Update: {
                    created_at?: string | null;
                    expiration_date?: string | null;
                    id?: string;
                    lot_number?: string;
                    organization_id?: string;
                    product_id?: string;
                    product_variant_id?: string | null;
                    quantity_available?: number;
                    unit_quantity_available?: number | null;
                    updated_at?: string | null;
                    warehouse_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "product_lots_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "product_lots_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "product_lots_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "product_lots_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "product_lots_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "product_lots_variant_fk";
                        columns: [
                            "product_variant_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_variants";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "product_lots_warehouse_org_fk";
                        columns: [
                            "warehouse_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "warehouses";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            product_tax_assignments: {
                Row: {
                    created_at: string;
                    id: string;
                    organization_id: string;
                    product_id: string;
                    tax_id: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    id?: string;
                    organization_id: string;
                    product_id: string;
                    tax_id: string;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    id?: string;
                    organization_id?: string;
                    product_id?: string;
                    tax_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "product_tax_assignments_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "product_tax_assignments_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "product_tax_assignments_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "product_tax_assignments_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "product_tax_assignments_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "product_tax_assignments_tax_id_fkey";
                        columns: [
                            "tax_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "taxes";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            product_variants: {
                Row: {
                    color: string;
                    created_at: string | null;
                    id: string;
                    is_active: boolean;
                    lot_id: string | null;
                    organization_id: string;
                    product_id: string;
                    stock: number;
                    talle: string;
                    updated_at: string | null;
                };
                ComputedFields: never;
                Insert: {
                    color: string;
                    created_at?: string | null;
                    id?: string;
                    is_active?: boolean;
                    lot_id?: string | null;
                    organization_id: string;
                    product_id: string;
                    stock?: number;
                    talle: string;
                    updated_at?: string | null;
                };
                Update: {
                    color?: string;
                    created_at?: string | null;
                    id?: string;
                    is_active?: boolean;
                    lot_id?: string | null;
                    organization_id?: string;
                    product_id?: string;
                    stock?: number;
                    talle?: string;
                    updated_at?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "product_variants_lot_id_fkey";
                        columns: [
                            "lot_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_lots";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "product_variants_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "product_variants_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "product_variants_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "product_variants_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "product_variants_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    }
                ];
            };
            product_presentations: {
                Row: { id: string; organization_id: string; code: string; name: string };
                Insert: { id?: string; organization_id: string; code: string; name: string };
                Update: { id?: string; organization_id?: string; code?: string; name?: string };
                Relationships: [];
            };
            product_suppliers: {
                Row: { id: string; organization_id: string; product_id: string; supplier_id: string; supplier_product_code: string };
                Insert: { id?: string; organization_id: string; product_id: string; supplier_id: string; supplier_product_code: string };
                Update: { id?: string; organization_id?: string; product_id?: string; supplier_id?: string; supplier_product_code?: string };
                Relationships: [];
            };
            products: {
                Row: {
                    is_alcoholic: boolean | null;
                    is_mobile_enabled: boolean | null;
                    box_barcode: string | null;
                    box_presentation_id: string | null;
                    unit_presentation_id: string | null;
                    content_unit: Database["public"]["Enums"]["product_content_unit"] | null;
                    content_per_unit: number | null;
                    content_per_box: number | null;
                    weight_per_box: number | null;
                    original_created_at: string | null;
                    accounting_account_code: string | null;
                    accounting_account_name: string | null;
                    barcode: string | null;
                    boxes_per_pallet: number | null;
                    brand: string | null;
                    can_buy: boolean;
                    can_produce: boolean;
                    can_sell: boolean;
                    category_id: string | null;
                    cot_nomenclator_code: string | null;
                    cot_unit_code: number | null;
                    created_at: string | null;
                    description: string | null;
                    has_variants: boolean;
                    id: string;
                    image_url: string | null;
                    is_active: boolean | null;
                    min_stock: number | null;
                    name: string;
                    organization_id: string;
                    parent_id: string | null;
                    profit_margin: number | null;
                    sale_price: number | null;
                    sanitary_registration: string | null;
                    sku: string;
                    supplier_id: string | null;
                    tracks_stock_units: boolean | null;
                    unit_of_measure: Database["public"]["Enums"]["unit_of_measure_type"];
                    units_per_box: number | null;
                    updated_at: string | null;
                    variant_attributes: Json | null;
                    weight_per_unit: number | null;
                };
                ComputedFields: never;
                Insert: {
                    is_alcoholic?: boolean | null;
                    is_mobile_enabled?: boolean | null;
                    box_barcode?: string | null;
                    box_presentation_id?: string | null;
                    unit_presentation_id?: string | null;
                    content_unit?: Database["public"]["Enums"]["product_content_unit"] | null;
                    content_per_unit?: number | null;
                    content_per_box?: number | null;
                    weight_per_box?: number | null;
                    original_created_at?: string | null;
                    accounting_account_code?: string | null;
                    accounting_account_name?: string | null;
                    barcode?: string | null;
                    boxes_per_pallet?: number | null;
                    brand?: string | null;
                    can_buy?: boolean;
                    can_produce?: boolean;
                    can_sell?: boolean;
                    category_id?: string | null;
                    cot_nomenclator_code?: string | null;
                    cot_unit_code?: number | null;
                    created_at?: string | null;
                    description?: string | null;
                    has_variants?: boolean;
                    id?: string;
                    image_url?: string | null;
                    is_active?: boolean | null;
                    min_stock?: number | null;
                    name: string;
                    organization_id: string;
                    parent_id?: string | null;
                    profit_margin?: number | null;
                    sale_price?: number | null;
                    sanitary_registration?: string | null;
                    sku: string;
                    supplier_id?: string | null;
                    tracks_stock_units?: boolean | null;
                    unit_of_measure?: Database["public"]["Enums"]["unit_of_measure_type"];
                    units_per_box?: number | null;
                    updated_at?: string | null;
                    variant_attributes?: Json | null;
                    weight_per_unit?: number | null;
                };
                Update: {
                    is_alcoholic?: boolean | null;
                    is_mobile_enabled?: boolean | null;
                    box_barcode?: string | null;
                    box_presentation_id?: string | null;
                    unit_presentation_id?: string | null;
                    content_unit?: Database["public"]["Enums"]["product_content_unit"] | null;
                    content_per_unit?: number | null;
                    content_per_box?: number | null;
                    weight_per_box?: number | null;
                    original_created_at?: string | null;
                    accounting_account_code?: string | null;
                    accounting_account_name?: string | null;
                    barcode?: string | null;
                    boxes_per_pallet?: number | null;
                    brand?: string | null;
                    can_buy?: boolean;
                    can_produce?: boolean;
                    can_sell?: boolean;
                    category_id?: string | null;
                    cot_nomenclator_code?: string | null;
                    cot_unit_code?: number | null;
                    created_at?: string | null;
                    description?: string | null;
                    has_variants?: boolean;
                    id?: string;
                    image_url?: string | null;
                    is_active?: boolean | null;
                    min_stock?: number | null;
                    name?: string;
                    organization_id?: string;
                    parent_id?: string | null;
                    profit_margin?: number | null;
                    sale_price?: number | null;
                    sanitary_registration?: string | null;
                    sku?: string;
                    supplier_id?: string | null;
                    tracks_stock_units?: boolean | null;
                    unit_of_measure?: Database["public"]["Enums"]["unit_of_measure_type"];
                    units_per_box?: number | null;
                    updated_at?: string | null;
                    variant_attributes?: Json | null;
                    weight_per_unit?: number | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "products_category_id_fkey";
                        columns: [
                            "category_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "categories";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "products_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "products_parent_id_fkey";
                        columns: [
                            "parent_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "products_parent_id_fkey";
                        columns: [
                            "parent_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "products_parent_id_fkey";
                        columns: [
                            "parent_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "products_parent_id_fkey";
                        columns: [
                            "parent_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "products_supplier_id_fkey";
                        columns: [
                            "supplier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "suppliers";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            purchase_order_invoice_currencies: {
                Row: {
                    created_at: string;
                    currency: string;
                    first_invoice_id: string;
                    organization_id: string;
                    purchase_order_id: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    currency: string;
                    first_invoice_id: string;
                    organization_id: string;
                    purchase_order_id: string;
                };
                Update: {
                    created_at?: string;
                    currency?: string;
                    first_invoice_id?: string;
                    organization_id?: string;
                    purchase_order_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "purchase_order_invoice_currencies_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_order_invoice_currencies_purchase_order_id_fkey";
                        columns: [
                            "purchase_order_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "purchase_orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            purchase_order_item_taxes: {
                Row: {
                    base_amount: number;
                    created_at: string;
                    id: string;
                    name: string;
                    organization_id: string;
                    product_id: string | null;
                    purchase_order_id: string;
                    purchase_order_item_id: string;
                    rate: number;
                    source: string;
                    tax_amount: number;
                    tax_code_snapshot: string | null;
                    tax_id: string | null;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    base_amount?: number;
                    created_at?: string;
                    id?: string;
                    name: string;
                    organization_id: string;
                    product_id?: string | null;
                    purchase_order_id: string;
                    purchase_order_item_id: string;
                    rate?: number;
                    source?: string;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                    updated_at?: string;
                };
                Update: {
                    base_amount?: number;
                    created_at?: string;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                    product_id?: string | null;
                    purchase_order_id?: string;
                    purchase_order_item_id?: string;
                    rate?: number;
                    source?: string;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "purchase_order_item_taxes_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_order_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_order_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_order_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_order_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_order_item_taxes_purchase_order_id_fkey";
                        columns: [
                            "purchase_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "purchase_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_order_item_taxes_purchase_order_item_id_fkey";
                        columns: [
                            "purchase_order_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "purchase_order_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_order_item_taxes_tax_id_fkey";
                        columns: [
                            "tax_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "taxes";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            purchase_order_items: {
                Row: {
                    created_at: string | null;
                    discount_1_percentage: number;
                    discount_2_percentage: number;
                    discount_3_percentage: number;
                    discount_4_percentage: number;
                    discount_5_percentage: number;
                    discount_amount: number | null;
                    discount_percentage: number;
                    discount_precentage: number | null;
                    habitual_discount_method: Database["public"]["Enums"]["purchase_discount_method"];
                    id: string;
                    list_unit_cost: number | null;
                    organization_id: string;
                    post_invoice_discounts_include_taxes: boolean;
                    post_invoice_goods_discount_percentage: number;
                    post_invoice_prompt_payment_discount_percentage: number;
                    post_invoice_volume_discount_percentage: number;
                    product_id: string;
                    purchase_order_id: string;
                    quantity: number;
                    subtotal: number;
                    tax_override: Json | null;
                    unit_cost: number;
                    unit_quantity: number | null;
                    variant_stocks: Json | null;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string | null;
                    discount_1_percentage?: number;
                    discount_2_percentage?: number;
                    discount_3_percentage?: number;
                    discount_4_percentage?: number;
                    discount_5_percentage?: number;
                    discount_amount?: number | null;
                    discount_percentage?: number;
                    discount_precentage?: number | null;
                    habitual_discount_method?: Database["public"]["Enums"]["purchase_discount_method"];
                    id?: string;
                    list_unit_cost?: number | null;
                    organization_id: string;
                    post_invoice_discounts_include_taxes?: boolean;
                    post_invoice_goods_discount_percentage?: number;
                    post_invoice_prompt_payment_discount_percentage?: number;
                    post_invoice_volume_discount_percentage?: number;
                    product_id: string;
                    purchase_order_id: string;
                    quantity: number;
                    subtotal?: number;
                    tax_override?: Json | null;
                    unit_cost?: number;
                    unit_quantity?: number | null;
                    variant_stocks?: Json | null;
                };
                Update: {
                    created_at?: string | null;
                    discount_1_percentage?: number;
                    discount_2_percentage?: number;
                    discount_3_percentage?: number;
                    discount_4_percentage?: number;
                    discount_5_percentage?: number;
                    discount_amount?: number | null;
                    discount_percentage?: number;
                    discount_precentage?: number | null;
                    habitual_discount_method?: Database["public"]["Enums"]["purchase_discount_method"];
                    id?: string;
                    list_unit_cost?: number | null;
                    organization_id?: string;
                    post_invoice_discounts_include_taxes?: boolean;
                    post_invoice_goods_discount_percentage?: number;
                    post_invoice_prompt_payment_discount_percentage?: number;
                    post_invoice_volume_discount_percentage?: number;
                    product_id?: string;
                    purchase_order_id?: string;
                    quantity?: number;
                    subtotal?: number;
                    tax_override?: Json | null;
                    unit_cost?: number;
                    unit_quantity?: number | null;
                    variant_stocks?: Json | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "purchase_order_items_order_fkey";
                        columns: [
                            "purchase_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "purchase_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_order_items_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_order_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_order_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_order_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_order_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    }
                ];
            };
            purchase_order_taxes: {
                Row: {
                    base_amount: number;
                    created_at: string | null;
                    id: string;
                    name: string;
                    organization_id: string;
                    purchase_order_id: string;
                    rate: number;
                    tax_amount: number;
                    tax_code_snapshot: string | null;
                    tax_id: string | null;
                };
                ComputedFields: never;
                Insert: {
                    base_amount: number;
                    created_at?: string | null;
                    id?: string;
                    name: string;
                    organization_id: string;
                    purchase_order_id: string;
                    rate: number;
                    tax_amount: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                };
                Update: {
                    base_amount?: number;
                    created_at?: string | null;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                    purchase_order_id?: string;
                    rate?: number;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "purchase_order_taxes_order_fkey";
                        columns: [
                            "purchase_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "purchase_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_order_taxes_org_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_order_taxes_tax_fkey";
                        columns: [
                            "tax_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "taxes";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            purchase_orders: {
                Row: {
                    accounting_informal_entry_id: string | null;
                    accounting_journal_entry_id: string | null;
                    cancelled_at: string | null;
                    created_at: string | null;
                    created_by: string | null;
                    currency: string;
                    delivery_date: string | null;
                    expiration_date: string | null;
                    fallback_taxes: NonNullable<Json>;
                    global_discount_amount: number | null;
                    global_discount_percentage: number | null;
                    id: string;
                    in_transit_at: string | null;
                    logistics: string | null;
                    organization_id: string;
                    payable_origin: string;
                    purchase_date: string;
                    purchase_number: number | null;
                    received_at: string | null;
                    remittance_number: string | null;
                    status: Database["public"]["Enums"]["purchase_order_status"];
                    subtotal_amount: number | null;
                    supplier_id: string | null;
                    tax_amount: number | null;
                    tax_snapshot_initialized: boolean;
                    total_amount: number;
                    updated_at: string | null;
                };
                ComputedFields: never;
                Insert: {
                    accounting_informal_entry_id?: string | null;
                    accounting_journal_entry_id?: string | null;
                    cancelled_at?: string | null;
                    created_at?: string | null;
                    created_by?: string | null;
                    currency?: string;
                    delivery_date?: string | null;
                    expiration_date?: string | null;
                    fallback_taxes?: NonNullable<Json>;
                    global_discount_amount?: number | null;
                    global_discount_percentage?: number | null;
                    id?: string;
                    in_transit_at?: string | null;
                    logistics?: string | null;
                    organization_id: string;
                    payable_origin?: string;
                    purchase_date?: string;
                    purchase_number?: number | null;
                    received_at?: string | null;
                    remittance_number?: string | null;
                    status?: Database["public"]["Enums"]["purchase_order_status"];
                    subtotal_amount?: number | null;
                    supplier_id?: string | null;
                    tax_amount?: number | null;
                    tax_snapshot_initialized?: boolean;
                    total_amount?: number;
                    updated_at?: string | null;
                };
                Update: {
                    accounting_informal_entry_id?: string | null;
                    accounting_journal_entry_id?: string | null;
                    cancelled_at?: string | null;
                    created_at?: string | null;
                    created_by?: string | null;
                    currency?: string;
                    delivery_date?: string | null;
                    expiration_date?: string | null;
                    fallback_taxes?: NonNullable<Json>;
                    global_discount_amount?: number | null;
                    global_discount_percentage?: number | null;
                    id?: string;
                    in_transit_at?: string | null;
                    logistics?: string | null;
                    organization_id?: string;
                    payable_origin?: string;
                    purchase_date?: string;
                    purchase_number?: number | null;
                    received_at?: string | null;
                    remittance_number?: string | null;
                    status?: Database["public"]["Enums"]["purchase_order_status"];
                    subtotal_amount?: number | null;
                    supplier_id?: string | null;
                    tax_amount?: number | null;
                    tax_snapshot_initialized?: boolean;
                    total_amount?: number;
                    updated_at?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "purchase_orders_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_orders_supplier_id_fkey";
                        columns: [
                            "supplier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "suppliers";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            purchase_receipt_items: {
                Row: {
                    id: string;
                    is_extra: boolean;
                    lots: NonNullable<Json>;
                    organization_id: string;
                    product_id: string;
                    purchase_order_id: string;
                    purchase_order_item_id: string;
                    quantity: number;
                    receipt_id: string;
                    unit_cost: number;
                    unit_quantity: number;
                    variant_stocks: NonNullable<Json>;
                };
                ComputedFields: never;
                Insert: {
                    id?: string;
                    is_extra?: boolean;
                    lots?: NonNullable<Json>;
                    organization_id: string;
                    product_id: string;
                    purchase_order_id: string;
                    purchase_order_item_id: string;
                    quantity: number;
                    receipt_id: string;
                    unit_cost: number;
                    unit_quantity?: number;
                    variant_stocks?: NonNullable<Json>;
                };
                Update: {
                    id?: string;
                    is_extra?: boolean;
                    lots?: NonNullable<Json>;
                    organization_id?: string;
                    product_id?: string;
                    purchase_order_id?: string;
                    purchase_order_item_id?: string;
                    quantity?: number;
                    receipt_id?: string;
                    unit_cost?: number;
                    unit_quantity?: number;
                    variant_stocks?: NonNullable<Json>;
                };
                Relationships: [
                    {
                        foreignKeyName: "purchase_receipt_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_receipt_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_receipt_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_receipt_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_receipt_items_receipt_id_organization_id_purchase_fkey";
                        columns: [
                            "receipt_id",
                            "organization_id",
                            "purchase_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "purchase_receipts";
                        referencedColumns: [
                            "id",
                            "organization_id",
                            "purchase_order_id"
                        ];
                    }
                ];
            };
            purchase_receipt_ordered_items: {
                Row: {
                    id: string;
                    organization_id: string;
                    product_id: string;
                    purchase_order_id: string;
                    quantity: number;
                    unit_quantity: number | null;
                    variant_stocks: NonNullable<Json>;
                };
                ComputedFields: never;
                Insert: {
                    id: string;
                    organization_id: string;
                    product_id: string;
                    purchase_order_id: string;
                    quantity: number;
                    unit_quantity?: number | null;
                    variant_stocks?: NonNullable<Json>;
                };
                Update: {
                    id?: string;
                    organization_id?: string;
                    product_id?: string;
                    purchase_order_id?: string;
                    quantity?: number;
                    unit_quantity?: number | null;
                    variant_stocks?: NonNullable<Json>;
                };
                Relationships: [
                    {
                        foreignKeyName: "purchase_receipt_ordered_items_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_receipt_ordered_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_receipt_ordered_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_receipt_ordered_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_receipt_ordered_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_receipt_ordered_items_purchase_order_id_fkey";
                        columns: [
                            "purchase_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "purchase_orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            purchase_receipts: {
                Row: {
                    close_purchase: boolean;
                    created_by: string | null;
                    finalized_at: string | null;
                    id: string;
                    order_released_at: string | null;
                    organization_id: string;
                    purchase_order_id: string;
                    ready_order_id: string | null;
                    received_at: string;
                    request_fingerprint: string | null;
                    warehouse_id: string | null;
                };
                ComputedFields: never;
                Insert: {
                    close_purchase?: boolean;
                    created_by?: string | null;
                    finalized_at?: string | null;
                    id: string;
                    order_released_at?: string | null;
                    organization_id: string;
                    purchase_order_id: string;
                    ready_order_id?: string | null;
                    received_at?: string;
                    request_fingerprint?: string | null;
                    warehouse_id?: string | null;
                };
                Update: {
                    close_purchase?: boolean;
                    created_by?: string | null;
                    finalized_at?: string | null;
                    id?: string;
                    order_released_at?: string | null;
                    organization_id?: string;
                    purchase_order_id?: string;
                    ready_order_id?: string | null;
                    received_at?: string;
                    request_fingerprint?: string | null;
                    warehouse_id?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "purchase_receipts_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_receipts_purchase_order_id_fkey";
                        columns: [
                            "purchase_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "purchase_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_receipts_ready_order_id_fkey";
                        columns: [
                            "ready_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_receipts_warehouse_org_fk";
                        columns: [
                            "warehouse_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "warehouses";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            purchase_target_credits: {
                Row: {
                    created_at: string;
                    created_by: string | null;
                    credit_amount: number;
                    credit_note_id: string | null;
                    customer_id: string;
                    eligible_sales_total: number;
                    id: string;
                    organization_id: string;
                    purchase_target_id: string;
                    selected_sales_order_ids: string[];
                    status: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    created_by?: string | null;
                    credit_amount?: number;
                    credit_note_id?: string | null;
                    customer_id: string;
                    eligible_sales_total?: number;
                    id?: string;
                    organization_id: string;
                    purchase_target_id: string;
                    selected_sales_order_ids?: string[];
                    status?: string;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    created_by?: string | null;
                    credit_amount?: number;
                    credit_note_id?: string | null;
                    customer_id?: string;
                    eligible_sales_total?: number;
                    id?: string;
                    organization_id?: string;
                    purchase_target_id?: string;
                    selected_sales_order_ids?: string[];
                    status?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "purchase_target_credits_credit_note_id_fkey";
                        columns: [
                            "credit_note_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "credit_notes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_target_credits_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_target_credits_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_target_credits_purchase_target_id_fkey";
                        columns: [
                            "purchase_target_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "purchase_targets";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            purchase_targets: {
                Row: {
                    benefit_type: string;
                    benefit_value: number;
                    created_at: string;
                    created_by: string | null;
                    customer_id: string;
                    id: string;
                    organization_id: string;
                    period_end: string;
                    period_start: string;
                    status: string;
                    threshold_amount: number;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    benefit_type: string;
                    benefit_value?: number;
                    created_at?: string;
                    created_by?: string | null;
                    customer_id: string;
                    id?: string;
                    organization_id: string;
                    period_end: string;
                    period_start: string;
                    status?: string;
                    threshold_amount?: number;
                    updated_at?: string;
                };
                Update: {
                    benefit_type?: string;
                    benefit_value?: number;
                    created_at?: string;
                    created_by?: string | null;
                    customer_id?: string;
                    id?: string;
                    organization_id?: string;
                    period_end?: string;
                    period_start?: string;
                    status?: string;
                    threshold_amount?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "purchase_targets_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "purchase_targets_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            push_subscriptions: {
                Row: {
                    created_at: string | null;
                    endpoint: string;
                    id: string;
                    keys: NonNullable<Json>;
                    organization_slug: string;
                    updated_at: string | null;
                    user_id: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string | null;
                    endpoint: string;
                    id?: string;
                    keys: NonNullable<Json>;
                    organization_slug: string;
                    updated_at?: string | null;
                    user_id: string;
                };
                Update: {
                    created_at?: string | null;
                    endpoint?: string;
                    id?: string;
                    keys?: NonNullable<Json>;
                    organization_slug?: string;
                    updated_at?: string | null;
                    user_id?: string;
                };
                Relationships: [
                ];
            };
            quote_item_extras: {
                Row: {
                    created_at: string | null;
                    description: string;
                    id: string;
                    price: number;
                    quote_item_id: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string | null;
                    description: string;
                    id?: string;
                    price?: number;
                    quote_item_id: string;
                };
                Update: {
                    created_at?: string | null;
                    description?: string;
                    id?: string;
                    price?: number;
                    quote_item_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "quote_item_extras_quote_item_id_fkey";
                        columns: [
                            "quote_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "quote_items";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            quote_item_taxes: {
                Row: {
                    base_amount: number;
                    created_at: string;
                    id: string;
                    name: string;
                    organization_id: string;
                    product_id: string | null;
                    quote_id: string;
                    quote_item_id: string;
                    rate: number;
                    source: string;
                    tax_amount: number;
                    tax_code_snapshot: string | null;
                    tax_id: string | null;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    base_amount?: number;
                    created_at?: string;
                    id?: string;
                    name: string;
                    organization_id: string;
                    product_id?: string | null;
                    quote_id: string;
                    quote_item_id: string;
                    rate?: number;
                    source?: string;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                    updated_at?: string;
                };
                Update: {
                    base_amount?: number;
                    created_at?: string;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                    product_id?: string | null;
                    quote_id?: string;
                    quote_item_id?: string;
                    rate?: number;
                    source?: string;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "quote_item_taxes_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quote_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quote_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quote_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quote_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "quote_item_taxes_quote_id_fkey";
                        columns: [
                            "quote_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "quotes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quote_item_taxes_quote_item_id_fkey";
                        columns: [
                            "quote_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "quote_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quote_item_taxes_tax_id_fkey";
                        columns: [
                            "tax_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "taxes";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            quote_items: {
                Row: {
                    assigned_order_id: string | null;
                    created_at: string | null;
                    currency: string;
                    description: string | null;
                    discount_amount: number | null;
                    discount_percentage: number | null;
                    id: string;
                    parent_quote_item_id: string | null;
                    product_id: string | null;
                    product_variant_id: string | null;
                    quantity: number;
                    quote_id: string;
                    subtotal: number;
                    unit_price: number;
                };
                ComputedFields: never;
                Insert: {
                    assigned_order_id?: string | null;
                    created_at?: string | null;
                    currency?: string;
                    description?: string | null;
                    discount_amount?: number | null;
                    discount_percentage?: number | null;
                    id?: string;
                    parent_quote_item_id?: string | null;
                    product_id?: string | null;
                    product_variant_id?: string | null;
                    quantity?: number;
                    quote_id: string;
                    subtotal?: number;
                    unit_price?: number;
                };
                Update: {
                    assigned_order_id?: string | null;
                    created_at?: string | null;
                    currency?: string;
                    description?: string | null;
                    discount_amount?: number | null;
                    discount_percentage?: number | null;
                    id?: string;
                    parent_quote_item_id?: string | null;
                    product_id?: string | null;
                    product_variant_id?: string | null;
                    quantity?: number;
                    quote_id?: string;
                    subtotal?: number;
                    unit_price?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "quote_items_assigned_order_id_fkey";
                        columns: [
                            "assigned_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quote_items_parent_quote_item_id_fkey";
                        columns: [
                            "parent_quote_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "quote_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quote_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quote_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quote_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quote_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "quote_items_product_variant_id_fkey";
                        columns: [
                            "product_variant_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_variants";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quote_items_quote_id_fkey";
                        columns: [
                            "quote_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "quotes";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            quote_taxes: {
                Row: {
                    base_amount: number;
                    created_at: string;
                    id: string;
                    name: string;
                    organization_id: string;
                    quote_id: string;
                    rate: number;
                    tax_amount: number;
                    tax_code_snapshot: string | null;
                    tax_id: string | null;
                };
                ComputedFields: never;
                Insert: {
                    base_amount?: number;
                    created_at?: string;
                    id?: string;
                    name: string;
                    organization_id: string;
                    quote_id: string;
                    rate?: number;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                };
                Update: {
                    base_amount?: number;
                    created_at?: string;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                    quote_id?: string;
                    rate?: number;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "quote_taxes_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quote_taxes_quote_id_fkey";
                        columns: [
                            "quote_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "quotes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quote_taxes_tax_id_fkey";
                        columns: [
                            "tax_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "taxes";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            quotes: {
                Row: {
                    advance_payment: boolean | null;
                    advance_payment_percentage: number | null;
                    created_at: string | null;
                    created_by: string | null;
                    currency: string;
                    customer_id: string;
                    design_file_url: string | null;
                    exchange_rate: number | null;
                    global_discount_amount: number | null;
                    global_discount_percentage: number | null;
                    id: string;
                    invoice_type: string | null;
                    is_vat_exempt: boolean;
                    observations: string | null;
                    organization_id: string;
                    parent_quote_id: string | null;
                    payment_condition: string | null;
                    price_level_id: string | null;
                    purchase_order_file: string | null;
                    sales_price_list_id: string | null;
                    status: Database["public"]["Enums"]["quote_status"];
                    sub_total: number | null;
                    target_margin_list_id: string | null;
                    total_amount: number;
                    total_tax_amount: number | null;
                    updated_at: string | null;
                    warehouse_id: string;
                };
                ComputedFields: never;
                Insert: {
                    advance_payment?: boolean | null;
                    advance_payment_percentage?: number | null;
                    created_at?: string | null;
                    created_by?: string | null;
                    currency?: string;
                    customer_id: string;
                    design_file_url?: string | null;
                    exchange_rate?: number | null;
                    global_discount_amount?: number | null;
                    global_discount_percentage?: number | null;
                    id?: string;
                    invoice_type?: string | null;
                    is_vat_exempt?: boolean;
                    observations?: string | null;
                    organization_id: string;
                    parent_quote_id?: string | null;
                    payment_condition?: string | null;
                    price_level_id?: string | null;
                    purchase_order_file?: string | null;
                    sales_price_list_id?: string | null;
                    status?: Database["public"]["Enums"]["quote_status"];
                    sub_total?: number | null;
                    target_margin_list_id?: string | null;
                    total_amount?: number;
                    total_tax_amount?: number | null;
                    updated_at?: string | null;
                    warehouse_id: string;
                };
                Update: {
                    advance_payment?: boolean | null;
                    advance_payment_percentage?: number | null;
                    created_at?: string | null;
                    created_by?: string | null;
                    currency?: string;
                    customer_id?: string;
                    design_file_url?: string | null;
                    exchange_rate?: number | null;
                    global_discount_amount?: number | null;
                    global_discount_percentage?: number | null;
                    id?: string;
                    invoice_type?: string | null;
                    is_vat_exempt?: boolean;
                    observations?: string | null;
                    organization_id?: string;
                    parent_quote_id?: string | null;
                    payment_condition?: string | null;
                    price_level_id?: string | null;
                    purchase_order_file?: string | null;
                    sales_price_list_id?: string | null;
                    status?: Database["public"]["Enums"]["quote_status"];
                    sub_total?: number | null;
                    target_margin_list_id?: string | null;
                    total_amount?: number;
                    total_tax_amount?: number | null;
                    updated_at?: string | null;
                    warehouse_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "quotes_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quotes_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quotes_parent_quote_id_fkey";
                        columns: [
                            "parent_quote_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "quotes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quotes_price_level_id_fkey";
                        columns: [
                            "price_level_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "price_levels";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quotes_sales_price_list_id_fkey";
                        columns: [
                            "sales_price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_price_lists";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quotes_target_margin_list_id_fkey";
                        columns: [
                            "target_margin_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_price_lists";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "quotes_warehouse_org_fk";
                        columns: [
                            "warehouse_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "warehouses";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            receipt_numbering: {
                Row: {
                    next_number: number;
                    organization_id: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    next_number?: number;
                    organization_id: string;
                    updated_at?: string;
                };
                Update: {
                    next_number?: number;
                    organization_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "receipt_numbering_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            receivable_payments: {
                Row: {
                    account_receivable_id: string;
                    accounting_pending: boolean;
                    accounting_informal_entry_id: string | null;
                    accounting_journal_entry_id: string | null;
                    amount: number;
                    amount_ars: number | null;
                    cancelled_at: string | null;
                    cancelled_by: string | null;
                    cancelled_reason: string | null;
                    created_at: string | null;
                    created_by: string | null;
                    currency: string;
                    exchange_rate: number | null;
                    id: string;
                    notes: string | null;
                    organization_id: string;
                    payment_date: string;
                    payment_group_id: string | null;
                    payment_method: Database["public"]["Enums"]["payment_method_type"];
                    receipt_number: string | null;
                    receipt_pdf_url: string | null;
                    reference_number: string | null;
                    status: string;
                    withholdings: Json;
                    withholding_total: number;
                };
                ComputedFields: never;
                Insert: {
                    account_receivable_id: string;
                    accounting_pending?: boolean;
                    accounting_informal_entry_id?: string | null;
                    accounting_journal_entry_id?: string | null;
                    amount: number;
                    amount_ars?: number | null;
                    cancelled_at?: string | null;
                    cancelled_by?: string | null;
                    cancelled_reason?: string | null;
                    created_at?: string | null;
                    created_by?: string | null;
                    currency?: string;
                    exchange_rate?: number | null;
                    id?: string;
                    notes?: string | null;
                    organization_id: string;
                    payment_date?: string;
                    payment_group_id?: string | null;
                    payment_method: Database["public"]["Enums"]["payment_method_type"];
                    receipt_number?: string | null;
                    receipt_pdf_url?: string | null;
                    reference_number?: string | null;
                    status?: string;
                    withholdings?: Json;
                    withholding_total?: number;
                };
                Update: {
                    account_receivable_id?: string;
                    accounting_pending?: boolean;
                    accounting_informal_entry_id?: string | null;
                    accounting_journal_entry_id?: string | null;
                    amount?: number;
                    amount_ars?: number | null;
                    cancelled_at?: string | null;
                    cancelled_by?: string | null;
                    cancelled_reason?: string | null;
                    created_at?: string | null;
                    created_by?: string | null;
                    currency?: string;
                    exchange_rate?: number | null;
                    id?: string;
                    notes?: string | null;
                    organization_id?: string;
                    payment_date?: string;
                    payment_group_id?: string | null;
                    payment_method?: Database["public"]["Enums"]["payment_method_type"];
                    receipt_number?: string | null;
                    receipt_pdf_url?: string | null;
                    reference_number?: string | null;
                    status?: string;
                    withholdings?: Json;
                    withholding_total?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "receivable_payments_ar_fkey";
                        columns: [
                            "account_receivable_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "accounts_receivable";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "receivable_payments_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            report_dashboard_customer_flags: {
                Row: {
                    customer_id: string;
                    organization_id: string;
                    updated_at: string;
                    updated_by: string | null;
                    volumetric: boolean;
                };
                ComputedFields: never;
                Insert: {
                    customer_id: string;
                    organization_id: string;
                    updated_at?: string;
                    updated_by?: string | null;
                    volumetric?: boolean;
                };
                Update: {
                    customer_id?: string;
                    organization_id?: string;
                    updated_at?: string;
                    updated_by?: string | null;
                    volumetric?: boolean;
                };
                Relationships: [
                    {
                        foreignKeyName: "report_dashboard_customer_flags_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "report_dashboard_customer_flags_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            report_dashboard_delivery_phones: {
                Row: {
                    organization_id: string;
                    phone: string;
                    user_id: string;
                };
                ComputedFields: never;
                Insert: {
                    organization_id: string;
                    phone: string;
                    user_id: string;
                };
                Update: {
                    organization_id?: string;
                    phone?: string;
                    user_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "report_dashboard_delivery_phones_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            report_dashboard_delivery_settings: {
                Row: {
                    active: boolean;
                    hour: number;
                    last_sent_date: string | null;
                    organization_id: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    active?: boolean;
                    hour?: number;
                    last_sent_date?: string | null;
                    organization_id: string;
                    updated_at?: string;
                };
                Update: {
                    active?: boolean;
                    hour?: number;
                    last_sent_date?: string | null;
                    organization_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "report_dashboard_delivery_settings_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            report_dashboard_kpi_goals: {
                Row: {
                    id: string;
                    kind: string;
                    organization_id: string;
                    period_month: string;
                    ref: string;
                    seller_id: string | null;
                    supplier: string;
                    target: number;
                    updated_at: string;
                    updated_by: string | null;
                };
                ComputedFields: never;
                Insert: {
                    id?: string;
                    kind: string;
                    organization_id: string;
                    period_month: string;
                    ref?: string;
                    seller_id?: string | null;
                    supplier?: string;
                    target: number;
                    updated_at?: string;
                    updated_by?: string | null;
                };
                Update: {
                    id?: string;
                    kind?: string;
                    organization_id?: string;
                    period_month?: string;
                    ref?: string;
                    seller_id?: string | null;
                    supplier?: string;
                    target?: number;
                    updated_at?: string;
                    updated_by?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "report_dashboard_kpi_goals_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            report_saved_views: {
                Row: {
                    created_at: string;
                    id: string;
                    name: string;
                    organization_id: string;
                    shared: boolean;
                    spec: NonNullable<Json>;
                    updated_at: string;
                    user_id: string;
                    user_name: string | null;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    id?: string;
                    name: string;
                    organization_id: string;
                    shared?: boolean;
                    spec: NonNullable<Json>;
                    updated_at?: string;
                    user_id: string;
                    user_name?: string | null;
                };
                Update: {
                    created_at?: string;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                    shared?: boolean;
                    spec?: NonNullable<Json>;
                    updated_at?: string;
                    user_id?: string;
                    user_name?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "report_saved_views_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            role_permissions: {
                Row: {
                    permission_id: string;
                    role_id: string;
                };
                ComputedFields: never;
                Insert: {
                    permission_id: string;
                    role_id: string;
                };
                Update: {
                    permission_id?: string;
                    role_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "role_permissions_permission_id_fkey";
                        columns: [
                            "permission_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "permissions";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "role_permissions_role_id_fkey";
                        columns: [
                            "role_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "roles";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            roles: {
                Row: {
                    description: string | null;
                    id: string;
                    key: string;
                    name: string;
                    organization_id: string;
                };
                ComputedFields: never;
                Insert: {
                    description?: string | null;
                    id?: string;
                    key: string;
                    name: string;
                    organization_id: string;
                };
                Update: {
                    description?: string | null;
                    id?: string;
                    key?: string;
                    name?: string;
                    organization_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "roles_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            route_sheets: {
                Row: {
                    carrier_id: string;
                    cot_origin_id: string | null;
                    created_at: string | null;
                    departure_at: string | null;
                    id: string;
                    notes: string | null;
                    organization_id: string;
                    scheduled_date: string;
                    status: Database["public"]["Enums"]["route_sheet_status"];
                    updated_at: string | null;
                    vehicle_id: string | null;
                };
                ComputedFields: never;
                Insert: {
                    carrier_id: string;
                    cot_origin_id?: string | null;
                    created_at?: string | null;
                    departure_at?: string | null;
                    id?: string;
                    notes?: string | null;
                    organization_id: string;
                    scheduled_date: string;
                    status?: Database["public"]["Enums"]["route_sheet_status"];
                    updated_at?: string | null;
                    vehicle_id?: string | null;
                };
                Update: {
                    carrier_id?: string;
                    cot_origin_id?: string | null;
                    created_at?: string | null;
                    departure_at?: string | null;
                    id?: string;
                    notes?: string | null;
                    organization_id?: string;
                    scheduled_date?: string;
                    status?: Database["public"]["Enums"]["route_sheet_status"];
                    updated_at?: string | null;
                    vehicle_id?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "route_sheets_cot_origin_org_fk";
                        columns: ["organization_id", "cot_origin_id"];
                        isOneToOne: false;
                        referencedRelation: "cot_origins";
                        referencedColumns: ["organization_id", "id"];
                    },
                    {
                        foreignKeyName: "route_sheets_cot_vehicle_org_fk";
                        columns: ["organization_id", "vehicle_id"];
                        isOneToOne: false;
                        referencedRelation: "vehicles";
                        referencedColumns: ["organization_id", "id"];
                    },
                    {
                        foreignKeyName: "route_sheets_carrier_id_fkey";
                        columns: [
                            "carrier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "carriers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "route_sheets_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            sale_advances: {
                Row: {
                    advance_number: number;
                    created_at: string;
                    created_by: string | null;
                    credit_note_id: string | null;
                    description: string;
                    id: string;
                    issued_at: string;
                    net_amount: number;
                    organization_id: string;
                    quote_id: string | null;
                    sale_id: string | null;
                    status: string;
                    tax_amount: number;
                    total_amount: number;
                };
                ComputedFields: never;
                Insert: {
                    advance_number?: number;
                    created_at?: string;
                    created_by?: string | null;
                    credit_note_id?: string | null;
                    description: string;
                    id?: string;
                    issued_at?: string;
                    net_amount: number;
                    organization_id: string;
                    quote_id?: string | null;
                    sale_id?: string | null;
                    status?: string;
                    tax_amount?: number;
                    total_amount: number;
                };
                Update: {
                    advance_number?: number;
                    created_at?: string;
                    created_by?: string | null;
                    credit_note_id?: string | null;
                    description?: string;
                    id?: string;
                    issued_at?: string;
                    net_amount?: number;
                    organization_id?: string;
                    quote_id?: string | null;
                    sale_id?: string | null;
                    status?: string;
                    tax_amount?: number;
                    total_amount?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "sale_advances_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            sales_advance_applications: {
                Row: {
                    amount: number;
                    balance_sales_order_id: string;
                    created_at: string;
                    created_by: string | null;
                    id: string;
                    organization_id: string;
                    sales_advance_id: string;
                };
                ComputedFields: never;
                Insert: {
                    amount: number;
                    balance_sales_order_id: string;
                    created_at?: string;
                    created_by?: string | null;
                    id?: string;
                    organization_id: string;
                    sales_advance_id: string;
                };
                Update: {
                    amount?: number;
                    balance_sales_order_id?: string;
                    created_at?: string;
                    created_by?: string | null;
                    id?: string;
                    organization_id?: string;
                    sales_advance_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "sales_advance_applications_balance_sales_order_id_fkey";
                        columns: [
                            "balance_sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_advance_applications_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_advance_applications_sales_advance_id_fkey";
                        columns: [
                            "sales_advance_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_advances";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            sales_advances: {
                Row: {
                    advance_receivable_id: string | null;
                    advance_sales_order_id: string | null;
                    amount: number;
                    applied_amount: number;
                    commercial_snapshot: NonNullable<Json>;
                    created_at: string;
                    created_by: string | null;
                    credit_application_id: string | null;
                    credit_note_id: string | null;
                    currency: string;
                    customer_credit_id: string | null;
                    final_receivable_id: string | null;
                    final_sales_order_id: string;
                    fiscal_snapshot: NonNullable<Json>;
                    id: string;
                    invoiced_at: string | null;
                    issue_idempotency_key: string;
                    last_error: string | null;
                    organization_id: string;
                    origin_type: string;
                    paid_at: string | null;
                    percentage_snapshot: number | null;
                    preventa_sales_order_id: string | null;
                    quote_id: string | null;
                    settled_at: string | null;
                    settlement_idempotency_key: string;
                    settlement_payment_id: string | null;
                    settlement_started_at: string | null;
                    status: string;
                    updated_at: string;
                    voided_at: string | null;
                };
                ComputedFields: never;
                Insert: {
                    advance_receivable_id?: string | null;
                    advance_sales_order_id?: string | null;
                    amount: number;
                    applied_amount?: number;
                    commercial_snapshot?: NonNullable<Json>;
                    created_at?: string;
                    created_by?: string | null;
                    credit_application_id?: string | null;
                    credit_note_id?: string | null;
                    currency?: string;
                    customer_credit_id?: string | null;
                    final_receivable_id?: string | null;
                    final_sales_order_id: string;
                    fiscal_snapshot?: NonNullable<Json>;
                    id?: string;
                    invoiced_at?: string | null;
                    issue_idempotency_key?: string;
                    last_error?: string | null;
                    organization_id: string;
                    origin_type?: string;
                    paid_at?: string | null;
                    percentage_snapshot?: number | null;
                    preventa_sales_order_id?: string | null;
                    quote_id?: string | null;
                    settled_at?: string | null;
                    settlement_idempotency_key?: string;
                    settlement_payment_id?: string | null;
                    settlement_started_at?: string | null;
                    status?: string;
                    updated_at?: string;
                    voided_at?: string | null;
                };
                Update: {
                    advance_receivable_id?: string | null;
                    advance_sales_order_id?: string | null;
                    amount?: number;
                    applied_amount?: number;
                    commercial_snapshot?: NonNullable<Json>;
                    created_at?: string;
                    created_by?: string | null;
                    credit_application_id?: string | null;
                    credit_note_id?: string | null;
                    currency?: string;
                    customer_credit_id?: string | null;
                    final_receivable_id?: string | null;
                    final_sales_order_id?: string;
                    fiscal_snapshot?: NonNullable<Json>;
                    id?: string;
                    invoiced_at?: string | null;
                    issue_idempotency_key?: string;
                    last_error?: string | null;
                    organization_id?: string;
                    origin_type?: string;
                    paid_at?: string | null;
                    percentage_snapshot?: number | null;
                    preventa_sales_order_id?: string | null;
                    quote_id?: string | null;
                    settled_at?: string | null;
                    settlement_idempotency_key?: string;
                    settlement_payment_id?: string | null;
                    settlement_started_at?: string | null;
                    status?: string;
                    updated_at?: string;
                    voided_at?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "sales_advances_advance_receivable_id_fkey";
                        columns: [
                            "advance_receivable_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "accounts_receivable";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_advances_advance_sales_order_id_fkey";
                        columns: [
                            "advance_sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_advances_credit_application_id_fkey";
                        columns: [
                            "credit_application_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customer_credit_applications";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_advances_credit_note_id_fkey";
                        columns: [
                            "credit_note_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "credit_notes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_advances_customer_credit_id_fkey";
                        columns: [
                            "customer_credit_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customer_credits";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_advances_final_receivable_id_fkey";
                        columns: [
                            "final_receivable_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "accounts_receivable";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_advances_final_sales_order_id_fkey";
                        columns: [
                            "final_sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_advances_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_advances_preventa_sales_order_id_fkey";
                        columns: [
                            "preventa_sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_advances_quote_id_fkey";
                        columns: [
                            "quote_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "quotes";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_advances_settlement_payment_id_fkey";
                        columns: [
                            "settlement_payment_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "receivable_payments";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            sales_order_item_extras: {
                Row: {
                    cost_snapshot: number;
                    created_at: string;
                    id: string;
                    name_snapshot: string;
                    price_snapshot: number;
                    product_extra_id: string | null;
                    sales_order_item_id: string;
                    type_snapshot: string;
                };
                ComputedFields: never;
                Insert: {
                    cost_snapshot: number;
                    created_at?: string;
                    id?: string;
                    name_snapshot: string;
                    price_snapshot: number;
                    product_extra_id?: string | null;
                    sales_order_item_id: string;
                    type_snapshot: string;
                };
                Update: {
                    cost_snapshot?: number;
                    created_at?: string;
                    id?: string;
                    name_snapshot?: string;
                    price_snapshot?: number;
                    product_extra_id?: string | null;
                    sales_order_item_id?: string;
                    type_snapshot?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "sales_order_item_extras_product_extra_id_fkey";
                        columns: [
                            "product_extra_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_extras";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_order_item_extras_sales_order_item_id_fkey";
                        columns: [
                            "sales_order_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_order_items";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            sales_order_item_taxes: {
                Row: {
                    base_amount: number;
                    created_at: string;
                    id: string;
                    name: string;
                    organization_id: string;
                    product_id: string | null;
                    rate: number;
                    sales_order_id: string;
                    sales_order_item_id: string;
                    source: string;
                    tax_amount: number;
                    tax_code_snapshot: string | null;
                    tax_id: string | null;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    base_amount?: number;
                    created_at?: string;
                    id?: string;
                    name: string;
                    organization_id: string;
                    product_id?: string | null;
                    rate?: number;
                    sales_order_id: string;
                    sales_order_item_id: string;
                    source?: string;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                    updated_at?: string;
                };
                Update: {
                    base_amount?: number;
                    created_at?: string;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                    product_id?: string | null;
                    rate?: number;
                    sales_order_id?: string;
                    sales_order_item_id?: string;
                    source?: string;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "sales_order_item_taxes_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_order_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_order_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_order_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_order_item_taxes_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_order_item_taxes_sales_order_id_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_order_item_taxes_sales_order_item_id_fkey";
                        columns: [
                            "sales_order_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_order_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_order_item_taxes_tax_id_fkey";
                        columns: [
                            "tax_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "taxes";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            sales_order_items: {
                Row: {
                    accounting_account_code_snapshot: string | null;
                    accounting_concept_code: string | null;
                    base_price: number;
                    created_at: string | null;
                    currency: string;
                    description: string | null;
                    discount_amount: number | null;
                    discount_percentage: number | null;
                    id: string;
                    is_adjustment: boolean | null;
                    organization_id: string;
                    product_id: string | null;
                    product_variant_id: string | null;
                    quantity: number;
                    quote_item_id: string | null;
                    sales_order_id: string;
                    subtotal: number;
                    unit_price: number;
                    unit_quantity: number | null;
                };
                ComputedFields: never;
                Insert: {
                    accounting_account_code_snapshot?: string | null;
                    accounting_concept_code?: string | null;
                    base_price?: number;
                    created_at?: string | null;
                    currency?: string;
                    description?: string | null;
                    discount_amount?: number | null;
                    discount_percentage?: number | null;
                    id?: string;
                    is_adjustment?: boolean | null;
                    organization_id: string;
                    product_id?: string | null;
                    product_variant_id?: string | null;
                    quantity: number;
                    quote_item_id?: string | null;
                    sales_order_id: string;
                    subtotal?: number;
                    unit_price?: number;
                    unit_quantity?: number | null;
                };
                Update: {
                    accounting_account_code_snapshot?: string | null;
                    accounting_concept_code?: string | null;
                    base_price?: number;
                    created_at?: string | null;
                    currency?: string;
                    description?: string | null;
                    discount_amount?: number | null;
                    discount_percentage?: number | null;
                    id?: string;
                    is_adjustment?: boolean | null;
                    organization_id?: string;
                    product_id?: string | null;
                    product_variant_id?: string | null;
                    quantity?: number;
                    quote_item_id?: string | null;
                    sales_order_id?: string;
                    subtotal?: number;
                    unit_price?: number;
                    unit_quantity?: number | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "sales_order_items_order_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_order_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_order_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_order_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_order_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_order_items_product_variant_id_fkey";
                        columns: [
                            "product_variant_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_variants";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_order_items_quote_item_id_fkey";
                        columns: [
                            "quote_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "quote_items";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            sales_order_taxes: {
                Row: {
                    base_amount: number;
                    created_at: string | null;
                    id: string;
                    name: string;
                    organization_id: string;
                    rate: number;
                    sales_order_id: string;
                    tax_amount: number;
                    tax_code_snapshot: string | null;
                    tax_id: string;
                };
                ComputedFields: never;
                Insert: {
                    base_amount: number;
                    created_at?: string | null;
                    id?: string;
                    name: string;
                    organization_id: string;
                    rate: number;
                    sales_order_id: string;
                    tax_amount: number;
                    tax_code_snapshot?: string | null;
                    tax_id: string;
                };
                Update: {
                    base_amount?: number;
                    created_at?: string | null;
                    id?: string;
                    name?: string;
                    organization_id?: string;
                    rate?: number;
                    sales_order_id?: string;
                    tax_amount?: number;
                    tax_code_snapshot?: string | null;
                    tax_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "sales_order_taxes_order_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_order_taxes_organization_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_order_taxes_tax_fkey";
                        columns: [
                            "tax_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "taxes";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            sales_orders: {
                Row: {
                    accounting_informal_entry_id: string | null;
                    advance_payment_percentage: number | null;
                    arca_authorized_at: string | null;
                    arca_cae: string | null;
                    arca_cae_expires_at: string | null;
                    arca_last_error: string | null;
                    arca_point_of_sale: number | null;
                    arca_request_json: Json | null;
                    arca_response_json: Json | null;
                    arca_status: string;
                    arca_voucher_number: number | null;
                    arca_voucher_type_code: number | null;
                    cancelled_at: string | null;
                    carrier_id: string | null;
                    commercial_exchange_rate: number | null;
                    commercial_snapshot: Json | null;
                    confirmed_at: string | null;
                    created_at: string | null;
                    created_by: string | null;
                    credit_days: number | null;
                    currency: string;
                    customer_id: string | null;
                    delivered_at: string | null;
                    delivery_site_address: string | null;
                    delivery_site_city: string | null;
                    delivery_site_id: string | null;
                    delivery_site_name: string | null;
                    dispatched_at: string | null;
                    document_type: string;
                    exchange_rate: number | null;
                    expiration_date: string | null;
                    fiscal_receiver_snapshot: Json | null;
                    global_discount_amount: number | null;
                    global_discount_percentage: number | null;
                    id: string;
                    invoice_email_delivered_at: string | null;
                    invoice_email_last_attempt_at: string | null;
                    invoice_email_last_error: string | null;
                    invoice_email_last_event: string | null;
                    invoice_email_last_event_at: string | null;
                    invoice_email_recipient: string | null;
                    invoice_email_resend_id: string | null;
                    invoice_email_sent_at: string | null;
                    invoice_email_status: string;
                    invoice_number: string | null;
                    invoice_pdf_url: string | null;
                    invoice_type: Database["public"]["Enums"]["invoice_type"];
                    is_historical: boolean;
                    is_vat_exempt: boolean;
                    margin: number | null;
                    marketplace_idempotency_key: string | null;
                    marketplace_items_snapshot_version: number;
                    marketplace_order_number: string | null;
                    marketplace_request_fingerprint: string | null;
                    observations: string | null;
                    organization_id: string;
                    parent_sales_order_id: string | null;
                    preventa_status: string | null;
                    price_level_id: string | null;
                    remittance_number: string | null;
                    remittance_pdf_url: string | null;
                    route_sheet_id: string | null;
                    sale_date: string;
                    sale_number: number | null;
                    sales_channel: string;
                    sales_price_list_id: string | null;
                    status: Database["public"]["Enums"]["order_status"];
                    sub_total: number | null;
                    supplier_id: string | null;
                    tipo_factura: string;
                    total_amount: number;
                    total_tax_amount: number | null;
                    updated_at: string | null;
                    user_id: string;
                    warehouse_id: string;
                    conversation_id: string | null;
                    source: string;
                    whatsapp_cart_id: string | null;
                };
                ComputedFields: never;
                Insert: {
                    accounting_informal_entry_id?: string | null;
                    advance_payment_percentage?: number | null;
                    arca_authorized_at?: string | null;
                    arca_cae?: string | null;
                    arca_cae_expires_at?: string | null;
                    arca_last_error?: string | null;
                    arca_point_of_sale?: number | null;
                    arca_request_json?: Json | null;
                    arca_response_json?: Json | null;
                    arca_status?: string;
                    arca_voucher_number?: number | null;
                    arca_voucher_type_code?: number | null;
                    cancelled_at?: string | null;
                    carrier_id?: string | null;
                    commercial_exchange_rate?: number | null;
                    commercial_snapshot?: Json | null;
                    confirmed_at?: string | null;
                    created_at?: string | null;
                    created_by?: string | null;
                    credit_days?: number | null;
                    currency?: string;
                    customer_id?: string | null;
                    delivered_at?: string | null;
                    delivery_site_address?: string | null;
                    delivery_site_city?: string | null;
                    delivery_site_id?: string | null;
                    delivery_site_name?: string | null;
                    dispatched_at?: string | null;
                    document_type?: string;
                    exchange_rate?: number | null;
                    expiration_date?: string | null;
                    fiscal_receiver_snapshot?: Json | null;
                    global_discount_amount?: number | null;
                    global_discount_percentage?: number | null;
                    id?: string;
                    invoice_email_delivered_at?: string | null;
                    invoice_email_last_attempt_at?: string | null;
                    invoice_email_last_error?: string | null;
                    invoice_email_last_event?: string | null;
                    invoice_email_last_event_at?: string | null;
                    invoice_email_recipient?: string | null;
                    invoice_email_resend_id?: string | null;
                    invoice_email_sent_at?: string | null;
                    invoice_email_status?: string;
                    invoice_number?: string | null;
                    invoice_pdf_url?: string | null;
                    invoice_type?: Database["public"]["Enums"]["invoice_type"];
                    is_historical?: boolean;
                    is_vat_exempt?: boolean;
                    margin?: number | null;
                    marketplace_idempotency_key?: string | null;
                    marketplace_items_snapshot_version?: number;
                    marketplace_order_number?: string | null;
                    marketplace_request_fingerprint?: string | null;
                    observations?: string | null;
                    organization_id: string;
                    parent_sales_order_id?: string | null;
                    preventa_status?: string | null;
                    price_level_id?: string | null;
                    remittance_number?: string | null;
                    remittance_pdf_url?: string | null;
                    route_sheet_id?: string | null;
                    sale_date?: string;
                    sale_number?: number | null;
                    sales_channel?: string;
                    sales_price_list_id?: string | null;
                    status?: Database["public"]["Enums"]["order_status"];
                    sub_total?: number | null;
                    supplier_id?: string | null;
                    tipo_factura?: string;
                    total_amount?: number;
                    total_tax_amount?: number | null;
                    updated_at?: string | null;
                    user_id: string;
                    warehouse_id: string;
                    conversation_id?: string | null;
                    source?: string;
                    whatsapp_cart_id?: string | null;
                };
                Update: {
                    accounting_informal_entry_id?: string | null;
                    advance_payment_percentage?: number | null;
                    arca_authorized_at?: string | null;
                    arca_cae?: string | null;
                    arca_cae_expires_at?: string | null;
                    arca_last_error?: string | null;
                    arca_point_of_sale?: number | null;
                    arca_request_json?: Json | null;
                    arca_response_json?: Json | null;
                    arca_status?: string;
                    arca_voucher_number?: number | null;
                    arca_voucher_type_code?: number | null;
                    cancelled_at?: string | null;
                    carrier_id?: string | null;
                    commercial_exchange_rate?: number | null;
                    commercial_snapshot?: Json | null;
                    confirmed_at?: string | null;
                    created_at?: string | null;
                    created_by?: string | null;
                    credit_days?: number | null;
                    currency?: string;
                    customer_id?: string | null;
                    delivered_at?: string | null;
                    delivery_site_address?: string | null;
                    delivery_site_city?: string | null;
                    delivery_site_id?: string | null;
                    delivery_site_name?: string | null;
                    dispatched_at?: string | null;
                    document_type?: string;
                    exchange_rate?: number | null;
                    expiration_date?: string | null;
                    fiscal_receiver_snapshot?: Json | null;
                    global_discount_amount?: number | null;
                    global_discount_percentage?: number | null;
                    id?: string;
                    invoice_email_delivered_at?: string | null;
                    invoice_email_last_attempt_at?: string | null;
                    invoice_email_last_error?: string | null;
                    invoice_email_last_event?: string | null;
                    invoice_email_last_event_at?: string | null;
                    invoice_email_recipient?: string | null;
                    invoice_email_resend_id?: string | null;
                    invoice_email_sent_at?: string | null;
                    invoice_email_status?: string;
                    invoice_number?: string | null;
                    invoice_pdf_url?: string | null;
                    invoice_type?: Database["public"]["Enums"]["invoice_type"];
                    is_historical?: boolean;
                    is_vat_exempt?: boolean;
                    margin?: number | null;
                    marketplace_idempotency_key?: string | null;
                    marketplace_items_snapshot_version?: number;
                    marketplace_order_number?: string | null;
                    marketplace_request_fingerprint?: string | null;
                    observations?: string | null;
                    organization_id?: string;
                    parent_sales_order_id?: string | null;
                    preventa_status?: string | null;
                    price_level_id?: string | null;
                    remittance_number?: string | null;
                    remittance_pdf_url?: string | null;
                    route_sheet_id?: string | null;
                    sale_date?: string;
                    sale_number?: number | null;
                    sales_channel?: string;
                    sales_price_list_id?: string | null;
                    status?: Database["public"]["Enums"]["order_status"];
                    sub_total?: number | null;
                    supplier_id?: string | null;
                    tipo_factura?: string;
                    total_amount?: number;
                    total_tax_amount?: number | null;
                    updated_at?: string | null;
                    user_id?: string;
                    warehouse_id?: string;
                    conversation_id?: string | null;
                    source?: string;
                    whatsapp_cart_id?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "sales_orders_carrier_id_fkey";
                        columns: [
                            "carrier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "carriers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_orders_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_orders_delivery_site_customer_fkey";
                        columns: [
                            "organization_id",
                            "customer_id",
                            "delivery_site_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customer_sites";
                        referencedColumns: [
                            "organization_id",
                            "customer_id",
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_orders_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_orders_parent_sales_order_id_fkey";
                        columns: [
                            "parent_sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_orders_price_level_id_fkey";
                        columns: [
                            "price_level_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "price_levels";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_orders_route_sheet_id_fkey";
                        columns: [
                            "route_sheet_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "route_sheets";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_orders_sales_price_list_id_fkey";
                        columns: [
                            "sales_price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_price_lists";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_orders_supplier_id_fkey";
                        columns: [
                            "supplier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "suppliers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_orders_warehouse_org_fk";
                        columns: [
                            "warehouse_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "warehouses";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_orders_conversation_organization_fkey";
                        columns: [
                            "conversation_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_conversations";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_orders_whatsapp_cart_fkey";
                        columns: [
                            "whatsapp_cart_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "conversation_carts";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            sales_price_lists: {
                Row: {
                    created_at: string | null;
                    id: string;
                    is_active: boolean | null;
                    name: string;
                    notes: string | null;
                    organization_id: string;
                    percentage: number;
                    type: Database["public"]["Enums"]["sales_price_list_type"];
                    updated_at: string | null;
                    valid_from: string;
                    value: number;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string | null;
                    id?: string;
                    is_active?: boolean | null;
                    name: string;
                    notes?: string | null;
                    organization_id: string;
                    percentage: number;
                    type?: Database["public"]["Enums"]["sales_price_list_type"];
                    updated_at?: string | null;
                    valid_from: string;
                    value?: number;
                };
                Update: {
                    created_at?: string | null;
                    id?: string;
                    is_active?: boolean | null;
                    name?: string;
                    notes?: string | null;
                    organization_id?: string;
                    percentage?: number;
                    type?: Database["public"]["Enums"]["sales_price_list_type"];
                    updated_at?: string | null;
                    valid_from?: string;
                    value?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "sales_price_lists_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            sales_quote_client_drafts: {
                Row: {
                    approval_request_id: string | null;
                    created_at: string;
                    created_by: string;
                    currency: string;
                    customer_id: string;
                    customer_name_snapshot: string;
                    id: string;
                    organization_id: string;
                    pdf_html: string;
                    quote_payload: NonNullable<Json>;
                    total_amount: number;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    approval_request_id?: string | null;
                    created_at?: string;
                    created_by: string;
                    currency: string;
                    customer_id: string;
                    customer_name_snapshot: string;
                    id?: string;
                    organization_id: string;
                    pdf_html: string;
                    quote_payload: NonNullable<Json>;
                    total_amount?: number;
                    updated_at?: string;
                };
                Update: {
                    approval_request_id?: string | null;
                    created_at?: string;
                    created_by?: string;
                    currency?: string;
                    customer_id?: string;
                    customer_name_snapshot?: string;
                    id?: string;
                    organization_id?: string;
                    pdf_html?: string;
                    quote_payload?: NonNullable<Json>;
                    total_amount?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "sales_quote_client_drafts_approval_request_id_fkey";
                        columns: [
                            "approval_request_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_quote_requests";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_quote_client_drafts_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_quote_client_drafts_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            sales_quote_request_events: {
                Row: {
                    changed_at: string;
                    changed_by: string | null;
                    changed_by_name: string | null;
                    event_comment: string | null;
                    event_type: string;
                    id: string;
                    items_snapshot: NonNullable<Json>;
                    request_id: string;
                    request_snapshot: NonNullable<Json>;
                    sales_order_id: string | null;
                };
                ComputedFields: never;
                Insert: {
                    changed_at?: string;
                    changed_by?: string | null;
                    changed_by_name?: string | null;
                    event_comment?: string | null;
                    event_type: string;
                    id?: string;
                    items_snapshot?: NonNullable<Json>;
                    request_id: string;
                    request_snapshot: NonNullable<Json>;
                    sales_order_id?: string | null;
                };
                Update: {
                    changed_at?: string;
                    changed_by?: string | null;
                    changed_by_name?: string | null;
                    event_comment?: string | null;
                    event_type?: string;
                    id?: string;
                    items_snapshot?: NonNullable<Json>;
                    request_id?: string;
                    request_snapshot?: NonNullable<Json>;
                    sales_order_id?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "sales_quote_request_events_request_id_fkey";
                        columns: [
                            "request_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_quote_requests";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_quote_request_events_sales_order_id_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            sales_quote_request_history: {
                Row: {
                    changed_at: string;
                    changed_by: string;
                    id: string;
                    items_snapshot: NonNullable<Json>;
                    request_id: string;
                    request_snapshot: NonNullable<Json>;
                };
                ComputedFields: never;
                Insert: {
                    changed_at?: string;
                    changed_by: string;
                    id?: string;
                    items_snapshot?: NonNullable<Json>;
                    request_id: string;
                    request_snapshot: NonNullable<Json>;
                };
                Update: {
                    changed_at?: string;
                    changed_by?: string;
                    id?: string;
                    items_snapshot?: NonNullable<Json>;
                    request_id?: string;
                    request_snapshot?: NonNullable<Json>;
                };
                Relationships: [
                    {
                        foreignKeyName: "sales_quote_request_history_request_id_fkey";
                        columns: [
                            "request_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_quote_requests";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            sales_quote_request_idempotency: {
                Row: {
                    created_at: string;
                    idempotency_key: string;
                    organization_id: string;
                    payload_hash: string;
                    request_id: string;
                    seller_user_id: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    idempotency_key: string;
                    organization_id: string;
                    payload_hash: string;
                    request_id: string;
                    seller_user_id: string;
                };
                Update: {
                    created_at?: string;
                    idempotency_key?: string;
                    organization_id?: string;
                    payload_hash?: string;
                    request_id?: string;
                    seller_user_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "sales_quote_request_idempotency_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_quote_request_idempotency_request_id_fkey";
                        columns: [
                            "request_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "sales_quote_requests";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            sales_quote_request_items: {
                Row: {
                    adjustment_type: string;
                    agreed_unit_price: number;
                    base_unit_price: number;
                    competitor_unit_price: number;
                    created_at: string;
                    discount_amount: number;
                    discount_percentage: number;
                    id: string;
                    line_number: number;
                    line_subtotal: number;
                    organization_id: string;
                    price_increase_amount: number;
                    pricing_method: string;
                    product_comment: string | null;
                    product_currency_snapshot: string;
                    product_id: string;
                    product_name_snapshot: string;
                    product_variant_id: string | null;
                    quantity: number;
                    request_id: string;
                    sku_snapshot: string | null;
                    taxes_snapshot: NonNullable<Json>;
                    unit_cost_snapshot: number | null;
                    unit_of_measure_snapshot: string | null;
                };
                ComputedFields: never;
                Insert: {
                    adjustment_type?: string;
                    agreed_unit_price: number;
                    base_unit_price: number;
                    competitor_unit_price: number;
                    created_at?: string;
                    discount_amount?: number;
                    discount_percentage?: number;
                    id?: string;
                    line_number: number;
                    line_subtotal: number;
                    organization_id: string;
                    price_increase_amount?: number;
                    pricing_method?: string;
                    product_comment?: string | null;
                    product_currency_snapshot?: string;
                    product_id: string;
                    product_name_snapshot: string;
                    product_variant_id?: string | null;
                    quantity: number;
                    request_id: string;
                    sku_snapshot?: string | null;
                    taxes_snapshot?: NonNullable<Json>;
                    unit_cost_snapshot?: number | null;
                    unit_of_measure_snapshot?: string | null;
                };
                Update: {
                    adjustment_type?: string;
                    agreed_unit_price?: number;
                    base_unit_price?: number;
                    competitor_unit_price?: number;
                    created_at?: string;
                    discount_amount?: number;
                    discount_percentage?: number;
                    id?: string;
                    line_number?: number;
                    line_subtotal?: number;
                    organization_id?: string;
                    price_increase_amount?: number;
                    pricing_method?: string;
                    product_comment?: string | null;
                    product_currency_snapshot?: string;
                    product_id?: string;
                    product_name_snapshot?: string;
                    product_variant_id?: string | null;
                    quantity?: number;
                    request_id?: string;
                    sku_snapshot?: string | null;
                    taxes_snapshot?: NonNullable<Json>;
                    unit_cost_snapshot?: number | null;
                    unit_of_measure_snapshot?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "sales_quote_request_items_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_quote_request_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_quote_request_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_quote_request_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_quote_request_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_quote_request_items_product_variant_id_fkey";
                        columns: [
                            "product_variant_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_variants";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_quote_request_items_request_id_fkey";
                        columns: [
                            "request_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_quote_requests";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            sales_quote_requests: {
                Row: {
                    cancellation_observation: string | null;
                    created_at: string;
                    created_by: string;
                    currency: string;
                    customer_id: string;
                    customer_segment: string;
                    exchange_rate: number | null;
                    id: string;
                    invoice_type: string | null;
                    offline_cost_snapshot_incomplete: boolean;
                    offline_snapshot_expires_at: string | null;
                    offline_snapshot_generated_at: string | null;
                    offline_snapshot_id: string | null;
                    offline_snapshot_was_expired: boolean;
                    organization_id: string;
                    payment_method: string | null;
                    payment_term: string | null;
                    prepared_on: string | null;
                    price_level_id: string | null;
                    review_comment: string | null;
                    reviewed_at: string | null;
                    reviewed_by: string | null;
                    sales_order_id: string | null;
                    sales_price_list_id: string | null;
                    seller_name_snapshot: string | null;
                    seller_observations: string | null;
                    seller_user_id: string | null;
                    seller_zone_snapshot: string | null;
                    status: string;
                    subtotal_amount: number;
                    tax_amount: number;
                    total_amount: number;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    cancellation_observation?: string | null;
                    created_at?: string;
                    created_by: string;
                    currency?: string;
                    customer_id: string;
                    customer_segment: string;
                    exchange_rate?: number | null;
                    id?: string;
                    invoice_type?: string | null;
                    offline_cost_snapshot_incomplete?: boolean;
                    offline_snapshot_expires_at?: string | null;
                    offline_snapshot_generated_at?: string | null;
                    offline_snapshot_id?: string | null;
                    offline_snapshot_was_expired?: boolean;
                    organization_id: string;
                    payment_method?: string | null;
                    payment_term?: string | null;
                    prepared_on?: string | null;
                    price_level_id?: string | null;
                    review_comment?: string | null;
                    reviewed_at?: string | null;
                    reviewed_by?: string | null;
                    sales_order_id?: string | null;
                    sales_price_list_id?: string | null;
                    seller_name_snapshot?: string | null;
                    seller_observations?: string | null;
                    seller_user_id?: string | null;
                    seller_zone_snapshot?: string | null;
                    status?: string;
                    subtotal_amount?: number;
                    tax_amount?: number;
                    total_amount?: number;
                    updated_at?: string;
                };
                Update: {
                    cancellation_observation?: string | null;
                    created_at?: string;
                    created_by?: string;
                    currency?: string;
                    customer_id?: string;
                    customer_segment?: string;
                    exchange_rate?: number | null;
                    id?: string;
                    invoice_type?: string | null;
                    offline_cost_snapshot_incomplete?: boolean;
                    offline_snapshot_expires_at?: string | null;
                    offline_snapshot_generated_at?: string | null;
                    offline_snapshot_id?: string | null;
                    offline_snapshot_was_expired?: boolean;
                    organization_id?: string;
                    payment_method?: string | null;
                    payment_term?: string | null;
                    prepared_on?: string | null;
                    price_level_id?: string | null;
                    review_comment?: string | null;
                    reviewed_at?: string | null;
                    reviewed_by?: string | null;
                    sales_order_id?: string | null;
                    sales_price_list_id?: string | null;
                    seller_name_snapshot?: string | null;
                    seller_observations?: string | null;
                    seller_user_id?: string | null;
                    seller_zone_snapshot?: string | null;
                    status?: string;
                    subtotal_amount?: number;
                    tax_amount?: number;
                    total_amount?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "sales_quote_requests_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_quote_requests_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_quote_requests_price_level_id_fkey";
                        columns: [
                            "price_level_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "price_levels";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_quote_requests_sales_order_id_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_quote_requests_sales_price_list_id_fkey";
                        columns: [
                            "sales_price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_price_lists";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            sales_return_items: {
                Row: {
                    created_at: string;
                    credit_amount: number;
                    id: string;
                    item_condition: Database["public"]["Enums"]["returned_item_condition"];
                    lot_id: string | null;
                    notes: string | null;
                    organization_id: string;
                    product_id: string;
                    quantity: number;
                    restock: boolean;
                    sales_order_item_id: string | null;
                    sales_return_id: string;
                    unit_price: number;
                    unit_quantity: number;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    credit_amount?: number;
                    id?: string;
                    item_condition?: Database["public"]["Enums"]["returned_item_condition"];
                    lot_id?: string | null;
                    notes?: string | null;
                    organization_id: string;
                    product_id: string;
                    quantity: number;
                    restock?: boolean;
                    sales_order_item_id?: string | null;
                    sales_return_id: string;
                    unit_price?: number;
                    unit_quantity?: number;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    credit_amount?: number;
                    id?: string;
                    item_condition?: Database["public"]["Enums"]["returned_item_condition"];
                    lot_id?: string | null;
                    notes?: string | null;
                    organization_id?: string;
                    product_id?: string;
                    quantity?: number;
                    restock?: boolean;
                    sales_order_item_id?: string | null;
                    sales_return_id?: string;
                    unit_price?: number;
                    unit_quantity?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "sales_return_items_lot_id_fkey";
                        columns: [
                            "lot_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_lots";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_return_items_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_return_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_return_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_return_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_return_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_return_items_sales_order_item_id_fkey";
                        columns: [
                            "sales_order_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_order_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_return_items_sales_return_id_fkey";
                        columns: [
                            "sales_return_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_returns";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            sales_returns: {
                Row: {
                    approved_at: string | null;
                    closed_at: string | null;
                    created_at: string;
                    created_by: string | null;
                    customer_id: string;
                    id: string;
                    notes: string | null;
                    organization_id: string;
                    reason: string;
                    received_at: string | null;
                    resolution: Database["public"]["Enums"]["sales_return_resolution"] | null;
                    return_date: string;
                    return_number: number | null;
                    sales_order_id: string;
                    status: Database["public"]["Enums"]["sales_return_status"];
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    approved_at?: string | null;
                    closed_at?: string | null;
                    created_at?: string;
                    created_by?: string | null;
                    customer_id: string;
                    id?: string;
                    notes?: string | null;
                    organization_id: string;
                    reason: string;
                    received_at?: string | null;
                    resolution?: Database["public"]["Enums"]["sales_return_resolution"] | null;
                    return_date?: string;
                    return_number?: number | null;
                    sales_order_id: string;
                    status?: Database["public"]["Enums"]["sales_return_status"];
                    updated_at?: string;
                };
                Update: {
                    approved_at?: string | null;
                    closed_at?: string | null;
                    created_at?: string;
                    created_by?: string | null;
                    customer_id?: string;
                    id?: string;
                    notes?: string | null;
                    organization_id?: string;
                    reason?: string;
                    received_at?: string | null;
                    resolution?: Database["public"]["Enums"]["sales_return_resolution"] | null;
                    return_date?: string;
                    return_number?: number | null;
                    sales_order_id?: string;
                    status?: Database["public"]["Enums"]["sales_return_status"];
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "sales_returns_customer_id_fkey";
                        columns: [
                            "customer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_returns_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "sales_returns_sales_order_id_fkey";
                        columns: [
                            "sales_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            seller_progress_goals: {
                Row: {
                    id: string;
                    levers: NonNullable<Json>;
                    metric_targets: NonNullable<Json>;
                    organization_id: string;
                    period_month: string;
                    seller_id: string;
                    target_amount: number;
                    updated_at: string;
                    updated_by: string | null;
                };
                ComputedFields: never;
                Insert: {
                    id?: string;
                    levers?: NonNullable<Json>;
                    metric_targets?: NonNullable<Json>;
                    organization_id: string;
                    period_month: string;
                    seller_id: string;
                    target_amount: number;
                    updated_at?: string;
                    updated_by?: string | null;
                };
                Update: {
                    id?: string;
                    levers?: NonNullable<Json>;
                    metric_targets?: NonNullable<Json>;
                    organization_id?: string;
                    period_month?: string;
                    seller_id?: string;
                    target_amount?: number;
                    updated_at?: string;
                    updated_by?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "seller_progress_goals_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            seller_supplier_commissions: {
                Row: {
                    created_at: string;
                    id: string;
                    is_active: boolean;
                    organization_id: string;
                    rate: number;
                    seller_id: string;
                    supplier_id: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    organization_id: string;
                    rate?: number;
                    seller_id: string;
                    supplier_id: string;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    organization_id?: string;
                    rate?: number;
                    seller_id?: string;
                    supplier_id?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "seller_supplier_commissions_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            stock_movements: {
                Row: {
                    created_at: string | null;
                    created_by: string | null;
                    id: string;
                    lot_id: string;
                    mercadolibre_return_item_id: string | null;
                    mercadolibre_sale_item_id: string | null;
                    new_stock: number;
                    organization_id: string;
                    pos_sale_item_id: string | null;
                    previous_stock: number;
                    purchase_receipt_id: string | null;
                    purchase_receipt_movement_index: number | null;
                    quantity: number;
                    reason: string | null;
                    reentry_fingerprint: string | null;
                    reentry_key: string | null;
                    reentry_reversal_movement_id: string | null;
                    reentry_reversed_at: string | null;
                    reentry_source_lot_id: string | null;
                    sales_return_item_id: string | null;
                    source: string;
                    transfer_id: string | null;
                    type: Database["public"]["Enums"]["stock_movement_type"];
                    unit_quantity: number | null;
                    warehouse_id: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string | null;
                    created_by?: string | null;
                    id?: string;
                    lot_id: string;
                    mercadolibre_return_item_id?: string | null;
                    mercadolibre_sale_item_id?: string | null;
                    new_stock: number;
                    organization_id: string;
                    pos_sale_item_id?: string | null;
                    previous_stock: number;
                    purchase_receipt_id?: string | null;
                    purchase_receipt_movement_index?: number | null;
                    quantity: number;
                    reason?: string | null;
                    reentry_fingerprint?: string | null;
                    reentry_key?: string | null;
                    reentry_reversal_movement_id?: string | null;
                    reentry_reversed_at?: string | null;
                    reentry_source_lot_id?: string | null;
                    sales_return_item_id?: string | null;
                    source?: string;
                    transfer_id?: string | null;
                    type: Database["public"]["Enums"]["stock_movement_type"];
                    unit_quantity?: number | null;
                    warehouse_id: string;
                };
                Update: {
                    created_at?: string | null;
                    created_by?: string | null;
                    id?: string;
                    lot_id?: string;
                    mercadolibre_return_item_id?: string | null;
                    mercadolibre_sale_item_id?: string | null;
                    new_stock?: number;
                    organization_id?: string;
                    pos_sale_item_id?: string | null;
                    previous_stock?: number;
                    purchase_receipt_id?: string | null;
                    purchase_receipt_movement_index?: number | null;
                    quantity?: number;
                    reason?: string | null;
                    reentry_fingerprint?: string | null;
                    reentry_key?: string | null;
                    reentry_reversal_movement_id?: string | null;
                    reentry_reversed_at?: string | null;
                    reentry_source_lot_id?: string | null;
                    sales_return_item_id?: string | null;
                    source?: string;
                    transfer_id?: string | null;
                    type?: Database["public"]["Enums"]["stock_movement_type"];
                    unit_quantity?: number | null;
                    warehouse_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "stock_movements_lot_id_fkey";
                        columns: [
                            "lot_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_lots";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_movements_mercadolibre_return_item_id_fkey";
                        columns: [
                            "mercadolibre_return_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "mercadolibre_return_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_movements_mercadolibre_sale_item_id_fkey";
                        columns: [
                            "mercadolibre_sale_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_order_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_movements_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_movements_pos_sale_item_id_fkey";
                        columns: [
                            "pos_sale_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "pos_sale_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_movements_purchase_receipt_id_fkey";
                        columns: [
                            "purchase_receipt_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "purchase_receipts";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_movements_reentry_reversal_movement_id_fkey";
                        columns: [
                            "reentry_reversal_movement_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "stock_movements";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_movements_reentry_source_lot_id_fkey";
                        columns: [
                            "reentry_source_lot_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_lots";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_movements_sales_return_item_id_fkey";
                        columns: [
                            "sales_return_item_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_return_items";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_movements_transfer_id_fkey";
                        columns: [
                            "transfer_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "stock_transfers";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_movements_warehouse_org_fk";
                        columns: [
                            "warehouse_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "warehouses";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            stock_transfer_items: {
                Row: {
                    destination_lot_id: string;
                    id: string;
                    organization_id: string;
                    product_id: string;
                    product_variant_id: string | null;
                    quantity: number;
                    source_lot_id: string;
                    transfer_id: string;
                    unit_quantity: number;
                };
                ComputedFields: never;
                Insert: {
                    destination_lot_id: string;
                    id?: string;
                    organization_id: string;
                    product_id: string;
                    product_variant_id?: string | null;
                    quantity: number;
                    source_lot_id: string;
                    transfer_id: string;
                    unit_quantity?: number;
                };
                Update: {
                    destination_lot_id?: string;
                    id?: string;
                    organization_id?: string;
                    product_id?: string;
                    product_variant_id?: string | null;
                    quantity?: number;
                    source_lot_id?: string;
                    transfer_id?: string;
                    unit_quantity?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "stock_transfer_items_destination_lot_id_fkey";
                        columns: [
                            "destination_lot_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_lots";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_transfer_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_transfer_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_transfer_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_transfer_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_transfer_items_product_variant_id_fkey";
                        columns: [
                            "product_variant_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_variants";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_transfer_items_source_lot_id_fkey";
                        columns: [
                            "source_lot_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_lots";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_transfer_items_transfer_id_organization_id_fkey";
                        columns: [
                            "transfer_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "stock_transfers";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            stock_transfers: {
                Row: {
                    created_at: string;
                    created_by: string;
                    destination_warehouse_id: string;
                    id: string;
                    organization_id: string;
                    reason: string | null;
                    source_warehouse_id: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    created_by: string;
                    destination_warehouse_id: string;
                    id?: string;
                    organization_id: string;
                    reason?: string | null;
                    source_warehouse_id: string;
                };
                Update: {
                    created_at?: string;
                    created_by?: string;
                    destination_warehouse_id?: string;
                    id?: string;
                    organization_id?: string;
                    reason?: string | null;
                    source_warehouse_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "stock_transfers_destination_warehouse_id_organization_id_fkey";
                        columns: [
                            "destination_warehouse_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "warehouses";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_transfers_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "stock_transfers_source_warehouse_id_organization_id_fkey";
                        columns: [
                            "source_warehouse_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "warehouses";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            supplier_credit_applications: {
                Row: {
                    account_payable_id: string | null;
                    amount: number;
                    created_at: string | null;
                    id: string;
                    notes: string | null;
                    organization_id: string;
                    payable_payment_id: string | null;
                    payment_date: string;
                    reference_number: string | null;
                    supplier_credit_id: string | null;
                    supplier_id: string;
                };
                ComputedFields: never;
                Insert: {
                    account_payable_id?: string | null;
                    amount: number;
                    created_at?: string | null;
                    id?: string;
                    notes?: string | null;
                    organization_id: string;
                    payable_payment_id?: string | null;
                    payment_date: string;
                    reference_number?: string | null;
                    supplier_credit_id?: string | null;
                    supplier_id: string;
                };
                Update: {
                    account_payable_id?: string | null;
                    amount?: number;
                    created_at?: string | null;
                    id?: string;
                    notes?: string | null;
                    organization_id?: string;
                    payable_payment_id?: string | null;
                    payment_date?: string;
                    reference_number?: string | null;
                    supplier_credit_id?: string | null;
                    supplier_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "supplier_credit_applications_account_payable_id_fkey";
                        columns: [
                            "account_payable_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "accounts_payable";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "supplier_credit_applications_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "supplier_credit_applications_supplier_credit_id_fkey";
                        columns: [
                            "supplier_credit_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "supplier_credits";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "supplier_credit_applications_supplier_id_fkey";
                        columns: [
                            "supplier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "suppliers";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            supplier_credits: {
                Row: {
                    amount: number;
                    created_at: string | null;
                    currency: string;
                    id: string;
                    notes: string | null;
                    organization_id: string;
                    remaining_amount: number;
                    source_payment_id: string | null;
                    source_purchase_order_id: string | null;
                    supplier_id: string;
                    updated_at: string | null;
                };
                ComputedFields: never;
                Insert: {
                    amount: number;
                    created_at?: string | null;
                    currency?: string;
                    id?: string;
                    notes?: string | null;
                    organization_id: string;
                    remaining_amount: number;
                    source_payment_id?: string | null;
                    source_purchase_order_id?: string | null;
                    supplier_id: string;
                    updated_at?: string | null;
                };
                Update: {
                    amount?: number;
                    created_at?: string | null;
                    currency?: string;
                    id?: string;
                    notes?: string | null;
                    organization_id?: string;
                    remaining_amount?: number;
                    source_payment_id?: string | null;
                    source_purchase_order_id?: string | null;
                    supplier_id?: string;
                    updated_at?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "supplier_credits_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "supplier_credits_source_purchase_order_id_fkey";
                        columns: [
                            "source_purchase_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "purchase_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "supplier_credits_supplier_id_fkey";
                        columns: [
                            "supplier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "suppliers";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            supplier_invoice_link_events: {
                Row: {
                    created_at: string;
                    created_by: string | null;
                    id: string;
                    next_orders: string[];
                    organization_id: string;
                    previous_orders: string[];
                    supplier_invoice_id: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    created_by?: string | null;
                    id?: string;
                    next_orders: string[];
                    organization_id: string;
                    previous_orders: string[];
                    supplier_invoice_id: string;
                };
                Update: {
                    created_at?: string;
                    created_by?: string | null;
                    id?: string;
                    next_orders?: string[];
                    organization_id?: string;
                    previous_orders?: string[];
                    supplier_invoice_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "supplier_invoice_link_events_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            supplier_invoice_purchase_orders: {
                Row: {
                    created_at: string;
                    created_by: string | null;
                    organization_id: string;
                    purchase_order_id: string;
                    supplier_invoice_id: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    created_by?: string | null;
                    organization_id: string;
                    purchase_order_id: string;
                    supplier_invoice_id: string;
                };
                Update: {
                    created_at?: string;
                    created_by?: string | null;
                    organization_id?: string;
                    purchase_order_id?: string;
                    supplier_invoice_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "supplier_invoice_purchase_orders_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "supplier_invoice_purchase_orders_purchase_order_id_fkey";
                        columns: [
                            "purchase_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "purchase_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "supplier_invoice_purchase_orders_supplier_invoice_id_fkey";
                        columns: [
                            "supplier_invoice_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "supplier_invoices";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            supplier_invoices: {
                Row: {
                    created_at: string;
                    created_by: string | null;
                    currency: string;
                    due_date: string | null;
                    exchange_rate: number | null;
                    id: string;
                    invoice_date: string;
                    invoice_filename: string | null;
                    invoice_number: string;
                    invoice_pdf_url: string | null;
                    invoice_type: string;
                    legacy_account_payable_id: string | null;
                    notes: string | null;
                    organization_id: string;
                    payable_model: string;
                    point_of_sale: string | null;
                    purchase_order_id: string | null;
                    status: string;
                    subtotal_amount: number;
                    supplier_id: string;
                    tax_amount: number;
                    total_amount: number;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    created_by?: string | null;
                    currency?: string;
                    due_date?: string | null;
                    exchange_rate?: number | null;
                    id?: string;
                    invoice_date: string;
                    invoice_filename?: string | null;
                    invoice_number: string;
                    invoice_pdf_url?: string | null;
                    invoice_type: string;
                    legacy_account_payable_id?: string | null;
                    notes?: string | null;
                    organization_id: string;
                    payable_model?: string;
                    point_of_sale?: string | null;
                    purchase_order_id?: string | null;
                    status?: string;
                    subtotal_amount?: number;
                    supplier_id: string;
                    tax_amount?: number;
                    total_amount: number;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    created_by?: string | null;
                    currency?: string;
                    due_date?: string | null;
                    exchange_rate?: number | null;
                    id?: string;
                    invoice_date?: string;
                    invoice_filename?: string | null;
                    invoice_number?: string;
                    invoice_pdf_url?: string | null;
                    invoice_type?: string;
                    legacy_account_payable_id?: string | null;
                    notes?: string | null;
                    organization_id?: string;
                    payable_model?: string;
                    point_of_sale?: string | null;
                    purchase_order_id?: string | null;
                    status?: string;
                    subtotal_amount?: number;
                    supplier_id?: string;
                    tax_amount?: number;
                    total_amount?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "supplier_invoices_legacy_account_payable_id_fkey";
                        columns: [
                            "legacy_account_payable_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "accounts_payable";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "supplier_invoices_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "supplier_invoices_purchase_order_id_fkey";
                        columns: [
                            "purchase_order_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "purchase_orders";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "supplier_invoices_supplier_id_fkey";
                        columns: [
                            "supplier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "suppliers";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            suppliers: {
                Row: {
                    address: string | null;
                    contact_name: string | null;
                    created_at: string | null;
                    cuit: string | null;
                    email: string | null;
                    id: string;
                    is_active: boolean | null;
                    name: string;
                    notes: string | null;
                    organization_id: string;
                    payment_terms: string | null;
                    phone: string | null;
                    updated_at: string | null;
                };
                ComputedFields: never;
                Insert: {
                    address?: string | null;
                    contact_name?: string | null;
                    created_at?: string | null;
                    cuit?: string | null;
                    email?: string | null;
                    id?: string;
                    is_active?: boolean | null;
                    name: string;
                    notes?: string | null;
                    organization_id: string;
                    payment_terms?: string | null;
                    phone?: string | null;
                    updated_at?: string | null;
                };
                Update: {
                    address?: string | null;
                    contact_name?: string | null;
                    created_at?: string | null;
                    cuit?: string | null;
                    email?: string | null;
                    id?: string;
                    is_active?: boolean | null;
                    name?: string;
                    notes?: string | null;
                    organization_id?: string;
                    payment_terms?: string | null;
                    phone?: string | null;
                    updated_at?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "suppliers_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            system_announcements: {
                Row: {
                    created_at: string;
                    id: string;
                    is_active: boolean;
                    message: string;
                    organization_id: string | null;
                    title: string;
                    type: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    message: string;
                    organization_id?: string | null;
                    title: string;
                    type?: string;
                };
                Update: {
                    created_at?: string;
                    id?: string;
                    is_active?: boolean;
                    message?: string;
                    organization_id?: string | null;
                    title?: string;
                    type?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "system_announcements_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            taxes: {
                Row: {
                    code: string | null;
                    created_at: string | null;
                    description: string | null;
                    id: string;
                    is_active: boolean | null;
                    is_favorite: boolean;
                    is_favorite_direct_sales: boolean;
                    is_favorite_sales: boolean;
                    name: string;
                    organization_id: string | null;
                    rate: number;
                    updated_at: string | null;
                };
                ComputedFields: never;
                Insert: {
                    code?: string | null;
                    created_at?: string | null;
                    description?: string | null;
                    id?: string;
                    is_active?: boolean | null;
                    is_favorite?: boolean;
                    is_favorite_direct_sales?: boolean;
                    is_favorite_sales?: boolean;
                    name: string;
                    organization_id?: string | null;
                    rate?: number;
                    updated_at?: string | null;
                };
                Update: {
                    code?: string | null;
                    created_at?: string | null;
                    description?: string | null;
                    id?: string;
                    is_active?: boolean | null;
                    is_favorite?: boolean;
                    is_favorite_direct_sales?: boolean;
                    is_favorite_sales?: boolean;
                    name?: string;
                    organization_id?: string | null;
                    rate?: number;
                    updated_at?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "taxes_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            warehouse_user_assignments: {
                Row: {
                    created_at: string;
                    organization_id: string;
                    user_id: string;
                    warehouse_id: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    organization_id: string;
                    user_id: string;
                    warehouse_id: string;
                };
                Update: {
                    created_at?: string;
                    organization_id?: string;
                    user_id?: string;
                    warehouse_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "warehouse_user_assignments_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "warehouse_user_assignments_user_id_organization_id_fkey";
                        columns: [
                            "user_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organization_members";
                        referencedColumns: [
                            "user_id",
                            "organization_id"
                        ];
                    },
                    {
                        foreignKeyName: "warehouse_user_assignments_warehouse_id_organization_id_fkey";
                        columns: [
                            "warehouse_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "warehouses";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            warehouses: {
                Row: {
                    code: string | null;
                    created_at: string;
                    direct_sale_enabled: boolean;
                    id: string;
                    is_active: boolean;
                    is_default: boolean;
                    name: string;
                    organization_id: string;
                    updated_at: string;
                    wholesale_enabled: boolean;
                };
                ComputedFields: never;
                Insert: {
                    code?: string | null;
                    created_at?: string;
                    direct_sale_enabled?: boolean;
                    id?: string;
                    is_active?: boolean;
                    is_default?: boolean;
                    name: string;
                    organization_id: string;
                    updated_at?: string;
                    wholesale_enabled?: boolean;
                };
                Update: {
                    code?: string | null;
                    created_at?: string;
                    direct_sale_enabled?: boolean;
                    id?: string;
                    is_active?: boolean;
                    is_default?: boolean;
                    name?: string;
                    organization_id?: string;
                    updated_at?: string;
                    wholesale_enabled?: boolean;
                };
                Relationships: [
                    {
                        foreignKeyName: "warehouses_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            _fix_remito_0030_extras: {
                Row: {
                    created_at: string | null;
                    description: string | null;
                    id: string | null;
                    price: number | null;
                    quote_item_id: string | null;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string | null;
                    description?: string | null;
                    id?: string | null;
                    price?: number | null;
                    quote_item_id?: string | null;
                };
                Update: {
                    created_at?: string | null;
                    description?: string | null;
                    id?: string | null;
                    price?: number | null;
                    quote_item_id?: string | null;
                };
                Relationships: [
                ];
            };
            _fix_remito_0030_quote_items: {
                Row: {
                    assigned_order_id: string | null;
                    created_at: string | null;
                    currency: string | null;
                    description: string | null;
                    discount_amount: number | null;
                    discount_percentage: number | null;
                    id: string | null;
                    parent_quote_item_id: string | null;
                    product_id: string | null;
                    product_variant_id: string | null;
                    quantity: number | null;
                    quote_id: string | null;
                    subtotal: number | null;
                    unit_price: number | null;
                };
                ComputedFields: never;
                Insert: {
                    assigned_order_id?: string | null;
                    created_at?: string | null;
                    currency?: string | null;
                    description?: string | null;
                    discount_amount?: number | null;
                    discount_percentage?: number | null;
                    id?: string | null;
                    parent_quote_item_id?: string | null;
                    product_id?: string | null;
                    product_variant_id?: string | null;
                    quantity?: number | null;
                    quote_id?: string | null;
                    subtotal?: number | null;
                    unit_price?: number | null;
                };
                Update: {
                    assigned_order_id?: string | null;
                    created_at?: string | null;
                    currency?: string | null;
                    description?: string | null;
                    discount_amount?: number | null;
                    discount_percentage?: number | null;
                    id?: string | null;
                    parent_quote_item_id?: string | null;
                    product_id?: string | null;
                    product_variant_id?: string | null;
                    quantity?: number | null;
                    quote_id?: string | null;
                    subtotal?: number | null;
                    unit_price?: number | null;
                };
                Relationships: [
                ];
            };
            _fix_remito_0030_taxes: {
                Row: {
                    base_amount: number | null;
                    created_at: string | null;
                    id: string | null;
                    name: string | null;
                    organization_id: string | null;
                    product_id: string | null;
                    quote_id: string | null;
                    quote_item_id: string | null;
                    rate: number | null;
                    source: string | null;
                    tax_amount: number | null;
                    tax_code_snapshot: string | null;
                    tax_id: string | null;
                    updated_at: string | null;
                };
                ComputedFields: never;
                Insert: {
                    base_amount?: number | null;
                    created_at?: string | null;
                    id?: string | null;
                    name?: string | null;
                    organization_id?: string | null;
                    product_id?: string | null;
                    quote_id?: string | null;
                    quote_item_id?: string | null;
                    rate?: number | null;
                    source?: string | null;
                    tax_amount?: number | null;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                    updated_at?: string | null;
                };
                Update: {
                    base_amount?: number | null;
                    created_at?: string | null;
                    id?: string | null;
                    name?: string | null;
                    organization_id?: string | null;
                    product_id?: string | null;
                    quote_id?: string | null;
                    quote_item_id?: string | null;
                    rate?: number | null;
                    source?: string | null;
                    tax_amount?: number | null;
                    tax_code_snapshot?: string | null;
                    tax_id?: string | null;
                    updated_at?: string | null;
                };
                Relationships: [
                ];
            };
            agent_jobs: {
                Row: {
                    attempts: number;
                    available_at: string;
                    completed_at: string | null;
                    conversation_id: string;
                    created_at: string;
                    execution_mode: string;
                    human_delay_applied: boolean;
                    id: string;
                    integration_id: string;
                    job_type: string;
                    last_error: string | null;
                    lease_expires_at: string | null;
                    lease_token: string | null;
                    locked_at: string | null;
                    locked_by: string | null;
                    max_attempts: number;
                    organization_id: string;
                    source_message_id: string;
                    status: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    attempts?: number;
                    available_at?: string;
                    completed_at?: string | null;
                    conversation_id: string;
                    created_at?: string;
                    execution_mode?: string;
                    human_delay_applied?: boolean;
                    id?: string;
                    integration_id: string;
                    job_type?: string;
                    last_error?: string | null;
                    lease_expires_at?: string | null;
                    lease_token?: string | null;
                    locked_at?: string | null;
                    locked_by?: string | null;
                    max_attempts?: number;
                    organization_id: string;
                    source_message_id: string;
                    status?: string;
                    updated_at?: string;
                };
                Update: {
                    attempts?: number;
                    available_at?: string;
                    completed_at?: string | null;
                    conversation_id?: string;
                    created_at?: string;
                    execution_mode?: string;
                    human_delay_applied?: boolean;
                    id?: string;
                    integration_id?: string;
                    job_type?: string;
                    last_error?: string | null;
                    lease_expires_at?: string | null;
                    lease_token?: string | null;
                    locked_at?: string | null;
                    locked_by?: string | null;
                    max_attempts?: number;
                    organization_id?: string;
                    source_message_id?: string;
                    status?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "agent_jobs_conversation_integration_organization_fkey";
                        columns: [
                            "conversation_id",
                            "organization_id",
                            "integration_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_conversations";
                        referencedColumns: [
                            "id",
                            "organization_id",
                            "integration_id"
                        ];
                    },
                    {
                        foreignKeyName: "agent_jobs_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "agent_jobs_source_message_id_fkey";
                        columns: [
                            "source_message_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_messages";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            agent_runs: {
                Row: {
                    agent_job_id: string | null;
                    conversation_id: string;
                    cost_amount: number | null;
                    error: string | null;
                    finished_at: string | null;
                    id: string;
                    input_tokens: number | null;
                    integration_id: string;
                    latency_ms: number | null;
                    model: string | null;
                    organization_id: string;
                    output_tokens: number | null;
                    provider: string | null;
                    started_at: string;
                    status: string;
                    tool_calls: NonNullable<Json>;
                };
                ComputedFields: never;
                Insert: {
                    agent_job_id?: string | null;
                    conversation_id: string;
                    cost_amount?: number | null;
                    error?: string | null;
                    finished_at?: string | null;
                    id?: string;
                    input_tokens?: number | null;
                    integration_id: string;
                    latency_ms?: number | null;
                    model?: string | null;
                    organization_id: string;
                    output_tokens?: number | null;
                    provider?: string | null;
                    started_at?: string;
                    status?: string;
                    tool_calls?: NonNullable<Json>;
                };
                Update: {
                    agent_job_id?: string | null;
                    conversation_id?: string;
                    cost_amount?: number | null;
                    error?: string | null;
                    finished_at?: string | null;
                    id?: string;
                    input_tokens?: number | null;
                    integration_id?: string;
                    latency_ms?: number | null;
                    model?: string | null;
                    organization_id?: string;
                    output_tokens?: number | null;
                    provider?: string | null;
                    started_at?: string;
                    status?: string;
                    tool_calls?: NonNullable<Json>;
                };
                Relationships: [
                    {
                        foreignKeyName: "agent_runs_agent_job_id_fkey";
                        columns: [
                            "agent_job_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "agent_jobs";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "agent_runs_conversation_integration_organization_fkey";
                        columns: [
                            "conversation_id",
                            "organization_id",
                            "integration_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_conversations";
                        referencedColumns: [
                            "id",
                            "organization_id",
                            "integration_id"
                        ];
                    },
                    {
                        foreignKeyName: "agent_runs_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            conversation_cart_items: {
                Row: {
                    cart_id: string;
                    created_at: string;
                    id: string;
                    organization_id: string;
                    price_snapshot: NonNullable<Json>;
                    product_id: string;
                    product_variant_id: string | null;
                    quantity: number;
                    unit_price: number;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    cart_id: string;
                    created_at?: string;
                    id?: string;
                    organization_id: string;
                    price_snapshot?: NonNullable<Json>;
                    product_id: string;
                    product_variant_id?: string | null;
                    quantity: number;
                    unit_price: number;
                    updated_at?: string;
                };
                Update: {
                    cart_id?: string;
                    created_at?: string;
                    id?: string;
                    organization_id?: string;
                    price_snapshot?: NonNullable<Json>;
                    product_id?: string;
                    product_variant_id?: string | null;
                    quantity?: number;
                    unit_price?: number;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "conversation_cart_items_cart_organization_fkey";
                        columns: [
                            "cart_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "conversation_carts";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        foreignKeyName: "conversation_cart_items_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "conversation_cart_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "conversation_cart_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "conversation_cart_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "conversation_cart_items_product_id_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    },
                    {
                        foreignKeyName: "conversation_cart_items_product_variant_id_fkey";
                        columns: [
                            "product_variant_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "product_variants";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            conversation_carts: {
                Row: {
                    confirmed_at: string | null;
                    conversation_id: string;
                    created_at: string;
                    currency: string;
                    id: string;
                    last_source_message_id: string | null;
                    organization_id: string;
                    quote_snapshot: Json | null;
                    quoted_at: string | null;
                    status: string;
                    updated_at: string;
                    version: number;
                };
                ComputedFields: never;
                Insert: {
                    confirmed_at?: string | null;
                    conversation_id: string;
                    created_at?: string;
                    currency?: string;
                    id?: string;
                    last_source_message_id?: string | null;
                    organization_id: string;
                    quote_snapshot?: Json | null;
                    quoted_at?: string | null;
                    status?: string;
                    updated_at?: string;
                    version?: number;
                };
                Update: {
                    confirmed_at?: string | null;
                    conversation_id?: string;
                    created_at?: string;
                    currency?: string;
                    id?: string;
                    last_source_message_id?: string | null;
                    organization_id?: string;
                    quote_snapshot?: Json | null;
                    quoted_at?: string | null;
                    status?: string;
                    updated_at?: string;
                    version?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "conversation_carts_conversation_organization_fkey";
                        columns: [
                            "conversation_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_conversations";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        foreignKeyName: "conversation_carts_last_source_message_id_fkey";
                        columns: [
                            "last_source_message_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_messages";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "conversation_carts_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            remittance_cai_authorizations: {
                Row: {
                    activated_at: string | null;
                    activated_by: string | null;
                    cai: string;
                    created_at: string;
                    created_by: string | null;
                    cuit: string;
                    evidence: string;
                    expires_at: string;
                    first_number: number | null;
                    id: string;
                    issued_count: number;
                    last_number: number | null;
                    mode: string;
                    next_number: number | null;
                    organization_id: string;
                    point_of_sale: number;
                    printed_at: string;
                    printer_cuit: string;
                    printer_name: string;
                    printer_registration: string;
                    source_operation_id: string | null;
                    state: string;
                };
                ComputedFields: never;
                Insert: {
                    activated_at?: string | null;
                    activated_by?: string | null;
                    cai: string;
                    created_at?: string;
                    created_by?: string | null;
                    cuit: string;
                    evidence?: string;
                    expires_at: string;
                    first_number?: number | null;
                    id?: string;
                    issued_count?: number;
                    last_number?: number | null;
                    mode: string;
                    next_number?: number | null;
                    organization_id: string;
                    point_of_sale: number;
                    printed_at?: string;
                    printer_cuit?: string;
                    printer_name?: string;
                    printer_registration?: string;
                    source_operation_id?: string | null;
                    state?: string;
                };
                Update: {
                    activated_at?: string | null;
                    activated_by?: string | null;
                    cai?: string;
                    created_at?: string;
                    created_by?: string | null;
                    cuit?: string;
                    evidence?: string;
                    expires_at?: string;
                    first_number?: number | null;
                    id?: string;
                    issued_count?: number;
                    last_number?: number | null;
                    mode?: string;
                    next_number?: number | null;
                    organization_id?: string;
                    point_of_sale?: number;
                    printed_at?: string;
                    printer_cuit?: string;
                    printer_name?: string;
                    printer_registration?: string;
                    source_operation_id?: string | null;
                    state?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "remittance_cai_authorizations_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "remittance_cai_authorizations_source_operation_id_fkey";
                        columns: [
                            "source_operation_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "remittance_cai_operations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            remittance_cai_operations: {
                Row: {
                    created_at: string;
                    created_by: string;
                    error: string | null;
                    id: string;
                    kind: string;
                    organization_id: string;
                    params: NonNullable<Json>;
                    provider_id: string | null;
                    request_key: string;
                    result: Json | null;
                    state: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    created_by: string;
                    error?: string | null;
                    id?: string;
                    kind: string;
                    organization_id: string;
                    params: NonNullable<Json>;
                    provider_id?: string | null;
                    request_key: string;
                    result?: Json | null;
                    state?: string;
                };
                Update: {
                    created_at?: string;
                    created_by?: string;
                    error?: string | null;
                    id?: string;
                    kind?: string;
                    organization_id?: string;
                    params?: NonNullable<Json>;
                    provider_id?: string | null;
                    request_key?: string;
                    result?: Json | null;
                    state?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "remittance_cai_operations_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            remittance_fiscal_settings: {
                Row: {
                    activity_start: string;
                    address: string;
                    business_name: string;
                    cuit: string;
                    enabled: boolean;
                    gross_income: string;
                    login_cuit: string;
                    mode: string;
                    organization_id: string;
                    point_of_sale: number;
                    updated_at: string;
                    vat_condition: string;
                };
                ComputedFields: never;
                Insert: {
                    activity_start: string;
                    address: string;
                    business_name: string;
                    cuit: string;
                    enabled?: boolean;
                    gross_income: string;
                    login_cuit: string;
                    mode: string;
                    organization_id: string;
                    point_of_sale: number;
                    updated_at?: string;
                    vat_condition: string;
                };
                Update: {
                    activity_start?: string;
                    address?: string;
                    business_name?: string;
                    cuit?: string;
                    enabled?: boolean;
                    gross_income?: string;
                    login_cuit?: string;
                    mode?: string;
                    organization_id?: string;
                    point_of_sale?: number;
                    updated_at?: string;
                    vat_condition?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "remittance_fiscal_settings_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            remittance_receipts: {
                Row: {
                    created_at: string;
                    organization_id: string;
                    received_at: string | null;
                    receiver_name: string | null;
                    remittance_id: string;
                    token_hash: string;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    organization_id: string;
                    received_at?: string | null;
                    receiver_name?: string | null;
                    remittance_id: string;
                    token_hash: string;
                };
                Update: {
                    created_at?: string;
                    organization_id?: string;
                    received_at?: string | null;
                    receiver_name?: string | null;
                    remittance_id?: string;
                    token_hash?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "remittance_receipts_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "remittance_receipts_remittance_id_fkey";
                        columns: [
                            "remittance_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "order_remittances";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            whatsapp_audio_assets: {
                Row: {
                    byte_size: number | null;
                    conversation_id: string;
                    created_at: string;
                    duration_seconds: number | null;
                    error_code: string | null;
                    error_message: string | null;
                    expires_at: string;
                    integration_id: string;
                    latency_ms: number | null;
                    media_id: string | null;
                    message_id: string;
                    mime_type: string | null;
                    model: string | null;
                    organization_id: string;
                    purged_at: string | null;
                    request_id: string | null;
                    sha256: string | null;
                    status: string;
                    storage_path: string;
                    stored: boolean;
                };
                ComputedFields: never;
                Insert: {
                    byte_size?: number | null;
                    conversation_id: string;
                    created_at?: string;
                    duration_seconds?: number | null;
                    error_code?: string | null;
                    error_message?: string | null;
                    expires_at?: string;
                    integration_id: string;
                    latency_ms?: number | null;
                    media_id?: string | null;
                    message_id: string;
                    mime_type?: string | null;
                    model?: string | null;
                    organization_id: string;
                    purged_at?: string | null;
                    request_id?: string | null;
                    sha256?: string | null;
                    status?: string;
                    storage_path: string;
                    stored?: boolean;
                };
                Update: {
                    byte_size?: number | null;
                    conversation_id?: string;
                    created_at?: string;
                    duration_seconds?: number | null;
                    error_code?: string | null;
                    error_message?: string | null;
                    expires_at?: string;
                    integration_id?: string;
                    latency_ms?: number | null;
                    media_id?: string | null;
                    message_id?: string;
                    mime_type?: string | null;
                    model?: string | null;
                    organization_id?: string;
                    purged_at?: string | null;
                    request_id?: string | null;
                    sha256?: string | null;
                    status?: string;
                    storage_path?: string;
                    stored?: boolean;
                };
                Relationships: [
                    {
                        foreignKeyName: "whatsapp_audio_assets_conversation_id_organization_id_inte_fkey";
                        columns: [
                            "conversation_id",
                            "organization_id",
                            "integration_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_conversations";
                        referencedColumns: [
                            "id",
                            "organization_id",
                            "integration_id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_audio_assets_message_id_fkey";
                        columns: [
                            "message_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "whatsapp_messages";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_audio_assets_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            whatsapp_audio_upload_daily_usage: {
                Row: {
                    day: string;
                    organization_id: string;
                    upload_count: number;
                };
                ComputedFields: never;
                Insert: {
                    day: string;
                    organization_id: string;
                    upload_count: number;
                };
                Update: {
                    day?: string;
                    organization_id?: string;
                    upload_count?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "whatsapp_audio_upload_daily_usage_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            whatsapp_audio_uploads: {
                Row: {
                    actor_id: string;
                    cleanup_claimed_at: string | null;
                    conversation_id: string;
                    created_at: string;
                    declared_bytes: number;
                    expires_at: string;
                    id: string;
                    integration_id: string;
                    message_id: string | null;
                    mime_type: string;
                    organization_id: string;
                    storage_path: string;
                };
                ComputedFields: never;
                Insert: {
                    actor_id: string;
                    cleanup_claimed_at?: string | null;
                    conversation_id: string;
                    created_at?: string;
                    declared_bytes: number;
                    expires_at?: string;
                    id: string;
                    integration_id: string;
                    message_id?: string | null;
                    mime_type: string;
                    organization_id: string;
                    storage_path: string;
                };
                Update: {
                    actor_id?: string;
                    cleanup_claimed_at?: string | null;
                    conversation_id?: string;
                    created_at?: string;
                    declared_bytes?: number;
                    expires_at?: string;
                    id?: string;
                    integration_id?: string;
                    message_id?: string | null;
                    mime_type?: string;
                    organization_id?: string;
                    storage_path?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "whatsapp_audio_uploads_conversation_id_organization_id_int_fkey";
                        columns: [
                            "conversation_id",
                            "organization_id",
                            "integration_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_conversations";
                        referencedColumns: [
                            "id",
                            "organization_id",
                            "integration_id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_audio_uploads_message_id_fkey";
                        columns: [
                            "message_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_messages";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_audio_uploads_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            whatsapp_conversation_events: {
                Row: {
                    actor_user_id: string | null;
                    assigned_user_id: string | null;
                    command_id: string | null;
                    control_version: number;
                    conversation_id: string;
                    created_at: string;
                    id: string;
                    inbox_at: string | null;
                    organization_id: string;
                    reason: string | null;
                    source_message_id: string | null;
                    type: string;
                };
                ComputedFields: never;
                Insert: {
                    actor_user_id?: string | null;
                    assigned_user_id?: string | null;
                    command_id?: string | null;
                    control_version: number;
                    conversation_id: string;
                    created_at?: string;
                    id?: string;
                    inbox_at?: string | null;
                    organization_id: string;
                    reason?: string | null;
                    source_message_id?: string | null;
                    type: string;
                };
                Update: {
                    actor_user_id?: string | null;
                    assigned_user_id?: string | null;
                    command_id?: string | null;
                    control_version?: number;
                    conversation_id?: string;
                    created_at?: string;
                    id?: string;
                    inbox_at?: string | null;
                    organization_id?: string;
                    reason?: string | null;
                    source_message_id?: string | null;
                    type?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "whatsapp_conversation_events_command_id_fkey";
                        columns: [
                            "command_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_outbox";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_conversation_events_conversation_id_organization__fkey";
                        columns: [
                            "conversation_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_conversations";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_conversation_events_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_conversation_events_source_message_id_fkey";
                        columns: [
                            "source_message_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_messages";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            whatsapp_conversation_reads: {
                Row: {
                    conversation_id: string;
                    message_at: string;
                    message_id: string;
                    organization_id: string;
                    user_id: string;
                };
                ComputedFields: never;
                Insert: {
                    conversation_id: string;
                    message_at: string;
                    message_id: string;
                    organization_id: string;
                    user_id: string;
                };
                Update: {
                    conversation_id?: string;
                    message_at?: string;
                    message_id?: string;
                    organization_id?: string;
                    user_id?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "whatsapp_conversation_reads_conversation_id_organization_i_fkey";
                        columns: [
                            "conversation_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_conversations";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            whatsapp_conversations: {
                Row: {
                    assigned_user_id: string | null;
                    automation_resumed_at: string | null;
                    bot_paused_at: string | null;
                    bot_paused_by: string | null;
                    control_version: number;
                    created_at: string;
                    current_pre_sale_id: string | null;
                    customer_id: string | null;
                    customer_linked_at: string | null;
                    customer_phone: string;
                    handoff_reason: string | null;
                    human_claimed_at: string | null;
                    id: string;
                    inbox_clock: string | null;
                    integration_id: string;
                    last_customer_message_at: string | null;
                    last_message_at: string | null;
                    organization_id: string;
                    pending_order_action: Json | null;
                    pricing_context_key: string | null;
                    pricing_context_since: string | null;
                    status: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    assigned_user_id?: string | null;
                    automation_resumed_at?: string | null;
                    bot_paused_at?: string | null;
                    bot_paused_by?: string | null;
                    control_version?: number;
                    created_at?: string;
                    current_pre_sale_id?: string | null;
                    customer_id?: string | null;
                    customer_linked_at?: string | null;
                    customer_phone: string;
                    handoff_reason?: string | null;
                    human_claimed_at?: string | null;
                    id?: string;
                    inbox_clock?: string | null;
                    integration_id: string;
                    last_customer_message_at?: string | null;
                    last_message_at?: string | null;
                    organization_id: string;
                    pending_order_action?: Json | null;
                    pricing_context_key?: string | null;
                    pricing_context_since?: string | null;
                    status?: string;
                    updated_at?: string;
                };
                Update: {
                    assigned_user_id?: string | null;
                    automation_resumed_at?: string | null;
                    bot_paused_at?: string | null;
                    bot_paused_by?: string | null;
                    control_version?: number;
                    created_at?: string;
                    current_pre_sale_id?: string | null;
                    customer_id?: string | null;
                    customer_linked_at?: string | null;
                    customer_phone?: string;
                    handoff_reason?: string | null;
                    human_claimed_at?: string | null;
                    id?: string;
                    inbox_clock?: string | null;
                    integration_id?: string;
                    last_customer_message_at?: string | null;
                    last_message_at?: string | null;
                    organization_id?: string;
                    pending_order_action?: Json | null;
                    pricing_context_key?: string | null;
                    pricing_context_since?: string | null;
                    status?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "whatsapp_conversations_customer_organization_fkey";
                        columns: [
                            "customer_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "customers";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_conversations_integration_organization_fkey";
                        columns: [
                            "integration_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_integrations";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_conversations_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_conversations_pre_sale_organization_fkey";
                        columns: [
                            "current_pre_sale_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_orders";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            whatsapp_delivery_facts: {
                Row: {
                    external_message_id: string;
                    integration_id: string;
                    occurred_at: string;
                    organization_id: string;
                    status: string;
                };
                ComputedFields: never;
                Insert: {
                    external_message_id: string;
                    integration_id: string;
                    occurred_at: string;
                    organization_id: string;
                    status: string;
                };
                Update: {
                    external_message_id?: string;
                    integration_id?: string;
                    occurred_at?: string;
                    organization_id?: string;
                    status?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "whatsapp_delivery_facts_integration_id_organization_id_fkey";
                        columns: [
                            "integration_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_integrations";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    }
                ];
            };
            whatsapp_follow_ups: {
                Row: {
                    attempts: number;
                    available_at: string;
                    control_version: number;
                    conversation_id: string;
                    created_at: string;
                    decision: Json | null;
                    id: string;
                    inbound_message_id: string;
                    input_tokens: number | null;
                    integration_id: string;
                    last_error: string | null;
                    latency_ms: number | null;
                    lease_expires_at: string | null;
                    lease_token: string | null;
                    model: string | null;
                    organization_id: string;
                    output_tokens: number | null;
                    pricing_context: NonNullable<Json>;
                    reason: string | null;
                    source_message_id: string;
                    state_key: string;
                    status: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    attempts?: number;
                    available_at: string;
                    control_version: number;
                    conversation_id: string;
                    created_at?: string;
                    decision?: Json | null;
                    id?: string;
                    inbound_message_id: string;
                    input_tokens?: number | null;
                    integration_id: string;
                    last_error?: string | null;
                    latency_ms?: number | null;
                    lease_expires_at?: string | null;
                    lease_token?: string | null;
                    model?: string | null;
                    organization_id: string;
                    output_tokens?: number | null;
                    pricing_context: NonNullable<Json>;
                    reason?: string | null;
                    source_message_id: string;
                    state_key: string;
                    status?: string;
                    updated_at?: string;
                };
                Update: {
                    attempts?: number;
                    available_at?: string;
                    control_version?: number;
                    conversation_id?: string;
                    created_at?: string;
                    decision?: Json | null;
                    id?: string;
                    inbound_message_id?: string;
                    input_tokens?: number | null;
                    integration_id?: string;
                    last_error?: string | null;
                    latency_ms?: number | null;
                    lease_expires_at?: string | null;
                    lease_token?: string | null;
                    model?: string | null;
                    organization_id?: string;
                    output_tokens?: number | null;
                    pricing_context?: NonNullable<Json>;
                    reason?: string | null;
                    source_message_id?: string;
                    state_key?: string;
                    status?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "whatsapp_follow_ups_conversation_id_organization_id_integr_fkey";
                        columns: [
                            "conversation_id",
                            "organization_id",
                            "integration_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_conversations";
                        referencedColumns: [
                            "id",
                            "organization_id",
                            "integration_id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_follow_ups_inbound_message_id_organization_id_int_fkey";
                        columns: [
                            "inbound_message_id",
                            "organization_id",
                            "integration_id",
                            "conversation_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_messages";
                        referencedColumns: [
                            "id",
                            "organization_id",
                            "integration_id",
                            "conversation_id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_follow_ups_source_message_id_organization_id_inte_fkey";
                        columns: [
                            "source_message_id",
                            "organization_id",
                            "integration_id",
                            "conversation_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_messages";
                        referencedColumns: [
                            "id",
                            "organization_id",
                            "integration_id",
                            "conversation_id"
                        ];
                    }
                ];
            };
            whatsapp_integration_secrets: {
                Row: {
                    access_token_secret_ref: string;
                    app_secret_ref: string;
                    created_at: string;
                    integration_id: string;
                    updated_at: string;
                    verify_token_secret_ref: string;
                };
                ComputedFields: never;
                Insert: {
                    access_token_secret_ref: string;
                    app_secret_ref: string;
                    created_at?: string;
                    integration_id: string;
                    updated_at?: string;
                    verify_token_secret_ref: string;
                };
                Update: {
                    access_token_secret_ref?: string;
                    app_secret_ref?: string;
                    created_at?: string;
                    integration_id?: string;
                    updated_at?: string;
                    verify_token_secret_ref?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "whatsapp_integration_secrets_integration_id_fkey";
                        columns: [
                            "integration_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "whatsapp_integrations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            whatsapp_integrations: {
                Row: {
                    allow_general_for_customers: boolean;
                    business_hours: NonNullable<Json>;
                    commercial_rules: NonNullable<Json>;
                    created_at: string;
                    created_by: string | null;
                    display_phone_number: string | null;
                    follow_up: NonNullable<Json>;
                    handoff_message: string | null;
                    id: string;
                    organization_id: string;
                    phone_number_id: string;
                    pricing_mode: string;
                    response_delay_max_minutes: number;
                    response_delay_min_minutes: number;
                    responsible_user_id: string | null;
                    sales_price_list_id: string | null;
                    status: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    allow_general_for_customers?: boolean;
                    business_hours?: NonNullable<Json>;
                    commercial_rules?: NonNullable<Json>;
                    created_at?: string;
                    created_by?: string | null;
                    display_phone_number?: string | null;
                    follow_up?: NonNullable<Json>;
                    handoff_message?: string | null;
                    id?: string;
                    organization_id: string;
                    phone_number_id: string;
                    pricing_mode?: string;
                    response_delay_max_minutes?: number;
                    response_delay_min_minutes?: number;
                    responsible_user_id?: string | null;
                    sales_price_list_id?: string | null;
                    status?: string;
                    updated_at?: string;
                };
                Update: {
                    allow_general_for_customers?: boolean;
                    business_hours?: NonNullable<Json>;
                    commercial_rules?: NonNullable<Json>;
                    created_at?: string;
                    created_by?: string | null;
                    display_phone_number?: string | null;
                    follow_up?: NonNullable<Json>;
                    handoff_message?: string | null;
                    id?: string;
                    organization_id?: string;
                    phone_number_id?: string;
                    pricing_mode?: string;
                    response_delay_max_minutes?: number;
                    response_delay_min_minutes?: number;
                    responsible_user_id?: string | null;
                    sales_price_list_id?: string | null;
                    status?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "whatsapp_integrations_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_integrations_price_list_organization_fkey";
                        columns: [
                            "sales_price_list_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "sales_price_lists";
                        referencedColumns: [
                            "id",
                            "organization_id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_integrations_responsible_member_organization_fkey";
                        columns: [
                            "responsible_user_id",
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organization_members";
                        referencedColumns: [
                            "user_id",
                            "organization_id"
                        ];
                    }
                ];
            };
            whatsapp_messages: {
                Row: {
                    content: string | null;
                    conversation_id: string;
                    created_at: string;
                    delivery_status: string;
                    direction: string;
                    external_message_id: string;
                    id: string;
                    inbox_at: string | null;
                    integration_id: string;
                    message_type: string;
                    organization_id: string;
                    origin: string;
                    payload: NonNullable<Json>;
                    sender_user_id: string | null;
                    sent_at: string | null;
                    sequence_no: number;
                };
                ComputedFields: never;
                Insert: {
                    content?: string | null;
                    conversation_id: string;
                    created_at?: string;
                    delivery_status?: string;
                    direction: string;
                    external_message_id: string;
                    id?: string;
                    inbox_at?: string | null;
                    integration_id: string;
                    message_type?: string;
                    organization_id: string;
                    origin?: string;
                    payload?: NonNullable<Json>;
                    sender_user_id?: string | null;
                    sent_at?: string | null;
                    sequence_no?: number;
                };
                Update: {
                    content?: string | null;
                    conversation_id?: string;
                    created_at?: string;
                    delivery_status?: string;
                    direction?: string;
                    external_message_id?: string;
                    id?: string;
                    inbox_at?: string | null;
                    integration_id?: string;
                    message_type?: string;
                    organization_id?: string;
                    origin?: string;
                    payload?: NonNullable<Json>;
                    sender_user_id?: string | null;
                    sent_at?: string | null;
                    sequence_no?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "whatsapp_messages_conversation_integration_organization_fkey";
                        columns: [
                            "conversation_id",
                            "organization_id",
                            "integration_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_conversations";
                        referencedColumns: [
                            "id",
                            "organization_id",
                            "integration_id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_messages_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            whatsapp_outbox: {
                Row: {
                    actor_user_id: string | null;
                    attempts: number;
                    available_at: string;
                    client_request_id: string | null;
                    control_version: number | null;
                    conversation_id: string;
                    created_at: string;
                    external_message_id: string | null;
                    follow_up_id: string | null;
                    id: string;
                    integration_id: string;
                    lease_expires_at: string | null;
                    lease_token: string | null;
                    order_prompt: boolean;
                    organization_id: string;
                    origin: string;
                    pricing_context_key: string | null;
                    reason_code: string | null;
                    source_message_id: string | null;
                    status: string;
                    text: string;
                    updated_at: string;
                };
                ComputedFields: never;
                Insert: {
                    actor_user_id?: string | null;
                    attempts?: number;
                    available_at?: string;
                    client_request_id?: string | null;
                    control_version?: number | null;
                    conversation_id: string;
                    created_at?: string;
                    external_message_id?: string | null;
                    follow_up_id?: string | null;
                    id?: string;
                    integration_id: string;
                    lease_expires_at?: string | null;
                    lease_token?: string | null;
                    order_prompt?: boolean;
                    organization_id: string;
                    origin?: string;
                    pricing_context_key?: string | null;
                    reason_code?: string | null;
                    source_message_id?: string | null;
                    status?: string;
                    text: string;
                    updated_at?: string;
                };
                Update: {
                    actor_user_id?: string | null;
                    attempts?: number;
                    available_at?: string;
                    client_request_id?: string | null;
                    control_version?: number | null;
                    conversation_id?: string;
                    created_at?: string;
                    external_message_id?: string | null;
                    follow_up_id?: string | null;
                    id?: string;
                    integration_id?: string;
                    lease_expires_at?: string | null;
                    lease_token?: string | null;
                    order_prompt?: boolean;
                    organization_id?: string;
                    origin?: string;
                    pricing_context_key?: string | null;
                    reason_code?: string | null;
                    source_message_id?: string | null;
                    status?: string;
                    text?: string;
                    updated_at?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "whatsapp_outbox_channel_fkey";
                        columns: [
                            "conversation_id",
                            "organization_id",
                            "integration_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_conversations";
                        referencedColumns: [
                            "id",
                            "organization_id",
                            "integration_id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_outbox_conversation_id_fkey";
                        columns: [
                            "conversation_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_conversations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_outbox_follow_up_fkey";
                        columns: [
                            "follow_up_id",
                            "organization_id",
                            "integration_id",
                            "conversation_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "whatsapp_follow_ups";
                        referencedColumns: [
                            "id",
                            "organization_id",
                            "integration_id",
                            "conversation_id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_outbox_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_outbox_source_message_id_fkey";
                        columns: [
                            "source_message_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "whatsapp_messages";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            whatsapp_processing_usage: {
                Row: {
                    created_at: string;
                    day: string;
                    job_id: string;
                    organization_id: string;
                    reserved_seconds: number;
                };
                ComputedFields: never;
                Insert: {
                    created_at?: string;
                    day?: string;
                    job_id: string;
                    organization_id: string;
                    reserved_seconds: number;
                };
                Update: {
                    created_at?: string;
                    day?: string;
                    job_id?: string;
                    organization_id?: string;
                    reserved_seconds?: number;
                };
                Relationships: [
                    {
                        foreignKeyName: "whatsapp_processing_usage_job_id_fkey";
                        columns: [
                            "job_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "agent_jobs";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "whatsapp_processing_usage_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
        } & CotTables;
        Views: {
            price_list_items_base_unit_cost: {
                Row: {
                    cost_price: number | null;
                    currency: string | null;
                    id: string | null;
                    price_list_id: string | null;
                    product_id: string | null;
                };
                ComputedFields: never;
                Relationships: [
                    {
                        foreignKeyName: "price_list_items_list_fkey";
                        columns: [
                            "price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "price_lists";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "price_list_items_list_fkey";
                        columns: [
                            "price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "price_lists_with_status";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "price_list_items_list_fkey";
                        columns: [
                            "price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "active_price_list_id"
                        ];
                    },
                    {
                        foreignKeyName: "price_list_items_list_fkey";
                        columns: [
                            "price_list_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "active_price_list_id"
                        ];
                    },
                    {
                        foreignKeyName: "price_list_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "price_list_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "price_list_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "products_with_price_base_unit_cost";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "price_list_items_product_fkey";
                        columns: [
                            "product_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "view_stock_detail";
                        referencedColumns: [
                            "product_id"
                        ];
                    }
                ];
            };
            price_lists_with_status: {
                Row: {
                    id: string | null;
                    name: string | null;
                    status: string | null;
                    supplier_id: string | null;
                    valid_from: string | null;
                };
                ComputedFields: never;
                Insert: {
                    id?: string | null;
                    name?: string | null;
                    status?: never;
                    supplier_id?: string | null;
                    valid_from?: string | null;
                };
                Update: {
                    id?: string | null;
                    name?: string | null;
                    status?: never;
                    supplier_id?: string | null;
                    valid_from?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "price_lists_supplier_id_fkey";
                        columns: [
                            "supplier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "suppliers";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            products_with_price: {
                Row: {
                    active_price_list_id: string | null;
                    active_price_list_name: string | null;
                    active_price_list_valid_from: string | null;
                    boxes_per_pallet: number | null;
                    brand: string | null;
                    calculated_sale_price: number | null;
                    category_id: string | null;
                    cost_price: number | null;
                    created_at: string | null;
                    currency: string | null;
                    description: string | null;
                    id: string | null;
                    image_url: string | null;
                    is_active: boolean | null;
                    name: string | null;
                    organization_id: string | null;
                    profit_margin: number | null;
                    sanitary_registration: string | null;
                    sku: string | null;
                    supplier_id: string | null;
                    unit_of_measure: Database["public"]["Enums"]["unit_of_measure_type"] | null;
                    units_per_box: number | null;
                    updated_at: string | null;
                    weight_per_unit: number | null;
                };
                ComputedFields: never;
                Relationships: [
                    {
                        foreignKeyName: "products_category_id_fkey";
                        columns: [
                            "category_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "categories";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "products_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "products_supplier_id_fkey";
                        columns: [
                            "supplier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "suppliers";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            products_with_price_base_unit_cost: {
                Row: {
                    active_price_list_id: string | null;
                    active_price_list_name: string | null;
                    active_price_list_valid_from: string | null;
                    boxes_per_pallet: number | null;
                    brand: string | null;
                    calculated_sale_price: number | null;
                    category_id: string | null;
                    cost_price: number | null;
                    created_at: string | null;
                    currency: string | null;
                    description: string | null;
                    id: string | null;
                    image_url: string | null;
                    is_active: boolean | null;
                    name: string | null;
                    organization_id: string | null;
                    profit_margin: number | null;
                    sanitary_registration: string | null;
                    sku: string | null;
                    supplier_id: string | null;
                    unit_of_measure: Database["public"]["Enums"]["unit_of_measure_type"] | null;
                    units_per_box: number | null;
                    updated_at: string | null;
                    weight_per_unit: number | null;
                };
                ComputedFields: never;
                Relationships: [
                    {
                        foreignKeyName: "products_category_id_fkey";
                        columns: [
                            "category_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "categories";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "products_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "products_supplier_id_fkey";
                        columns: [
                            "supplier_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "suppliers";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            view_stock_detail: {
                Row: {
                    brand: string | null;
                    category_name: string | null;
                    description: string | null;
                    image_url: string | null;
                    is_active: boolean | null;
                    min_stock: number | null;
                    organization_id: string | null;
                    product_id: string | null;
                    product_name: string | null;
                    profit_margin: number | null;
                    sale_price: number | null;
                    sku: string | null;
                    supplier_name: string | null;
                    total_stock: number | null;
                    unit_of_measure: Database["public"]["Enums"]["unit_of_measure_type"] | null;
                };
                ComputedFields: never;
                Relationships: [
                    {
                        foreignKeyName: "products_organization_id_fkey";
                        columns: [
                            "organization_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "organizations";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
        };
        Functions: {
            register_bulk_withholding_payments: {
                Args: {
                    p_org_id: string;
                    p_customer_id: string;
                    p_group_id: string;
                    p_payments: Json;
                    p_excess_amount?: number;
                    p_notes?: string | null;
                };
                Returns: Json;
            };
            mutate_payable_settlement: {
                Args: { p_org_id: string; p_account_id: string; p_payment_id: string; p_action: string; p_payment?: Json; p_expected_pending?: number | null };
                Returns: Json;
            };
            register_bulk_payable_settlements: {
                Args: { p_org_id: string; p_supplier_id: string; p_group_id: string; p_payments: Json; p_excess_amount?: number };
                Returns: Json;
            };
            mutate_receivable_withholding_payment: {
                Args: {
                    p_org_id: string;
                    p_account_id: string;
                    p_payment_id: string;
                    p_action: string;
                    p_payment?: Json;
                    p_credit_ids?: string[];
                    p_expected_pending?: number | null;
                };
                Returns: Json;
            };
            accept_organization_invitation: {
                Args: {
                    lookup_invitation_token: string;
                    p_user_id: string;
                };
                Returns: Json;
            };
            apply_atomic_purchase_receipt: {
                Args: {
                    p_close: boolean;
                    p_fiscal?: Json;
                    p_items: Json;
                    p_org_id: string;
                    p_purchase_order_id: string;
                    p_receipt_id: string;
                };
                Returns: boolean;
            };
            apply_credit_note_to_receivable: {
                Args: {
                    p_credit_note_id: string;
                    p_organization_id: string;
                };
                Returns: Json;
            };
            apply_sales_advance_credit: {
                Args: {
                    p_advance_id: string;
                };
                Returns: {
                    advance_status: string;
                    application_id: string;
                    applied_amount: number;
                    pending_balance: number;
                }[];
            };
            apply_stock_reentries: {
                Args: {
                    p_actor_id: string;
                    p_allow_default_fallback?: boolean;
                    p_entries: Json;
                    p_org_id: string;
                };
                Returns: string[];
            };
            apply_warehouse_purchase_receipt: {
                Args: {
                    p_close: boolean;
                    p_fiscal?: Json;
                    p_items: Json;
                    p_org_id: string;
                    p_purchase_order_id: string;
                    p_receipt_id: string;
                    p_warehouse_id: string;
                };
                Returns: boolean;
            };
            apply_warehouse_stock_movement: {
                Args: {
                    p_lot_id: string;
                    p_org_id: string;
                    p_product_id: string;
                    p_quantity: number;
                    p_reason?: string;
                    p_source?: string;
                    p_type: Database["public"]["Enums"]["stock_movement_type"];
                    p_unit_quantity?: number;
                    p_warehouse_id: string;
                };
                Returns: string;
            };
            archive_commercial_visits: {
                Args: Record<PropertyKey, never>;
                Returns: undefined;
            };
            archive_old_notifications: {
                Args: Record<PropertyKey, never>;
                Returns: number;
            };
            assert_inventory_warehouse_access: {
                Args: {
                    p_org_id: string;
                    p_warehouse_id: string;
                };
                Returns: undefined;
            };
            assert_meli_accounting_access: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                };
                Returns: boolean;
            };
            assert_meli_accounting_preparation_cleanup_access: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                };
                Returns: boolean;
            };
            assert_meli_commercial_write: {
                Args: {
                    p_org_id: string;
                    p_sale_id: string;
                };
                Returns: undefined;
            };
            assert_meli_payment_access: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                    p_write: boolean;
                };
                Returns: boolean;
            };
            assert_meli_sale_dispatch_capacity: {
                Args: {
                    p_amount: number;
                    p_currency: string;
                    p_kind: string;
                    p_org_id: string;
                    p_origin_id: string;
                    p_sale_id: string;
                };
                Returns: undefined;
            };
            assert_meli_usd_allocation_rounding: {
                Args: {
                    p_amount: number;
                    p_currency: string;
                    p_kind: string;
                    p_org_id: string;
                    p_origin_id: string;
                    p_payload: Json;
                    p_sale_id: string;
                };
                Returns: undefined;
            };
            assert_order_has_no_issued_remittances: {
                Args: {
                    p_order_id: string;
                    p_org_id: string;
                };
                Returns: undefined;
            };
            assert_stock_reentry_destination: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                    p_warehouse_id: string;
                };
                Returns: undefined;
            };
            assert_supplier_invoice_write: {
                Args: {
                    p_creator?: string;
                    p_org: string;
                    p_require_visibility?: boolean;
                };
                Returns: undefined;
            };
            assert_warehouse_admin: {
                Args: {
                    p_org_id: string;
                };
                Returns: undefined;
            };
            begin_meli_fiscal_dispatch: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                    p_preparation_id: string;
                    p_request_payload: Json;
                };
                Returns: {
                    dispatch_status: string;
                    idempotent: boolean;
                    journal_entry_id: string;
                }[];
            };
            begin_meli_payment_dispatch: {
                Args: {
                    p_actor_id: string;
                    p_component_key: string;
                    p_org_id: string;
                    p_preparation_id: string;
                    p_request_key: string;
                    p_request_payload: Json;
                };
                Returns: {
                    dispatch_status: string;
                    idempotent: boolean;
                    journal_entry_id: string;
                }[];
            };
            calculate_habitual_purchase_cost: {
                Args: {
                    p_discount_1?: number;
                    p_discount_2?: number;
                    p_discount_3?: number;
                    p_discount_4?: number;
                    p_discount_5?: number;
                    p_list_price: number;
                    p_method: Database["public"]["Enums"]["purchase_discount_method"];
                };
                Returns: number;
            };
            can_access_sales_pricing: {
                Args: {
                    p_org_id: string;
                    p_write: boolean;
                };
                Returns: boolean;
            };
            can_access_warehouse: {
                Args: {
                    p_org_id: string;
                    p_warehouse_id: string;
                };
                Returns: boolean;
            };
            can_manage_all_supplier_invoices: {
                Args: {
                    p_organization_id: string;
                };
                Returns: boolean;
            };
            can_manage_category_inventory: {
                Args: {
                    p_organization_id: string;
                };
                Returns: boolean;
            };
            can_manage_commercial_ai: {
                Args: {
                    p_org_id: string;
                };
                Returns: boolean;
            };
            can_manage_customer_groups: {
                Args: {
                    p_organization_id: string;
                };
                Returns: boolean;
            };
            can_manage_sales_advance: {
                Args: {
                    p_organization_id: string;
                };
                Returns: boolean;
            };
            can_manage_supplier_invoices: {
                Args: {
                    p_organization_id: string;
                };
                Returns: boolean;
            };
            can_read_chess_purchase_history: {
                Args: {
                    p_org: string;
                };
                Returns: boolean;
            };
            can_read_lot_purchase_cost: {
                Args: {
                    p_snapshot_id: string;
                };
                Returns: boolean;
            };
            can_read_order_remittance_batch: {
                Args: {
                    p_batch_id: string;
                };
                Returns: boolean;
            };
            can_read_supplier_invoice: {
                Args: {
                    p_created_by: string;
                    p_organization_id: string;
                };
                Returns: boolean;
            };
            can_use_commercial_ai: {
                Args: {
                    p_org_id: string;
                };
                Returns: boolean;
            };
            can_view_category_accounting_rules: {
                Args: {
                    p_organization_id: string;
                };
                Returns: boolean;
            };
            cancel_meli_accounting_payment_preparation: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                    p_preparation_id: string;
                };
                Returns: {
                    idempotent: boolean;
                    preparation_id: string;
                }[];
            };
            cancel_own_sales_quote_request: {
                Args: {
                    p_observation: string;
                    p_request_id: string;
                };
                Returns: undefined;
            };
            capture_pre_sale_creation_snapshot: {
                Args: {
                    p_org_id: string;
                    p_sale_id: string;
                };
                Returns: undefined;
            };
            capture_purchase_cost_list_snapshots: {
                Args: {
                    p_order_id: string;
                    p_org_id: string;
                };
                Returns: undefined;
            };
            capture_received_lot_cost: {
                Args: {
                    p_item_id: string;
                    p_lot_id: string;
                    p_org_id: string;
                    p_quantity: number;
                    p_receipt_id: string;
                };
                Returns: undefined;
            };
            case_aware_line_amount: {
                Args: {
                    p_product_id: string;
                    p_quantity: number;
                    p_unit_price: number;
                };
                Returns: number;
            };
            chess_history_group_rows: {
                Args: {
                    p_from?: string;
                    p_kind: string;
                    p_org: string;
                    p_party_keys?: string[];
                    p_search?: string;
                    p_to?: string;
                    p_type?: string;
                };
                Returns: {
                    classification: string;
                    currency: string;
                    document_code: string;
                    document_date: string;
                    document_name: string;
                    id: string;
                    party_key: string;
                    party_name: string;
                    payment_references: string[];
                    printed_number: string;
                    purchase_amount: number;
                    settlement_label: string;
                    signed_amount: number;
                    total_amount: number;
                }[];
            };
            cleanup_supplier_invoice_payable: {
                Args: {
                    p_previous_origin: string;
                    p_purchase_order_id: string;
                };
                Returns: undefined;
            };
            commercial_location_approve: {
                Args: {
                    p_customer: string;
                    p_org: string;
                };
                Returns: undefined;
            };
            commercial_location_decide: {
                Args: {
                    p_approve: boolean;
                    p_org: string;
                    p_proposal: string;
                    p_reason: string;
                };
                Returns: undefined;
            };
            commercial_location_propose: {
                Args: {
                    p_accuracy: number;
                    p_lat: number;
                    p_lng: number;
                    p_method: string;
                    p_org: string;
                    p_visit: string;
                };
                Returns: string;
            };
            commercial_location_reject: {
                Args: {
                    p_customer: string;
                    p_org: string;
                };
                Returns: undefined;
            };
            commercial_route_add_site_visit: {
                Args: {
                    p_customer: string;
                    p_org: string;
                    p_route: string;
                    p_site: string;
                };
                Returns: string;
            };
            commercial_route_add_visit: {
                Args: {
                    p_customer: string;
                    p_org: string;
                    p_route: string;
                };
                Returns: string;
            };
            commercial_route_admin_list: {
                Args: {
                    p_org: string;
                };
                Returns: Json;
            };
            commercial_route_close: {
                Args: {
                    p_org: string;
                    p_reasons: Json;
                    p_route: string;
                };
                Returns: undefined;
            };
            commercial_route_create: {
                Args: {
                    p_day: string;
                    p_org: string;
                };
                Returns: string;
            };
            commercial_route_day: {
                Args: {
                    p_day: string;
                    p_org: string;
                };
                Returns: Json;
            };
            commercial_route_reopen: {
                Args: {
                    p_org: string;
                    p_route: string;
                };
                Returns: undefined;
            };
            commercial_route_reorder: {
                Args: {
                    p_org: string;
                    p_route: string;
                    p_visits: string[];
                };
                Returns: undefined;
            };
            commercial_site_admin_day: {
                Args: {
                    p_day: string;
                    p_org: string;
                };
                Returns: Json;
            };
            commercial_site_assign_delivery: {
                Args: {
                    p_org: string;
                    p_remittance: string;
                    p_sale: string;
                    p_sheet: string;
                    p_site: string;
                };
                Returns: undefined;
            };
            commercial_site_catalog: {
                Args: {
                    p_customer?: string;
                    p_org: string;
                };
                Returns: Json;
            };
            commercial_site_document_history: {
                Args: {
                    p_org: string;
                    p_visit: string;
                };
                Returns: Json;
            };
            commercial_site_location_decide: {
                Args: {
                    p_approve: boolean;
                    p_org: string;
                    p_proposal: string;
                    p_reason: string;
                };
                Returns: undefined;
            };
            commercial_site_location_propose: {
                Args: {
                    p_accuracy: number;
                    p_address: string;
                    p_city: string;
                    p_lat: number;
                    p_lng: number;
                    p_method: string;
                    p_org: string;
                    p_visit: string;
                };
                Returns: string;
            };
            commercial_site_proposal_decide: {
                Args: {
                    p_approve: boolean;
                    p_org: string;
                    p_proposal: string;
                    p_reason: string;
                };
                Returns: undefined;
            };
            commercial_site_proposal_queue: {
                Args: {
                    p_customer?: string;
                    p_org: string;
                };
                Returns: Json;
            };
            commercial_site_propose_from_customer: {
                Args: {
                    p_address: string;
                    p_city: string;
                    p_customer: string;
                    p_lat: number;
                    p_lng: number;
                    p_name: string;
                    p_org: string;
                    p_postal_code: string;
                    p_site: string;
                };
                Returns: string;
            };
            commercial_site_review_queue: {
                Args: {
                    p_org: string;
                };
                Returns: Json;
            };
            commercial_site_route_day: {
                Args: {
                    p_day: string;
                    p_org: string;
                };
                Returns: Json;
            };
            commercial_site_save: {
                Args: {
                    p_active: boolean;
                    p_address: string;
                    p_city: string;
                    p_customer: string;
                    p_lat: number;
                    p_lng: number;
                    p_name: string;
                    p_notes: string;
                    p_org: string;
                    p_site: string;
                };
                Returns: string;
            };
            commercial_site_save_with_postcode: {
                Args: {
                    p_active: boolean;
                    p_address: string;
                    p_city: string;
                    p_customer: string;
                    p_lat: number;
                    p_lng: number;
                    p_name: string;
                    p_notes: string;
                    p_org: string;
                    p_postal_code: string;
                    p_site: string;
                };
                Returns: string;
            };
            commercial_visit_add: {
                Args: {
                    p_customer: string;
                    p_day: string;
                    p_org: string;
                };
                Returns: string;
            };
            commercial_visit_admin_day: {
                Args: {
                    p_day: string;
                    p_org: string;
                };
                Returns: Json;
            };
            commercial_visit_checkin: {
                Args: {
                    p_accuracy?: number;
                    p_lat?: number;
                    p_lng?: number;
                    p_manual?: boolean;
                    p_org: string;
                    p_visit: string;
                };
                Returns: undefined;
            };
            commercial_visit_confirm: {
                Args: {
                    p_accuracy: number;
                    p_lat: number;
                    p_lng: number;
                    p_manual: boolean;
                    p_none: boolean;
                    p_orders: string[];
                    p_org: string;
                    p_quotes: string[];
                    p_visit: string;
                };
                Returns: undefined;
            };
            commercial_visit_correct: {
                Args: {
                    p_org: string;
                    p_reason: string;
                    p_visit: string;
                };
                Returns: undefined;
            };
            commercial_visit_day: {
                Args: {
                    p_day: string;
                    p_org: string;
                };
                Returns: Json;
            };
            commercial_visit_document_candidates: {
                Args: {
                    p_org: string;
                    p_visit: string;
                };
                Returns: Json;
            };
            commercial_visit_document_history: {
                Args: {
                    p_org: string;
                    p_visit: string;
                };
                Returns: Json;
            };
            commercial_visit_link_document: {
                Args: {
                    p_document: string;
                    p_org: string;
                    p_origin?: string;
                    p_type: string;
                    p_visit: string;
                };
                Returns: undefined;
            };
            commercial_visit_link_later: {
                Args: {
                    p_document: string;
                    p_org: string;
                    p_type: string;
                    p_visit: string;
                };
                Returns: undefined;
            };
            commercial_visit_review: {
                Args: {
                    p_confirm: boolean;
                    p_org: string;
                    p_visit: string;
                };
                Returns: undefined;
            };
            commercial_visit_review_queue: {
                Args: {
                    p_org: string;
                };
                Returns: Json;
            };
            commit_mercadolibre_payment: {
                Args: {
                    p_actor_id: string;
                    p_idempotency_key: string;
                    p_org_id: string;
                    p_payload: Json;
                };
                Returns: {
                    idempotent: boolean;
                    payment_id: string;
                    payment_status: string;
                }[];
            };
            commit_mercadolibre_return: {
                Args: {
                    p_actor_id: string;
                    p_idempotency_key: string;
                    p_org_id: string;
                    p_payload: Json;
                };
                Returns: {
                    idempotent: boolean;
                    return_id: string;
                }[];
            };
            commit_mercadolibre_sale: {
                Args: {
                    p_actor_id: string;
                    p_idempotency_key: string;
                    p_org_id: string;
                    p_payload: Json;
                };
                Returns: {
                    idempotent: boolean;
                    sale_id: string;
                }[];
            };
            commit_mercadolibre_sale_internal: {
                Args: {
                    p_actor_id: string;
                    p_idempotency_key: string;
                    p_org_id: string;
                    p_payload: Json;
                };
                Returns: {
                    idempotent: boolean;
                    sale_id: string;
                }[];
            };
            commit_mercadolibre_sale_with_input_replay: {
                Args: {
                    p_actor_id: string;
                    p_idempotency_key: string;
                    p_org_id: string;
                    p_payload: Json;
                };
                Returns: {
                    idempotent: boolean;
                    sale_id: string;
                }[];
            };
            commit_order_remittance_documents: {
                Args: {
                    p_actor_id: string;
                    p_automatic_numbering: boolean;
                    p_documents: Json;
                    p_expected_source_fingerprint: string;
                    p_idempotency_key: string;
                    p_order_ids: string[];
                    p_org_id: string;
                    p_parent_order_id: string;
                };
                Returns: {
                    batch_id: string;
                    document_number: string;
                    document_position: number;
                    remittance_id: string;
                }[];
            };
            complete_purchase_receipt: {
                Args: {
                    p_org_id: string;
                    p_receipt_id: string;
                };
                Returns: undefined;
            };
            confirm_lot_purchase_invoice_cost: {
                Args: {
                    p_expected_confirmed_at?: string;
                    p_internal_tax_amount: number;
                    p_invoice_line_reference: string;
                    p_net_amount: number;
                    p_reason?: string;
                    p_snapshot_id: string;
                    p_supplier_invoice_id: string;
                    p_vat_amount: number;
                };
                Returns: undefined;
            };
            confirm_meli_fiscal_dispatch: {
                Args: {
                    p_actor_id: string;
                    p_journal_entry_id: string;
                    p_org_id: string;
                    p_preparation_id: string;
                    p_request_key: string;
                    p_request_payload: Json;
                };
                Returns: {
                    dispatch_status: string;
                    idempotent: boolean;
                    journal_entry_id: string;
                }[];
            };
            confirm_meli_payment_dispatch: {
                Args: {
                    p_actor_id: string;
                    p_component_key: string;
                    p_journal_entry_id: string;
                    p_org_id: string;
                    p_preparation_id: string;
                    p_request_key: string;
                    p_request_payload: Json;
                };
                Returns: {
                    dispatch_status: string;
                    idempotent: boolean;
                    journal_entry_id: string;
                }[];
            };
            confirm_meli_payment_reversal_component: {
                Args: {
                    p_actor_id: string;
                    p_component_key: string;
                    p_org_id: string;
                    p_payment_id: string;
                    p_request_key: string;
                    p_reservation_id: string;
                    p_reversal_entry_id: string;
                };
                Returns: {
                    idempotent: boolean;
                }[];
            };
            save_inventory_product_catalog: {
                Args: { p_org_id: string; p_product: Json; p_details: Json; p_product_id?: string; p_variants?: Json; p_tax_ids?: string[] };
                Returns: Database["public"]["Tables"]["products"]["Row"][];
                SetofOptions: { from: "*"; to: "products"; isOneToOne: false; isSetofReturn: true };
            };
            create_inventory_product: {
                Args: {
                    p_org_id: string;
                    p_product: Json;
                    p_tax_ids?: string[];
                    p_variants?: Json;
                };
                Returns: {
                    is_alcoholic: boolean | null;
                    is_mobile_enabled: boolean | null;
                    box_barcode: string | null;
                    box_presentation_id: string | null;
                    unit_presentation_id: string | null;
                    content_unit: Database["public"]["Enums"]["product_content_unit"] | null;
                    content_per_unit: number | null;
                    content_per_box: number | null;
                    weight_per_box: number | null;
                    original_created_at: string | null;
                    accounting_account_code: string | null;
                    accounting_account_name: string | null;
                    barcode: string | null;
                    boxes_per_pallet: number | null;
                    brand: string | null;
                    can_buy: boolean;
                    can_produce: boolean;
                    can_sell: boolean;
                    category_id: string | null;
                    cot_nomenclator_code: string | null;
                    cot_unit_code: number | null;
                    created_at: string | null;
                    description: string | null;
                    has_variants: boolean;
                    id: string;
                    image_url: string | null;
                    is_active: boolean | null;
                    min_stock: number | null;
                    name: string;
                    organization_id: string;
                    parent_id: string | null;
                    profit_margin: number | null;
                    sale_price: number | null;
                    sanitary_registration: string | null;
                    sku: string;
                    supplier_id: string | null;
                    tracks_stock_units: boolean | null;
                    unit_of_measure: Database["public"]["Enums"]["unit_of_measure_type"];
                    units_per_box: number | null;
                    updated_at: string | null;
                    variant_attributes: Json | null;
                    weight_per_unit: number | null;
                }[];
                SetofOptions: {
                    from: "*";
                    to: "products";
                    isOneToOne: false;
                    isSetofReturn: true;
                };
            };
            create_offline_pre_sale_atomic: {
                Args: {
                    p_actor_user_id: string;
                    p_command: Json;
                };
                Returns: {
                    duplicate: boolean;
                    sales_order_id: string;
                }[];
            } | {
                Args: {
                    p_command: Json;
                };
                Returns: {
                    duplicate: boolean;
                    sales_order_id: string;
                }[];
            };
            create_organization_invitation: {
                Args: {
                    p_invitation_type?: Database["public"]["Enums"]["invitation_type"];
                    p_invited_email: string;
                    p_is_owner?: boolean;
                    p_organization_id: string;
                    p_role_id: string;
                };
                Returns: Json;
            };
            create_sales_quote_request: {
                Args: {
                    p_items: Json;
                    p_request: Json;
                };
                Returns: string;
            };
            create_sales_quote_request_idempotent: {
                Args: {
                    p_idempotency_key: string;
                    p_items: Json;
                    p_request: Json;
                };
                Returns: {
                    duplicate: boolean;
                    request_id: string;
                }[];
            };
            create_sales_quote_request_with_day: {
                Args: {
                    p_items: Json;
                    p_request: Json;
                };
                Returns: string;
            };
            create_stock_transfer: {
                Args: {
                    p_actor_id: string;
                    p_destination_warehouse_id: string;
                    p_items: Json;
                    p_organization_id: string;
                    p_reason: string;
                    p_source_warehouse_id: string;
                };
                Returns: string;
            };
            create_supplier_invoice_with_payable: {
                Args: {
                    p_invoice: Json;
                    p_org_id: string;
                    p_purchase_order_ids?: string[];
                };
                Returns: {
                    created_at: string;
                    created_by: string | null;
                    currency: string;
                    due_date: string | null;
                    exchange_rate: number | null;
                    id: string;
                    invoice_date: string;
                    invoice_filename: string | null;
                    invoice_number: string;
                    invoice_pdf_url: string | null;
                    invoice_type: string;
                    legacy_account_payable_id: string | null;
                    notes: string | null;
                    organization_id: string;
                    payable_model: string;
                    point_of_sale: string | null;
                    purchase_order_id: string | null;
                    status: string;
                    subtotal_amount: number;
                    supplier_id: string;
                    tax_amount: number;
                    total_amount: number;
                    updated_at: string;
                }[];
                SetofOptions: {
                    from: "*";
                    to: "supplier_invoices";
                    isOneToOne: false;
                    isSetofReturn: true;
                };
            };
            defer_sales_advance_final_receivable: {
                Args: {
                    p_advance_id: string;
                };
                Returns: string;
            };
            delete_supplier_invoice_atomic: {
                Args: {
                    p_invoice_id: string;
                    p_previous_origin?: string;
                };
                Returns: undefined;
            };
            finalize_debit_note_authorization: {
                Args: {
                    p_associated_point_of_sale: number;
                    p_associated_voucher_date: string;
                    p_associated_voucher_number: number;
                    p_associated_voucher_type_code: number;
                    p_cae: string;
                    p_cae_expires_at: string;
                    p_debit_note_id: string;
                    p_organization_id: string;
                    p_point_of_sale: number;
                    p_request_json: Json;
                    p_response_json: Json;
                    p_voucher_number: number;
                    p_voucher_type_code: number;
                };
                Returns: Json;
            };
            finalize_meli_payment_reversal: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                    p_payment_id: string;
                    p_reservation_id: string;
                };
                Returns: {
                    idempotent: boolean;
                    payment_id: string;
                }[];
            };
            finalize_order_remittance_dispatch_internal: {
                Args: {
                    p_actor_id: string;
                    p_automatic_numbering: boolean;
                    p_documents: Json;
                    p_expected_source_fingerprint: string;
                    p_idempotency_key: string;
                    p_order_ids: string[];
                    p_org_id: string;
                    p_parent_order_id: string;
                };
                Returns: {
                    batch_id: string;
                    document_number: string;
                    document_position: number;
                    remittance_id: string;
                }[];
            };
            finalize_purchase_receipt_order: {
                Args: {
                    p_org_id: string;
                    p_receipt_id: string;
                };
                Returns: undefined;
            };
            generate_credit_note_number: {
                Args: {
                    org_id: string;
                };
                Returns: string;
            };
            generate_debit_note_number: {
                Args: {
                    org_id: string;
                };
                Returns: string;
            };
            generate_order_number: {
                Args: {
                    p_org_id: string;
                };
                Returns: number;
            };
            generate_receipt_number: {
                Args: {
                    p_org_id: string;
                };
                Returns: string;
            };
            generate_remittance_number: {
                Args: {
                    org_id: string;
                };
                Returns: string;
            };
            generate_token: {
                Args: {
                    length: number;
                };
                Returns: string;
            };
            get_cash_flow_projection: {
                Args: {
                    p_customer_id?: string;
                    p_org_id: string;
                    p_supplier_id?: string;
                    p_weeks_lookahead?: number;
                };
                Returns: Json;
            };
            get_chess_history_group_documents: {
                Args: {
                    p_from?: string;
                    p_kind: string;
                    p_limit?: number;
                    p_offset?: number;
                    p_org: string;
                    p_party_keys?: string[];
                    p_search?: string;
                    p_to?: string;
                    p_type?: string;
                };
                Returns: Json;
            };
            get_chess_history_groups: {
                Args: {
                    p_from?: string;
                    p_kind: string;
                    p_limit?: number;
                    p_offset?: number;
                    p_org: string;
                    p_search?: string;
                    p_to?: string;
                    p_type?: string;
                };
                Returns: Json;
            };
            get_control_tower_kpis: {
                Args: {
                    p_customer_id?: string;
                    p_end_date: string;
                    p_org_id: string;
                    p_start_date: string;
                    p_supplier_id?: string;
                };
                Returns: Json;
            };
            get_current_user_warehouse_scope: {
                Args: Record<PropertyKey, never>;
                Returns: {
                    organization_id: string;
                    warehouse_id: string;
                }[];
            };
            get_financial_balance: {
                Args: {
                    p_customer_id?: string;
                    p_end_date: string;
                    p_org_id: string;
                    p_start_date: string;
                    p_supplier_id?: string;
                };
                Returns: Json;
            };
            get_inventory_stock_balances: {
                Args: {
                    p_org_id: string;
                    p_product_ids: string[];
                    p_warehouse_id?: string;
                };
                Returns: {
                    product_id: string;
                    quantity_available: number;
                    unit_quantity_available: number;
                }[];
            };
            get_inventory_stock_metrics: {
                Args: {
                    p_org_id: string;
                    p_warehouse_id?: string;
                };
                Returns: Json;
            };
            get_inventory_stock_read_context: {
                Args: {
                    p_org_id: string;
                };
                Returns: {
                    can_read_inventory: boolean;
                    can_read_mercadolibre: boolean;
                    can_view_costs: boolean;
                }[];
            };
            get_meli_fiscal_accounting_preparation: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                    p_origin_id: string;
                    p_origin_type: string;
                    p_sale_id: string;
                };
                Returns: {
                    created_at: string;
                    created_by: string;
                    preparation_id: string;
                    request_key: string;
                    source_snapshot: Json;
                }[];
            };
            get_meli_fiscal_dispatch_for_recovery: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                    p_origin_id: string;
                    p_origin_type: string;
                    p_sale_id: string;
                };
                Returns: {
                    dispatch_status: string;
                    initiated_at: string;
                    initiated_by: string;
                    journal_entry_id: string;
                    published_at: string;
                    published_by: string;
                    request_key: string;
                    request_payload: Json;
                }[];
            };
            get_meli_payment_dispatch_for_recovery: {
                Args: {
                    p_actor_id: string;
                    p_component_key: string;
                    p_org_id: string;
                    p_payment_id: string;
                    p_preparation_id: string;
                };
                Returns: {
                    dispatch_status: string;
                    initiated_at: string;
                    initiated_by: string;
                    journal_entry_id: string;
                    published_at: string;
                    published_by: string;
                    request_key: string;
                    request_payload: Json;
                }[];
            };
            get_meli_payment_dispatch_source: {
                Args: {
                    p_actor_id: string;
                    p_component_key: string;
                    p_org_id: string;
                    p_payment_id: string;
                    p_preparation_id: string;
                };
                Returns: {
                    component_amount: string;
                    credit_account: Json;
                    currency: string;
                    debit_account: Json;
                    payment_date: string;
                    payment_status: string;
                    preparation_status: string;
                    sale_id: string;
                }[];
            };
            get_meli_payment_reversal_reservation: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                    p_payment_id: string;
                };
                Returns: {
                    components: Json;
                    created_at: string;
                    created_by: string;
                    finalized_at: string;
                    finalized_by: string;
                    payment_status: string;
                    preparation_id: string;
                    reason: string;
                    request_key: string;
                    reservation_id: string;
                    reversal_date: string;
                    reversal_description: string;
                    status: string;
                }[];
            };
            get_meli_sale_accounting_review: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                    p_sale_id: string;
                };
                Returns: Json;
            };
            get_mercadolibre_payment_sale: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                    p_sale_id: string;
                };
                Returns: {
                    arca_status: string;
                    buyer_name: string;
                    collected_amount: number;
                    collection_status: string;
                    currency: string;
                    fiscal_receiver_snapshot: Json;
                    has_payment_history: boolean;
                    invoice_number: string;
                    marketplace_order_number: string;
                    outstanding_amount: number;
                    sale_date: string;
                    sale_id: string;
                    sale_number: number;
                    sale_status: string;
                    total_amount: number;
                    warehouse_id: string;
                    warehouse_name: string;
                }[];
            };
            get_notifications: {
                Args: {
                    p_limit?: number;
                    p_org_slug: string;
                };
                Returns: {
                    archived: boolean | null;
                    body: string;
                    created_at: string | null;
                    data: Json | null;
                    id: string;
                    is_read: boolean | null;
                    link: string | null;
                    organization_id: string;
                    read_at: string | null;
                    title: string;
                    type: string;
                    user_id: string;
                }[];
                SetofOptions: {
                    from: "*";
                    to: "notifications";
                    isOneToOne: false;
                    isSetofReturn: true;
                };
            };
            get_offline_pre_sale_replay_result: {
                Args: {
                    p_command: Json;
                };
                Returns: {
                    sales_order_id: string;
                }[];
            };
            get_order_status_board: {
                Args: {
                    p_customer_id?: string;
                    p_end_date: string;
                    p_org_id: string;
                    p_start_date: string;
                };
                Returns: Json;
            };
            get_org_activity_metrics: {
                Args: {
                    p_org_slug: string;
                };
                Returns: Json;
            };
            get_organization_members_with_users: {
                Args: {
                    org_slug_param: string;
                };
                Returns: {
                    base_commission_rate: number;
                    email: string;
                    full_name: string;
                    is_active: boolean;
                    is_owner: boolean;
                    member_created_at: string;
                    organization_id: string;
                    role_id: string;
                    role_key: string;
                    role_name: string;
                    user_id: string;
                }[];
            };
            get_payable_invoice_documents: {
                Args: {
                    p_org_id: string;
                };
                Returns: {
                    account_payable_id: string;
                    invoice_date: string;
                    invoice_number: string;
                    invoice_type: string;
                    point_of_sale: string;
                    purchase_orders: Json;
                    supplier_invoice_id: string;
                }[];
            };
            get_profitability_metrics: {
                Args: {
                    p_date_from: string;
                    p_date_to: string;
                    p_group_by: string;
                    p_org_id: string;
                };
                Returns: {
                    currency: string;
                    label: string;
                    margin_percent: number;
                    order_count: number;
                    profit: number;
                    profit_usd: number;
                    revenue: number;
                    revenue_usd: number;
                }[];
            };
            get_stock_health_alerts: {
                Args: {
                    p_org_id: string;
                    p_slow_moving_days?: number;
                    p_supplier_id?: string;
                };
                Returns: Json;
            };
            get_top_performers: {
                Args: {
                    p_end_date: string;
                    p_org_id: string;
                    p_start_date: string;
                };
                Returns: Json;
            };
            get_unread_notification_count: {
                Args: {
                    p_org_slug: string;
                };
                Returns: number;
            };
            get_unread_notifications: {
                Args: {
                    p_limit?: number;
                    p_org_slug: string;
                };
                Returns: {
                    archived: boolean | null;
                    body: string;
                    created_at: string | null;
                    data: Json | null;
                    id: string;
                    is_read: boolean | null;
                    link: string | null;
                    organization_id: string;
                    read_at: string | null;
                    title: string;
                    type: string;
                    user_id: string;
                }[];
                SetofOptions: {
                    from: "*";
                    to: "notifications";
                    isOneToOne: false;
                    isSetofReturn: true;
                };
            };
            get_user_org_permissions: {
                Args: {
                    target_org_id: string;
                };
                Returns: string[];
            };
            get_user_org_permissions_by_slug: {
                Args: {
                    target_org_slug: string;
                };
                Returns: string[];
            };
            get_users_by_permission: {
                Args: {
                    p_org_id: string;
                    p_permission_key: string;
                };
                Returns: {
                    user_id: string;
                }[];
            };
            has_warehouse_admin_access: {
                Args: {
                    p_org_id: string;
                };
                Returns: boolean;
            };
            has_warehouse_inventory_read_access: {
                Args: {
                    p_org_id: string;
                };
                Returns: boolean;
            };
            import_price_list: {
                Args: {
                    p_items: Json;
                    p_name: string;
                    p_notes?: string;
                    p_organization_id: string;
                    p_supplier_id: string;
                    p_valid_from: string;
                };
                Returns: Json;
            };
            import_price_list_with_discounts: {
                Args: {
                    p_habitual_discount_method: Database["public"]["Enums"]["purchase_discount_method"];
                    p_items: Json;
                    p_name: string;
                    p_notes?: string;
                    p_organization_id: string;
                    p_supplier_id: string;
                    p_valid_from: string;
                };
                Returns: Json;
            };
            is_meli_credit_note: {
                Args: {
                    p_note_id: string;
                };
                Returns: boolean;
            };
            is_mercadolibre_sale: {
                Args: {
                    p_sale_id: string;
                };
                Returns: boolean;
            };
            is_mercadolibre_sale_item: {
                Args: {
                    p_item_id: string;
                };
                Returns: boolean;
            };
            is_org_active: {
                Args: {
                    p_org: string;
                };
                Returns: boolean;
            };
            is_platform_admin: {
                Args: Record<PropertyKey, never>;
                Returns: boolean;
            };
            is_valid_meli_fiscal_receiver: {
                Args: {
                    p_receiver: Json;
                };
                Returns: boolean;
            };
            list_meli_accounting_breakdown_drafts: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                    p_payment_id: string;
                };
                Returns: {
                    active: boolean;
                    created_at: string;
                    created_by: string;
                    currency: string;
                    gross_amount: string;
                    id: string;
                    payment_date: string;
                    request_payload: Json;
                    version: number;
                }[];
            };
            list_meli_payment_accounting_preparations: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                    p_payment_id: string;
                };
                Returns: {
                    cancelled_at: string;
                    cancelled_by: string;
                    components: Json;
                    created_at: string;
                    created_by: string;
                    draft_id: string;
                    id: string;
                    status: string;
                }[];
            };
            list_mercadolibre_payment_sales: {
                Args: {
                    p_actor_id: string;
                    p_currency?: string;
                    p_date_from?: string;
                    p_date_to?: string;
                    p_org_id: string;
                    p_page?: number;
                    p_page_size?: number;
                    p_search?: string;
                    p_view?: string;
                };
                Returns: {
                    arca_status: string;
                    buyer_name: string;
                    collected_amount: number;
                    collection_status: string;
                    currency: string;
                    has_payment_history: boolean;
                    invoice_number: string;
                    marketplace_order_number: string;
                    outstanding_amount: number;
                    sale_date: string;
                    sale_id: string;
                    sale_number: number;
                    sale_status: string;
                    total_amount: number;
                    total_count: number;
                    warehouse_id: string;
                    warehouse_name: string;
                }[];
            };
            lock_meli_reversal_payment: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                    p_payment_id: string;
                };
                Returns: {
                    amount: number;
                    created_at: string;
                    created_by: string;
                    currency: string;
                    destination: string;
                    fiscal_receiver_snapshot: NonNullable<Json>;
                    id: string;
                    idempotency_key: string;
                    notes: string;
                    organization_id: string;
                    payment_date: string;
                    reference_number: string;
                    request_payload: NonNullable<Json>;
                    sales_order_id: string;
                    status: string;
                    void_reason: string | null;
                    voided_at: string | null;
                    voided_by: string | null;
                    warehouse_id: string;
                };
                SetofOptions: {
                    from: "*";
                    to: "mercadolibre_payments";
                    isOneToOne: true;
                    isSetofReturn: false;
                };
            };
            lock_order_remittance_dispatch_sources: {
                Args: {
                    p_actor_id: string;
                    p_order_ids: string[];
                    p_org_id: string;
                    p_parent_id: string;
                };
                Returns: undefined;
            };
            lookup_organization_invitation: {
                Args: {
                    p_token: string;
                };
                Returns: Json;
            };
            mark_all_notifications_read: {
                Args: {
                    p_org_slug: string;
                };
                Returns: number;
            };
            mark_notification_read: {
                Args: {
                    p_id: string;
                };
                Returns: undefined;
            };
            meli_fiscal_source_components: {
                Args: {
                    p_snapshot: Json;
                };
                Returns: {
                    amount: number;
                    component_key: string;
                }[];
            };
            meli_payment_sale_summary: {
                Args: {
                    p_org_id: string;
                    p_sale_id?: string;
                };
                Returns: {
                    arca_status: string;
                    buyer_name: string;
                    collected_amount: number;
                    collection_status: string;
                    currency: string;
                    fiscal_receiver_snapshot: Json;
                    has_payment_history: boolean;
                    invoice_number: string;
                    marketplace_order_number: string;
                    outstanding_amount: number;
                    sale_date: string;
                    sale_id: string;
                    sale_number: number;
                    sale_status: string;
                    total_amount: number;
                    warehouse_id: string;
                    warehouse_name: string;
                }[];
            };
            notify_users_by_permission: {
                Args: {
                    p_body: string;
                    p_data: Json;
                    p_exclude_user_id?: string;
                    p_link: string;
                    p_org_id: string;
                    p_permission_key: string;
                    p_title: string;
                    p_type: string;
                };
                Returns: undefined;
            };
            order_remittance_dispatch_items: {
                Args: {
                    p_order_ids: string[];
                    p_org_id: string;
                };
                Returns: {
                    order_id: string;
                    quote_item_id: string;
                }[];
            };
            order_remittance_number_key: {
                Args: {
                    p_number: string;
                };
                Returns: string;
            };
            order_remittance_source_fingerprint: {
                Args: {
                    p_order_ids: string[];
                    p_org_id: string;
                };
                Returns: string;
            };
            organization_uses_invoice_backed_debt: {
                Args: {
                    p_org_id: string;
                };
                Returns: boolean;
            };
            peek_receipt_number: {
                Args: {
                    p_org_id: string;
                };
                Returns: string;
            };
            persist_order_remittance_documents_internal: {
                Args: {
                    p_actor_id: string;
                    p_automatic_numbering: boolean;
                    p_documents: Json;
                    p_expected_source_fingerprint: string;
                    p_idempotency_key: string;
                    p_order_ids: string[];
                    p_org_id: string;
                    p_parent_order_id: string;
                };
                Returns: {
                    batch_id: string;
                    document_number: string;
                    document_position: number;
                    remittance_id: string;
                }[];
            };
            persist_purchase_fiscal_state: {
                Args: {
                    p_discount_amount: number;
                    p_discount_percentage: number;
                    p_expiration_date: string;
                    p_fallback_taxes: Json;
                    p_item_taxes: Json;
                    p_items: Json;
                    p_mode: string;
                    p_next_status?: Database["public"]["Enums"]["purchase_order_status"];
                    p_order_taxes: Json;
                    p_org_id: string;
                    p_payable_due_date?: string;
                    p_purchase_date: string;
                    p_purchase_order_id: string;
                    p_remittance_number: string;
                    p_subtotal: number;
                    p_supplier_id: string;
                    p_tax_amount: number;
                    p_total_amount: number;
                };
                Returns: {
                    accounting_informal_entry_id: string | null;
                    accounting_journal_entry_id: string | null;
                    cancelled_at: string | null;
                    created_at: string | null;
                    created_by: string | null;
                    currency: string;
                    delivery_date: string | null;
                    expiration_date: string | null;
                    fallback_taxes: NonNullable<Json>;
                    global_discount_amount: number | null;
                    global_discount_percentage: number | null;
                    id: string;
                    in_transit_at: string | null;
                    logistics: string | null;
                    organization_id: string;
                    payable_origin: string;
                    purchase_date: string;
                    purchase_number: number | null;
                    received_at: string | null;
                    remittance_number: string | null;
                    status: Database["public"]["Enums"]["purchase_order_status"];
                    subtotal_amount: number | null;
                    supplier_id: string | null;
                    tax_amount: number | null;
                    tax_snapshot_initialized: boolean;
                    total_amount: number;
                    updated_at: string | null;
                };
                SetofOptions: {
                    from: "*";
                    to: "purchase_orders";
                    isOneToOne: true;
                    isSetofReturn: false;
                };
            };
            persist_purchase_line_discounts: {
                Args: {
                    p_items: Json;
                    p_org_id: string;
                    p_purchase_order_id: string;
                };
                Returns: undefined;
            };
            prepare_meli_accounting_payment: {
                Args: {
                    p_actor_id: string;
                    p_draft_id: string;
                    p_idempotency_key: string;
                    p_org_id: string;
                    p_payment_id: string;
                };
                Returns: {
                    idempotent: boolean;
                    preparation_id: string;
                    preparation_status: string;
                }[];
            };
            prepare_meli_fiscal_accounting: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                    p_origin_id: string;
                    p_origin_type: string;
                    p_request_key: string;
                    p_sale_id: string;
                };
                Returns: {
                    idempotent: boolean;
                    preparation_id: string;
                }[];
            };
            purchase_item_tax_access: {
                Args: {
                    p_org_id: string;
                    p_write: boolean;
                };
                Returns: boolean;
            };
            reconcile_purchase_payable_from_invoices: {
                Args: {
                    p_purchase_order_id: string;
                };
                Returns: undefined;
            };
            record_purchase_receipt: {
                Args: {
                    p_close: boolean;
                    p_items: Json;
                    p_org_id: string;
                    p_purchase_order_id: string;
                    p_receipt_id: string;
                };
                Returns: boolean;
            };
            release_purchase_receipt_to_order: {
                Args: {
                    p_org_id: string;
                    p_receipt_id: string;
                };
                Returns: string;
            };
            release_sales_advance_final_receivable: {
                Args: {
                    p_advance_id: string;
                };
                Returns: undefined;
            };
            replace_price_list: {
                Args: {
                    p_new_list_id: string;
                    p_old_list_id: string;
                    p_organization_id: string;
                };
                Returns: undefined;
            };
            replace_warehouse_user_assignments: {
                Args: {
                    p_org_id: string;
                    p_user_id: string;
                    p_warehouse_ids: string[];
                };
                Returns: undefined;
            };
            report_saved_view_role_allowed: {
                Args: {
                    p_org: string;
                };
                Returns: boolean;
            };
            reserve_meli_payment_reversal: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                    p_payment_id: string;
                    p_preparation_id: string;
                    p_reason: string;
                    p_request_key: string;
                    p_reversal_date: string;
                };
                Returns: {
                    idempotent: boolean;
                    reservation_id: string;
                }[];
            };
            resolve_inventory_stock_warehouse: {
                Args: {
                    p_org_id: string;
                    p_warehouse_id?: string;
                };
                Returns: string;
            };
            resolve_product_creation_context: {
                Args: {
                    p_category_id?: string;
                    p_has_variants: boolean;
                    p_org_id: string;
                    p_supplier_id?: string;
                    p_tax_ids?: string[];
                };
                Returns: string;
            };
            restore_purchase_note_payable: {
                Args: {
                    p_purchase_order_id: string;
                };
                Returns: undefined;
            };
            review_sales_quote_request: {
                Args: {
                    p_comment?: string;
                    p_decision: string;
                    p_request_id: string;
                };
                Returns: undefined;
            };
            save_meli_accounting_breakdown_draft: {
                Args: {
                    p_actor_id: string;
                    p_breakdown: Json;
                    p_evidence: string;
                    p_expected_version: number;
                    p_idempotency_key: string;
                    p_org_id: string;
                    p_payment_id: string;
                };
                Returns: {
                    draft_id: string;
                    idempotent: boolean;
                    version: number;
                }[];
            };
            save_meli_fiscal_automatic_configuration: {
                Args: {
                    p_accounts: Json;
                    p_actor_id: string;
                    p_currency: string;
                    p_org_id: string;
                };
                Returns: undefined;
            };
            save_mercadolibre_settings: {
                Args: {
                    p_org_id: string;
                    p_warehouse_id: string;
                };
                Returns: undefined;
            };
            save_warehouse: {
                Args: {
                    p_code?: string;
                    p_direct_sale_enabled?: boolean;
                    p_is_active?: boolean;
                    p_name: string;
                    p_org_id: string;
                    p_warehouse_id?: string;
                    p_wholesale_enabled?: boolean;
                };
                Returns: string;
            };
            seller_reports_enabled_for_member: {
                Args: {
                    p_org: string;
                };
                Returns: boolean;
            };
            set_supplier_invoice_orders_internal: {
                Args: {
                    p_invoice: string;
                    p_orders: string[];
                };
                Returns: undefined;
            };
            set_supplier_invoice_purchase_orders: {
                Args: {
                    p_invoice_id: string;
                    p_purchase_order_ids: string[];
                };
                Returns: undefined;
            };
            set_warehouse_stock_balance: {
                Args: {
                    p_expiration_date?: string;
                    p_lot_id?: string;
                    p_lot_number?: string;
                    p_org_id: string;
                    p_product_id: string;
                    p_product_variant_id?: string;
                    p_quantity: number;
                    p_reason?: string;
                    p_source?: string;
                    p_unit_quantity?: number;
                    p_warehouse_id: string;
                };
                Returns: string;
            };
            supplier_invoice_ap_has_movements: {
                Args: {
                    p_ap: string;
                };
                Returns: boolean;
            };
            supplier_invoice_has_accounting_references: {
                Args: {
                    p_ap?: string;
                    p_invoice: string;
                };
                Returns: boolean;
            };
            sync_supplier_invoice_payable: {
                Args: {
                    p_invoice: string;
                };
                Returns: string;
            };
            try_lock_price_list_discount_write: {
                Args: {
                    p_list_id: string;
                };
                Returns: undefined;
            };
            undo_stock_reentries: {
                Args: {
                    p_actor_id: string;
                    p_movement_ids: string[];
                    p_org_id: string;
                };
                Returns: undefined;
            };
            update_own_sales_quote_request: {
                Args: {
                    p_items: Json;
                    p_request: Json;
                    p_request_id: string;
                };
                Returns: undefined;
            };
            update_price_list_atomic: {
                Args: {
                    p_habitual_discount_method?: Database["public"]["Enums"]["purchase_discount_method"];
                    p_name?: string;
                    p_org_id: string;
                    p_price_list_id: string;
                    p_valid_from?: string;
                };
                Returns: {
                    created_at: string | null;
                    created_by: string | null;
                    currency: string;
                    habitual_discount_method: Database["public"]["Enums"]["purchase_discount_method"];
                    id: string;
                    is_active: boolean | null;
                    name: string;
                    notes: string | null;
                    organization_id: string;
                    replaced_by_list_id: string | null;
                    supplier_id: string;
                    updated_at: string | null;
                    valid_from: string;
                };
                SetofOptions: {
                    from: "*";
                    to: "price_lists";
                    isOneToOne: true;
                    isSetofReturn: false;
                };
            };
            update_price_list_item_discounts_atomic: {
                Args: {
                    p_discounts: Json;
                    p_item_id: string;
                    p_list_price: number;
                    p_org_id: string;
                    p_price_list_id: string;
                };
                Returns: {
                    cost_price: number;
                    currency: string;
                    discount_1_percentage: number;
                    discount_2_percentage: number;
                    discount_3_percentage: number;
                    discount_4_percentage: number;
                    discount_5_percentage: number;
                    id: string;
                    list_price: number | null;
                    price_list_id: string;
                    product_id: string;
                };
                SetofOptions: {
                    from: "*";
                    to: "price_list_items";
                    isOneToOne: true;
                    isSetofReturn: false;
                };
            };
            update_price_list_prices_atomic: {
                Args: {
                    p_amount_delta?: number;
                    p_item_ids: string[];
                    p_org_id: string;
                    p_percentage?: number;
                    p_price?: number;
                    p_price_list_id: string;
                };
                Returns: number;
            };
            update_product_prices_from_price_list: {
                Args: {
                    p_organization_id: string;
                    p_price_list_id: string;
                };
                Returns: undefined;
            };
            update_product_profit_margin: {
                Args: {
                    p_margin: number;
                    p_org_id: string;
                    p_product_id: string;
                };
                Returns: undefined;
            };
            update_sale_order_atomic: {
                Args: {
                    p_credit_days?: number;
                    p_customer_id?: string;
                    p_expiration_date?: string;
                    p_global_discount_percentage?: number;
                    p_invoice_number?: string;
                    p_invoice_type?: Database["public"]["Enums"]["invoice_type"];
                    p_items?: Json;
                    p_observations?: string;
                    p_org_id: string;
                    p_sale_date?: string;
                    p_sale_id: string;
                    p_taxes?: Json;
                    p_user_id?: string;
                };
                Returns: {
                    accounting_informal_entry_id: string | null;
                    advance_payment_percentage: number | null;
                    arca_authorized_at: string | null;
                    arca_cae: string | null;
                    arca_cae_expires_at: string | null;
                    arca_last_error: string | null;
                    arca_point_of_sale: number | null;
                    arca_request_json: Json | null;
                    arca_response_json: Json | null;
                    arca_status: string;
                    arca_voucher_number: number | null;
                    arca_voucher_type_code: number | null;
                    cancelled_at: string | null;
                    carrier_id: string | null;
                    commercial_exchange_rate: number | null;
                    commercial_snapshot: Json | null;
                    confirmed_at: string | null;
                    created_at: string | null;
                    created_by: string | null;
                    credit_days: number | null;
                    currency: string;
                    customer_id: string | null;
                    delivered_at: string | null;
                    delivery_site_address: string | null;
                    delivery_site_city: string | null;
                    delivery_site_id: string | null;
                    delivery_site_name: string | null;
                    dispatched_at: string | null;
                    document_type: string;
                    exchange_rate: number | null;
                    expiration_date: string | null;
                    fiscal_receiver_snapshot: Json | null;
                    global_discount_amount: number | null;
                    global_discount_percentage: number | null;
                    id: string;
                    invoice_email_delivered_at: string | null;
                    invoice_email_last_attempt_at: string | null;
                    invoice_email_last_error: string | null;
                    invoice_email_last_event: string | null;
                    invoice_email_last_event_at: string | null;
                    invoice_email_recipient: string | null;
                    invoice_email_resend_id: string | null;
                    invoice_email_sent_at: string | null;
                    invoice_email_status: string;
                    invoice_number: string | null;
                    invoice_pdf_url: string | null;
                    invoice_type: Database["public"]["Enums"]["invoice_type"];
                    is_historical: boolean;
                    is_vat_exempt: boolean;
                    margin: number | null;
                    marketplace_idempotency_key: string | null;
                    marketplace_items_snapshot_version: number;
                    marketplace_order_number: string | null;
                    marketplace_request_fingerprint: string | null;
                    observations: string | null;
                    organization_id: string;
                    parent_sales_order_id: string | null;
                    preventa_status: string | null;
                    price_level_id: string | null;
                    remittance_number: string | null;
                    remittance_pdf_url: string | null;
                    route_sheet_id: string | null;
                    sale_date: string;
                    sale_number: number | null;
                    sales_channel: string;
                    sales_price_list_id: string | null;
                    status: Database["public"]["Enums"]["order_status"];
                    sub_total: number | null;
                    supplier_id: string | null;
                    tipo_factura: string;
                    total_amount: number;
                    total_tax_amount: number | null;
                    updated_at: string | null;
                    user_id: string;
                    warehouse_id: string;
                    conversation_id: string | null;
                    source: string;
                    whatsapp_cart_id: string | null;
                };
                SetofOptions: {
                    from: "*";
                    to: "sales_orders";
                    isOneToOne: true;
                    isSetofReturn: false;
                };
            };
            update_sale_order_with_extras_atomic: {
                Args: {
                    p_credit_days?: number;
                    p_customer_id?: string;
                    p_expiration_date?: string;
                    p_global_discount_percentage?: number;
                    p_invoice_number?: string;
                    p_invoice_type?: Database["public"]["Enums"]["invoice_type"];
                    p_items?: Json;
                    p_observations?: string;
                    p_org_id: string;
                    p_sale_date?: string;
                    p_sale_id: string;
                    p_taxes?: Json;
                    p_user_id?: string;
                };
                Returns: {
                    accounting_informal_entry_id: string | null;
                    advance_payment_percentage: number | null;
                    arca_authorized_at: string | null;
                    arca_cae: string | null;
                    arca_cae_expires_at: string | null;
                    arca_last_error: string | null;
                    arca_point_of_sale: number | null;
                    arca_request_json: Json | null;
                    arca_response_json: Json | null;
                    arca_status: string;
                    arca_voucher_number: number | null;
                    arca_voucher_type_code: number | null;
                    cancelled_at: string | null;
                    carrier_id: string | null;
                    commercial_exchange_rate: number | null;
                    commercial_snapshot: Json | null;
                    confirmed_at: string | null;
                    created_at: string | null;
                    created_by: string | null;
                    credit_days: number | null;
                    currency: string;
                    customer_id: string | null;
                    delivered_at: string | null;
                    delivery_site_address: string | null;
                    delivery_site_city: string | null;
                    delivery_site_id: string | null;
                    delivery_site_name: string | null;
                    dispatched_at: string | null;
                    document_type: string;
                    exchange_rate: number | null;
                    expiration_date: string | null;
                    fiscal_receiver_snapshot: Json | null;
                    global_discount_amount: number | null;
                    global_discount_percentage: number | null;
                    id: string;
                    invoice_email_delivered_at: string | null;
                    invoice_email_last_attempt_at: string | null;
                    invoice_email_last_error: string | null;
                    invoice_email_last_event: string | null;
                    invoice_email_last_event_at: string | null;
                    invoice_email_recipient: string | null;
                    invoice_email_resend_id: string | null;
                    invoice_email_sent_at: string | null;
                    invoice_email_status: string;
                    invoice_number: string | null;
                    invoice_pdf_url: string | null;
                    invoice_type: Database["public"]["Enums"]["invoice_type"];
                    is_historical: boolean;
                    is_vat_exempt: boolean;
                    margin: number | null;
                    marketplace_idempotency_key: string | null;
                    marketplace_items_snapshot_version: number;
                    marketplace_order_number: string | null;
                    marketplace_request_fingerprint: string | null;
                    observations: string | null;
                    organization_id: string;
                    parent_sales_order_id: string | null;
                    preventa_status: string | null;
                    price_level_id: string | null;
                    remittance_number: string | null;
                    remittance_pdf_url: string | null;
                    route_sheet_id: string | null;
                    sale_date: string;
                    sale_number: number | null;
                    sales_channel: string;
                    sales_price_list_id: string | null;
                    status: Database["public"]["Enums"]["order_status"];
                    sub_total: number | null;
                    supplier_id: string | null;
                    tipo_factura: string;
                    total_amount: number;
                    total_tax_amount: number | null;
                    updated_at: string | null;
                    user_id: string;
                    warehouse_id: string;
                    conversation_id: string | null;
                    source: string;
                    whatsapp_cart_id: string | null;
                };
                SetofOptions: {
                    from: "*";
                    to: "sales_orders";
                    isOneToOne: true;
                    isSetofReturn: false;
                };
            };
            update_sale_order_with_fiscal_quote_atomic: {
                Args: {
                    p_item_taxes: Json;
                    p_items: Json;
                    p_org_id: string;
                    p_patch: Json;
                    p_sale_id: string;
                    p_taxes: Json;
                };
                Returns: {
                    accounting_informal_entry_id: string | null;
                    advance_payment_percentage: number | null;
                    arca_authorized_at: string | null;
                    arca_cae: string | null;
                    arca_cae_expires_at: string | null;
                    arca_last_error: string | null;
                    arca_point_of_sale: number | null;
                    arca_request_json: Json | null;
                    arca_response_json: Json | null;
                    arca_status: string;
                    arca_voucher_number: number | null;
                    arca_voucher_type_code: number | null;
                    cancelled_at: string | null;
                    carrier_id: string | null;
                    commercial_exchange_rate: number | null;
                    commercial_snapshot: Json | null;
                    confirmed_at: string | null;
                    created_at: string | null;
                    created_by: string | null;
                    credit_days: number | null;
                    currency: string;
                    customer_id: string | null;
                    delivered_at: string | null;
                    delivery_site_address: string | null;
                    delivery_site_city: string | null;
                    delivery_site_id: string | null;
                    delivery_site_name: string | null;
                    dispatched_at: string | null;
                    document_type: string;
                    exchange_rate: number | null;
                    expiration_date: string | null;
                    fiscal_receiver_snapshot: Json | null;
                    global_discount_amount: number | null;
                    global_discount_percentage: number | null;
                    id: string;
                    invoice_email_delivered_at: string | null;
                    invoice_email_last_attempt_at: string | null;
                    invoice_email_last_error: string | null;
                    invoice_email_last_event: string | null;
                    invoice_email_last_event_at: string | null;
                    invoice_email_recipient: string | null;
                    invoice_email_resend_id: string | null;
                    invoice_email_sent_at: string | null;
                    invoice_email_status: string;
                    invoice_number: string | null;
                    invoice_pdf_url: string | null;
                    invoice_type: Database["public"]["Enums"]["invoice_type"];
                    is_historical: boolean;
                    is_vat_exempt: boolean;
                    margin: number | null;
                    marketplace_idempotency_key: string | null;
                    marketplace_items_snapshot_version: number;
                    marketplace_order_number: string | null;
                    marketplace_request_fingerprint: string | null;
                    observations: string | null;
                    organization_id: string;
                    parent_sales_order_id: string | null;
                    preventa_status: string | null;
                    price_level_id: string | null;
                    remittance_number: string | null;
                    remittance_pdf_url: string | null;
                    route_sheet_id: string | null;
                    sale_date: string;
                    sale_number: number | null;
                    sales_channel: string;
                    sales_price_list_id: string | null;
                    status: Database["public"]["Enums"]["order_status"];
                    sub_total: number | null;
                    supplier_id: string | null;
                    tipo_factura: string;
                    total_amount: number;
                    total_tax_amount: number | null;
                    updated_at: string | null;
                    user_id: string;
                    warehouse_id: string;
                    conversation_id: string | null;
                    source: string;
                    whatsapp_cart_id: string | null;
                };
                SetofOptions: {
                    from: "*";
                    to: "sales_orders";
                    isOneToOne: true;
                    isSetofReturn: false;
                };
            };
            upsert_direct_sale_price_for_margin: {
                Args: {
                    p_margin: number;
                    p_org_id: string;
                    p_product_id: string;
                };
                Returns: undefined;
            };
            user_can_admin_organization: {
                Args: {
                    target_org_id: string;
                };
                Returns: boolean;
            };
            user_has_org_permission: {
                Args: {
                    p_permission_key: string;
                    p_target_org_id: string;
                };
                Returns: boolean;
            } | {
                Args: {
                    permission_key: string;
                    target_org_id: string;
                };
                Returns: boolean;
            };
            void_mercadolibre_payment: {
                Args: {
                    p_actor_id: string;
                    p_org_id: string;
                    p_payment_id: string;
                    p_reason: string;
                };
                Returns: {
                    idempotent: boolean;
                    payment_id: string;
                    payment_status: string;
                }[];
            };
            activate_remittance_cai: {
                Args: {
                    p_data: Json;
                    p_org_id: string;
                };
                Returns: undefined;
            };
            assert_whatsapp_audio_job: {
                Args: {
                    p_job_id: string;
                    p_lease_token: string;
                };
                Returns: boolean;
            };
            assert_whatsapp_job_lease: {
                Args: {
                    p_conversation_id: string;
                    p_job_id: string;
                    p_lease_token: string;
                    p_source_message_id: string;
                };
                Returns: boolean;
            };
            begin_remittance_cai_operation: {
                Args: {
                    p_actor_id: string;
                    p_key: string;
                    p_kind: string;
                    p_org_id: string;
                    p_params: Json;
                };
                Returns: Json;
            };
            cancel_whatsapp_follow_ups: {
                Args: {
                    p_chat: string;
                    p_except?: string;
                    p_reason: string;
                };
                Returns: undefined;
            };
            claim_whatsapp_agent_job: {
                Args: {
                    p_worker_id: string;
                };
                Returns: {
                    attempts: number;
                    available_at: string;
                    completed_at: string | null;
                    conversation_id: string;
                    created_at: string;
                    execution_mode: string;
                    human_delay_applied: boolean;
                    id: string;
                    integration_id: string;
                    job_type: string;
                    last_error: string | null;
                    lease_expires_at: string | null;
                    lease_token: string | null;
                    locked_at: string | null;
                    locked_by: string | null;
                    max_attempts: number;
                    organization_id: string;
                    source_message_id: string;
                    status: string;
                    updated_at: string;
                }[];
                SetofOptions: {
                    from: "*";
                    to: "agent_jobs";
                    isOneToOne: false;
                    isSetofReturn: true;
                };
            };
            claim_whatsapp_follow_up: {
                Args: Record<PropertyKey, never>;
                Returns: Json;
            };
            claim_whatsapp_human_outbox: {
                Args: Record<PropertyKey, never>;
                Returns: Json;
            };
            claim_whatsapp_job_v2: {
                Args: {
                    p_capacity?: number;
                    p_execution_mode?: string;
                    p_job_id?: string;
                    p_job_type: string;
                    p_worker_id: string;
                };
                Returns: {
                    attempts: number;
                    available_at: string;
                    completed_at: string | null;
                    conversation_id: string;
                    created_at: string;
                    execution_mode: string;
                    human_delay_applied: boolean;
                    id: string;
                    integration_id: string;
                    job_type: string;
                    last_error: string | null;
                    lease_expires_at: string | null;
                    lease_token: string | null;
                    locked_at: string | null;
                    locked_by: string | null;
                    max_attempts: number;
                    organization_id: string;
                    source_message_id: string;
                    status: string;
                    updated_at: string;
                }[];
                SetofOptions: {
                    from: "*";
                    to: "agent_jobs";
                    isOneToOne: false;
                    isSetofReturn: true;
                };
            };
            complete_remittance_cai_operation: {
                Args: {
                    p_id: string;
                    p_org_id: string;
                    p_result: Json;
                };
                Returns: undefined;
            };
            complete_whatsapp_audio_upload: {
                Args: {
                    p_actor_id: string;
                    p_upload_id: string;
                };
                Returns: string;
            };
            complete_whatsapp_command: {
                Args: {
                    p_command_id: string;
                    p_external_message_id?: string;
                    p_lease_token: string;
                    p_status: string;
                };
                Returns: boolean;
            };
            complete_whatsapp_outbox: {
                Args: {
                    p_external_message_id?: string;
                    p_lease_token: string;
                    p_source_message_id: string;
                    p_status: string;
                };
                Returns: boolean;
            };
            complete_whatsapp_transcription: {
                Args: {
                    p_job_id: string;
                    p_latency_ms?: number;
                    p_lease_token: string;
                    p_model: string;
                    p_request_id?: string;
                    p_text: string;
                };
                Returns: boolean;
            };
            confirm_remittance_receipt: {
                Args: {
                    p_name: string;
                    p_token_hash: string;
                };
                Returns: undefined;
            };
            control_whatsapp_conversation: {
                Args: {
                    p_actor_id: string;
                    p_assigned_user_id?: string;
                    p_conversation_id: string;
                    p_expected_control_version: number;
                    p_operation: string;
                    p_organization_id: string;
                };
                Returns: Json;
            };
            defer_whatsapp_agent_job: {
                Args: {
                    p_available_at: string;
                    p_job_id: string;
                    p_worker_id: string;
                };
                Returns: {
                    attempts: number;
                    available_at: string;
                    completed_at: string | null;
                    conversation_id: string;
                    created_at: string;
                    execution_mode: string;
                    human_delay_applied: boolean;
                    id: string;
                    integration_id: string;
                    job_type: string;
                    last_error: string | null;
                    lease_expires_at: string | null;
                    lease_token: string | null;
                    locked_at: string | null;
                    locked_by: string | null;
                    max_attempts: number;
                    organization_id: string;
                    source_message_id: string;
                    status: string;
                    updated_at: string;
                };
                SetofOptions: {
                    from: "*";
                    to: "agent_jobs";
                    isOneToOne: true;
                    isSetofReturn: false;
                };
            };
            enqueue_whatsapp_human_message: {
                Args: {
                    p_actor_id: string;
                    p_client_request_id: string;
                    p_conversation_id: string;
                    p_expected_control_version: number;
                    p_organization_id: string;
                    p_text: string;
                };
                Returns: Json;
            };
            expire_whatsapp_audio_asset: {
                Args: {
                    p_message_id: string;
                };
                Returns: boolean;
            };
            finish_whatsapp_agent_job: {
                Args: {
                    p_error?: string;
                    p_job_id: string;
                    p_retry_after_seconds?: number;
                    p_succeeded: boolean;
                    p_worker_id: string;
                };
                Returns: {
                    attempts: number;
                    available_at: string;
                    completed_at: string | null;
                    conversation_id: string;
                    created_at: string;
                    execution_mode: string;
                    human_delay_applied: boolean;
                    id: string;
                    integration_id: string;
                    job_type: string;
                    last_error: string | null;
                    lease_expires_at: string | null;
                    lease_token: string | null;
                    locked_at: string | null;
                    locked_by: string | null;
                    max_attempts: number;
                    organization_id: string;
                    source_message_id: string;
                    status: string;
                    updated_at: string;
                };
                SetofOptions: {
                    from: "*";
                    to: "agent_jobs";
                    isOneToOne: true;
                    isSetofReturn: false;
                };
            };
            finish_whatsapp_follow_up: {
                Args: {
                    p_action: string;
                    p_defer_until?: string;
                    p_id: string;
                    p_input_tokens?: number;
                    p_latency_ms?: number;
                    p_lease_token: string;
                    p_model?: string;
                    p_output_tokens?: number;
                    p_reason?: string;
                };
                Returns: boolean;
            };
            finish_whatsapp_job_v2: {
                Args: {
                    p_defer_until?: string;
                    p_error?: string;
                    p_job_id: string;
                    p_lease_token: string;
                    p_retryable?: boolean;
                    p_succeeded: boolean;
                };
                Returns: boolean;
            };
            get_whatsapp_inbox_audio: {
                Args: {
                    p_actor: string;
                    p_chat: string;
                    p_message: string;
                    p_org: string;
                };
                Returns: Json;
            };
            get_whatsapp_inbox_detail: {
                Args: {
                    p_actor: string;
                    p_chat: string;
                    p_org: string;
                };
                Returns: Json;
            };
            get_whatsapp_inbox_history: {
                Args: {
                    p_actor: string;
                    p_after?: boolean;
                    p_at?: string;
                    p_chat: string;
                    p_id?: string;
                    p_org: string;
                };
                Returns: Json;
            };
            guard_whatsapp_follow_up_dispatch: {
                Args: {
                    p_command_id: string;
                    p_lease_token: string;
                    p_phone_number_id: string;
                    p_recipient: string;
                };
                Returns: string;
            };
            guard_whatsapp_human_dispatch: {
                Args: {
                    p_command_id: string;
                    p_lease_token: string;
                    p_phone_number_id: string;
                    p_recipient: string;
                };
                Returns: string;
            };
            guard_whatsapp_priced_dispatch: {
                Args: {
                    p_lease_token: string;
                    p_source_message_id: string;
                };
                Returns: boolean;
            };
            handoff_whatsapp_conversation: {
                Args: {
                    p_conversation_id: string;
                    p_integration_id: string;
                    p_job_id?: string;
                    p_lease_token?: string;
                    p_organization_id: string;
                    p_reason: string;
                    p_source_message_id: string;
                };
                Returns: Json;
            };
            ingest_whatsapp_inbound_message: {
                Args: {
                    p_content: string;
                    p_customer_phone: string;
                    p_external_message_id: string;
                    p_message_type: string;
                    p_payload: Json;
                    p_phone_number_id: string;
                    p_received_at?: string;
                };
                Returns: {
                    agent_job_id: string;
                    conversation_id: string;
                    inserted: boolean;
                    message_id: string;
                }[];
            };
            is_active_organization_member: {
                Args: {
                    p_organization_id: string;
                };
                Returns: boolean;
            };
            is_whatsapp_mode_enabled: {
                Args: {
                    p_organization_id: string;
                    p_phone_number_id: string;
                };
                Returns: boolean;
            };
            link_whatsapp_customer: {
                Args: {
                    p_actor: string;
                    p_chat: string;
                    p_customer: string;
                    p_new_customer: Json;
                    p_org: string;
                };
                Returns: string;
            };
            list_whatsapp_control_operators: {
                Args: {
                    p_organization_id: string;
                };
                Returns: Json;
            };
            list_whatsapp_inbox: {
                Args: {
                    p_actor: string;
                    p_at?: string;
                    p_filter: string;
                    p_id?: string;
                    p_org: string;
                    p_search: string;
                };
                Returns: Json;
            };
            lock_whatsapp_job_lease: {
                Args: {
                    p_job_id: string;
                    p_job_type: string;
                    p_lease_token: string;
                };
                Returns: {
                    attempts: number;
                    available_at: string;
                    completed_at: string | null;
                    conversation_id: string;
                    created_at: string;
                    execution_mode: string;
                    human_delay_applied: boolean;
                    id: string;
                    integration_id: string;
                    job_type: string;
                    last_error: string | null;
                    lease_expires_at: string | null;
                    lease_token: string | null;
                    locked_at: string | null;
                    locked_by: string | null;
                    max_attempts: number;
                    organization_id: string;
                    source_message_id: string;
                    status: string;
                    updated_at: string;
                };
                SetofOptions: {
                    from: "*";
                    to: "agent_jobs";
                    isOneToOne: true;
                    isSetofReturn: false;
                };
            };
            mark_whatsapp_inbox_read: {
                Args: {
                    p_actor: string;
                    p_chat: string;
                    p_message: string;
                    p_org: string;
                };
                Returns: undefined;
            };
            mutate_whatsapp_order: {
                Args: {
                    p_cart_id?: string;
                    p_conversation_id: string;
                    p_integration_id: string;
                    p_operation: string;
                    p_organization_id: string;
                    p_payload?: Json;
                    p_source_message_id: string;
                    p_version?: number;
                };
                Returns: Json;
            };
            mutate_whatsapp_order_leased: {
                Args: {
                    p_cart_id?: string;
                    p_conversation_id: string;
                    p_integration_id: string;
                    p_job_id: string;
                    p_lease_token: string;
                    p_operation: string;
                    p_organization_id: string;
                    p_payload?: Json;
                    p_source_message_id: string;
                    p_version?: number;
                };
                Returns: Json;
            };
            mutate_whatsapp_priced_order: {
                Args: {
                    p_cart_id: string;
                    p_context_key: string;
                    p_conversation_id: string;
                    p_integration_id: string;
                    p_job_id: string;
                    p_lease_token: string;
                    p_operation: string;
                    p_organization_id: string;
                    p_payload: Json;
                    p_source_message_id: string;
                    p_version: number;
                };
                Returns: Json;
            };
            prepare_whatsapp_follow_up: {
                Args: {
                    p_id: string;
                    p_input_tokens?: number;
                    p_latency_ms?: number;
                    p_lease_token: string;
                    p_model?: string;
                    p_output_tokens?: number;
                    p_reason: string;
                    p_text: string;
                };
                Returns: Json;
            };
            prepare_whatsapp_outbox: {
                Args: {
                    p_job_id: string;
                    p_lease_token: string;
                    p_order_prompt?: boolean;
                    p_text: string;
                };
                Returns: Json;
            };
            prepare_whatsapp_priced_outbox: {
                Args: {
                    p_context_key: string;
                    p_job_id: string;
                    p_lease_token: string;
                    p_order_prompt: boolean;
                    p_text: string;
                };
                Returns: Json;
            };
            read_whatsapp_follow_up_context: {
                Args: {
                    p_id: string;
                    p_lease_token: string;
                };
                Returns: Json;
            };
            reconcile_whatsapp_delivery: {
                Args: {
                    p_external_message_id: string;
                    p_integration_id: string;
                };
                Returns: undefined;
            };
            record_whatsapp_delivery_status: {
                Args: {
                    p_delivery_status: string;
                    p_external_message_id: string;
                    p_payload?: Json;
                    p_status_at?: string;
                };
                Returns: boolean;
            };
            record_whatsapp_delivery_status_scoped: {
                Args: {
                    p_delivery_status: string;
                    p_external_message_id: string;
                    p_phone_number_id: string;
                    p_status_at: string;
                };
                Returns: boolean;
            };
            record_whatsapp_outbound_message: {
                Args: {
                    p_content: string;
                    p_conversation_id: string;
                    p_external_message_id: string;
                    p_integration_id: string;
                    p_message_type: string;
                    p_payload?: Json;
                };
                Returns: string;
            };
            record_whatsapp_simulation_outbound: {
                Args: {
                    p_job_id: string;
                    p_lease_token: string;
                    p_order_prompt?: boolean;
                    p_text: string;
                };
                Returns: string;
            };
            recover_whatsapp_outbox: {
                Args: {
                    p_job_id: string;
                    p_lease_token: string;
                };
                Returns: Json;
            };
            renew_whatsapp_job_lease: {
                Args: {
                    p_job_id: string;
                    p_lease_token: string;
                };
                Returns: boolean;
            };
            reserve_whatsapp_audio_usage: {
                Args: {
                    p_job_id: string;
                    p_lease_token: string;
                    p_seconds: number;
                };
                Returns: boolean;
            };
            reserve_whatsapp_human_dispatch: {
                Args: Record<PropertyKey, never>;
                Returns: Json;
            };
            resolve_whatsapp_unknown: {
                Args: {
                    p_actor_id: string;
                    p_command_id: string;
                    p_conversation_id: string;
                    p_expected_control_version: number;
                    p_external_message_id?: string;
                    p_organization_id: string;
                    p_reason: string;
                    p_resolution: string;
                };
                Returns: Json;
            };
            save_remittance_fiscal_settings: {
                Args: {
                    p_org_id: string;
                    p_settings: Json;
                };
                Returns: undefined;
            };
            search_whatsapp_customer_links: {
                Args: {
                    p_actor: string;
                    p_chat: string;
                    p_org: string;
                    p_query: string;
                };
                Returns: Json;
            };
            set_whatsapp_automation: {
                Args: {
                    p_actor_id: string;
                    p_conversation_id: string;
                    p_enabled: boolean;
                    p_organization_id: string;
                };
                Returns: undefined;
            };
            validate_whatsapp_audio_asset: {
                Args: {
                    p_byte_size: number;
                    p_duration_seconds: number;
                    p_job_id: string;
                    p_lease_token: string;
                    p_mime_type: string;
                    p_sha256: string;
                };
                Returns: boolean;
            };
            whatsapp_actor_can_link_customer: {
                Args: {
                    p_actor: string;
                    p_org: string;
                };
                Returns: boolean;
            };
            whatsapp_actor_can_manage: {
                Args: {
                    p_actor_id: string;
                    p_organization_id: string;
                };
                Returns: boolean;
            };
            whatsapp_actor_can_read: {
                Args: {
                    p_actor: string;
                    p_org: string;
                };
                Returns: boolean;
            };
            whatsapp_agent_source_can_dispatch: {
                Args: {
                    p_chat: string;
                    p_integration: string;
                    p_order_prompt: boolean;
                    p_org: string;
                    p_source: string;
                };
                Returns: boolean;
            };
            whatsapp_command_dto: {
                Args: {
                    p_id: string;
                };
                Returns: Json;
            };
            whatsapp_conversation_control_state: {
                Args: {
                    p_conversation_id: string;
                    p_organization_id: string;
                };
                Returns: Json;
            };
            whatsapp_customer_candidates: {
                Args: {
                    p_org: string;
                    p_phone: string;
                };
                Returns: {
                    business_name: string;
                    fantasy_name: string;
                    id: string;
                    sales_price_list_id: string;
                }[];
            };
            whatsapp_customer_link_chat: {
                Args: {
                    p_actor: string;
                    p_chat: string;
                    p_org: string;
                };
                Returns: {
                    assigned_user_id: string | null;
                    automation_resumed_at: string | null;
                    bot_paused_at: string | null;
                    bot_paused_by: string | null;
                    control_version: number;
                    created_at: string;
                    current_pre_sale_id: string | null;
                    customer_id: string | null;
                    customer_linked_at: string | null;
                    customer_phone: string;
                    handoff_reason: string | null;
                    human_claimed_at: string | null;
                    id: string;
                    inbox_clock: string | null;
                    integration_id: string;
                    last_customer_message_at: string | null;
                    last_message_at: string | null;
                    organization_id: string;
                    pending_order_action: Json | null;
                    pricing_context_key: string | null;
                    pricing_context_since: string | null;
                    status: string;
                    updated_at: string;
                };
                SetofOptions: {
                    from: "*";
                    to: "whatsapp_conversations";
                    isOneToOne: true;
                    isSetofReturn: false;
                };
            };
            whatsapp_customer_pricing_ready: {
                Args: Record<PropertyKey, never>;
                Returns: boolean;
            };
            whatsapp_customer_timestamp: {
                Args: {
                    p_payload: Json;
                };
                Returns: string;
            };
            whatsapp_follow_up_invalid_reason: {
                Args: {
                    p_id: string;
                };
                Returns: string;
            };
            whatsapp_follow_up_is_open: {
                Args: {
                    p_integration: string;
                };
                Returns: boolean;
            };
            whatsapp_follow_up_protocol_version: {
                Args: Record<PropertyKey, never>;
                Returns: number;
            };
            whatsapp_follow_up_state_key: {
                Args: {
                    p_chat: string;
                };
                Returns: string;
            };
            whatsapp_guarded_dispatch_ready: {
                Args: Record<PropertyKey, never>;
                Returns: boolean;
            };
            whatsapp_human_outbox_protocol_version: {
                Args: Record<PropertyKey, never>;
                Returns: number;
            };
            whatsapp_inbox_conversation: {
                Args: {
                    p_actor: string;
                    p_chat: string;
                    p_org: string;
                };
                Returns: {
                    assigned_user_id: string | null;
                    automation_resumed_at: string | null;
                    bot_paused_at: string | null;
                    bot_paused_by: string | null;
                    control_version: number;
                    created_at: string;
                    current_pre_sale_id: string | null;
                    customer_id: string | null;
                    customer_linked_at: string | null;
                    customer_phone: string;
                    handoff_reason: string | null;
                    human_claimed_at: string | null;
                    id: string;
                    inbox_clock: string | null;
                    integration_id: string;
                    last_customer_message_at: string | null;
                    last_message_at: string | null;
                    organization_id: string;
                    pending_order_action: Json | null;
                    pricing_context_key: string | null;
                    pricing_context_since: string | null;
                    status: string;
                    updated_at: string;
                };
                SetofOptions: {
                    from: "*";
                    to: "whatsapp_conversations";
                    isOneToOne: true;
                    isSetofReturn: false;
                };
            };
            whatsapp_is_explicit_confirmation: {
                Args: {
                    value: string;
                };
                Returns: boolean;
            };
            whatsapp_job_pricing: {
                Args: {
                    p_job_id: string;
                    p_lease_token: string;
                };
                Returns: Json;
            };
            whatsapp_phone_key: {
                Args: {
                    p_phone: string;
                };
                Returns: string;
            };
            whatsapp_pricing_context: {
                Args: {
                    p_chat: string;
                    p_integration: string;
                    p_org: string;
                };
                Returns: Json;
            };
            whatsapp_product_recommendations: {
                Args: {
                    p_organization_id: string;
                    p_query?: string;
                    p_related_product_id?: string;
                };
                Returns: {
                    order_count: number;
                    product_id: string;
                }[];
            };
            whatsapp_worker_protocol_version: {
                Args: Record<PropertyKey, never>;
                Returns: number;
            };
        } & CotFunctions;
        Enums: {
            invitation_type: "one_time" | "multi_use";
            invoice_type: "FACTURA_A" | "FACTURA_B" | "FACTURA_C" | "NOTA_DE_VENTA" | "FACTURA_E" | "FACTURA_A_RETENCION" | "FACTURA_CREDITO_MIPYME_A" | "FACTURA_CREDITO_MIPYME_B" | "NOTA_DE_CREDITO_A" | "NOTA_DE_CREDITO_B" | "NOTA_DE_CREDITO_C" | "NOTA_DE_DEBITO_A" | "NOTA_DE_DEBITO_B" | "NOTA_DE_DEBITO_C";
            invoice_type_enum: "FACTURA_A" | "FACTURA_B" | "FACTURA_C" | "TICKET_X" | "PRESUPUESTO";
            order_flow_status: "PENDING_FINANCE" | "FINANCE_REJECTED" | "PENDING_STOCK" | "STOCK_OK" | "PURCHASE_REQUIRED" | "PURCHASING" | "GOODS_RECEIVED" | "IN_PRODUCTION" | "DESIGN_REVIEW" | "PREPARING" | "DISPATCHED" | "DELIVERED" | "CANCELLED" | "STOCK_RESERVED";
            order_status: "DRAFT" | "CONFIRMED" | "CANCELLED" | "DISPATCH" | "DELIVERED" | "INCOMPLETE";
            payment_method: "EFECTIVO" | "TRANSFERENCIA" | "CHEQUE" | "TARJETA_CREDITO" | "TARJETA_DEBITO" | "OTRO";
            payment_method_type: "efectivo" | "tarjeta de credito" | "tarjeta de debito" | "transferencia" | "cheque" | "e-cheq" | "deposito";
            pos_payment_method: "CASH" | "DEBIT_CARD" | "CREDIT_CARD" | "QR" | "TRANSFER" | "OTHER" | "CURRENT_ACCOUNT";
            pos_session_status: "OPEN" | "CLOSED" | "SUSPENDED";
            purchase_discount_method: "additive" | "sequential";
            purchase_order_status: "ORDERED" | "IN_TRANSIT" | "RECEIVED" | "CANCELLED" | "DRAFT" | "PARTIALLY_RECEIVED";
            quote_status: "DRAFT" | "SENT" | "APPROVED" | "REJECTED" | "CONVERTED" | "CANCELLED";
            receivable_status: "PENDING" | "PARTIALLY_PAID" | "PAID" | "OVERDUE";
            returned_item_condition: "GOOD" | "DAMAGED" | "EXPIRED" | "WRONG_PRODUCT" | "OTHER";
            route_sheet_status: "PENDING" | "IN_PROGRESS" | "COMPLETED";
            sales_price_list_type: "PERCENTAGE" | "PRICE";
            sales_return_resolution: "RESTOCK" | "REPLACEMENT" | "CREDIT" | "REFUND" | "DISCARD";
            sales_return_status: "REQUESTED" | "RECEIVED" | "APPROVED" | "REJECTED" | "CLOSED";
            stock_movement_type: "INBOUND" | "OUTBOUND" | "ADJUSTMENT" | "TRANSFER" | "POS_SALE";
            product_content_unit: "LT" | "KG" | "UN";
            unit_of_measure_type: "UN" | "KG" | "LT" | "MT" | "CAJA";
        };
        CompositeTypes: {
            [_ in never]: never;
        };
    };
};
type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;
type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];
export type Tables<DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"]) | {
    schema: keyof DatabaseWithoutInternals;
}, TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"]) : never) = never> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
    Row: infer R;
} ? R : never : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"]) ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
    Row: infer R;
} ? R : never : never;
export type TablesInsert<DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | {
    schema: keyof DatabaseWithoutInternals;
}, TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] : never) = never> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
    Insert: infer I;
} ? I : never : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
    Insert: infer I;
} ? I : never : never;
export type TablesUpdate<DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | {
    schema: keyof DatabaseWithoutInternals;
}, TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] : never) = never> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
    Update: infer U;
} ? U : never : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
    Update: infer U;
} ? U : never : never;
export type Enums<DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] | {
    schema: keyof DatabaseWithoutInternals;
}, EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"] : never) = never> = DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName] : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions] : never;
export type CompositeTypes<PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"] | {
    schema: keyof DatabaseWithoutInternals;
}, CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"] : never) = never> = PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName] : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"] ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions] : never;
export const Constants = [{
        public: {
            Enums: {
                invitation_type: ["one_time", "multi_use"],
                invoice_type: [
                    "FACTURA_A",
                    "FACTURA_B",
                    "FACTURA_C",
                    "NOTA_DE_VENTA",
                    "FACTURA_E",
                    "FACTURA_A_RETENCION",
                    "FACTURA_CREDITO_MIPYME_A",
                    "FACTURA_CREDITO_MIPYME_B",
                    "NOTA_DE_CREDITO_A",
                    "NOTA_DE_CREDITO_B",
                    "NOTA_DE_CREDITO_C",
                    "NOTA_DE_DEBITO_A",
                    "NOTA_DE_DEBITO_B",
                    "NOTA_DE_DEBITO_C",
                ],
                invoice_type_enum: [
                    "FACTURA_A",
                    "FACTURA_B",
                    "FACTURA_C",
                    "TICKET_X",
                    "PRESUPUESTO",
                ],
                order_flow_status: [
                    "PENDING_FINANCE",
                    "FINANCE_REJECTED",
                    "PENDING_STOCK",
                    "STOCK_OK",
                    "PURCHASE_REQUIRED",
                    "PURCHASING",
                    "GOODS_RECEIVED",
                    "IN_PRODUCTION",
                    "DESIGN_REVIEW",
                    "PREPARING",
                    "DISPATCHED",
                    "DELIVERED",
                    "CANCELLED",
                    "STOCK_RESERVED",
                ],
                order_status: [
                    "DRAFT",
                    "CONFIRMED",
                    "CANCELLED",
                    "DISPATCH",
                    "DELIVERED",
                    "INCOMPLETE",
                ],
                payment_method: [
                    "EFECTIVO",
                    "TRANSFERENCIA",
                    "CHEQUE",
                    "TARJETA_CREDITO",
                    "TARJETA_DEBITO",
                    "OTRO",
                ],
                payment_method_type: [
                    "efectivo",
                    "tarjeta de credito",
                    "tarjeta de debito",
                    "transferencia",
                    "cheque",
                    "e-cheq",
                    "deposito",
                ],
                pos_payment_method: [
                    "CASH",
                    "DEBIT_CARD",
                    "CREDIT_CARD",
                    "QR",
                    "TRANSFER",
                    "OTHER",
                    "CURRENT_ACCOUNT",
                ],
                pos_session_status: ["OPEN", "CLOSED", "SUSPENDED"],
                purchase_discount_method: ["additive", "sequential"],
                purchase_order_status: [
                    "ORDERED",
                    "IN_TRANSIT",
                    "RECEIVED",
                    "CANCELLED",
                    "DRAFT",
                    "PARTIALLY_RECEIVED",
                ],
                quote_status: [
                    "DRAFT",
                    "SENT",
                    "APPROVED",
                    "REJECTED",
                    "CONVERTED",
                    "CANCELLED",
                ],
                receivable_status: ["PENDING", "PARTIALLY_PAID", "PAID", "OVERDUE"],
                returned_item_condition: [
                    "GOOD",
                    "DAMAGED",
                    "EXPIRED",
                    "WRONG_PRODUCT",
                    "OTHER",
                ],
                route_sheet_status: ["PENDING", "IN_PROGRESS", "COMPLETED"],
                sales_price_list_type: ["PERCENTAGE", "PRICE"],
                sales_return_resolution: [
                    "RESTOCK",
                    "REPLACEMENT",
                    "CREDIT",
                    "REFUND",
                    "DISCARD",
                ],
                sales_return_status: [
                    "REQUESTED",
                    "RECEIVED",
                    "APPROVED",
                    "REJECTED",
                    "CLOSED",
                ],
                stock_movement_type: [
                    "INBOUND",
                    "OUTBOUND",
                    "ADJUSTMENT",
                    "TRANSFER",
                    "POS_SALE",
                ],
                product_content_unit: ["LT", "KG", "UN"],
                unit_of_measure_type: ["UN", "KG", "LT", "MT", "CAJA"],
            },
        },
    } as const, {
        public: {
            Enums: {
                invitation_type: ["one_time", "multi_use"], invoice_type: [
                    "FACTURA_A", "FACTURA_B", "FACTURA_C", "NOTA_DE_VENTA", "FACTURA_E", "FACTURA_A_RETENCION", "FACTURA_CREDITO_MIPYME_A", "FACTURA_CREDITO_MIPYME_B", "NOTA_DE_CREDITO_A", "NOTA_DE_CREDITO_B", "NOTA_DE_CREDITO_C", "NOTA_DE_DEBITO_A", "NOTA_DE_DEBITO_B", "NOTA_DE_DEBITO_C",
                ], invoice_type_enum: [
                    "FACTURA_A", "FACTURA_B", "FACTURA_C", "TICKET_X", "PRESUPUESTO",
                ], order_flow_status: [
                    "PENDING_FINANCE", "FINANCE_REJECTED", "PENDING_STOCK", "STOCK_OK", "PURCHASE_REQUIRED", "PURCHASING", "GOODS_RECEIVED", "IN_PRODUCTION", "DESIGN_REVIEW", "PREPARING", "DISPATCHED", "DELIVERED", "CANCELLED", "STOCK_RESERVED",
                ], order_status: [
                    "DRAFT", "CONFIRMED", "CANCELLED", "DISPATCH", "DELIVERED", "INCOMPLETE",
                ], payment_method: [
                    "EFECTIVO", "TRANSFERENCIA", "CHEQUE", "TARJETA_CREDITO", "TARJETA_DEBITO", "OTRO",
                ], payment_method_type: [
                    "efectivo", "tarjeta de credito", "tarjeta de debito", "transferencia", "cheque", "e-cheq", "deposito",
                ], pos_payment_method: [
                    "CASH", "DEBIT_CARD", "CREDIT_CARD", "QR", "TRANSFER", "OTHER", "CURRENT_ACCOUNT",
                ], pos_session_status: ["OPEN", "CLOSED", "SUSPENDED"], purchase_order_status: [
                    "ORDERED", "IN_TRANSIT", "RECEIVED", "CANCELLED", "DRAFT", "PARTIALLY_RECEIVED",
                ], quote_status: [
                    "DRAFT", "SENT", "APPROVED", "REJECTED", "CONVERTED", "CANCELLED",
                ], receivable_status: ["PENDING", "PARTIALLY_PAID", "PAID", "OVERDUE"], returned_item_condition: [
                    "GOOD", "DAMAGED", "EXPIRED", "WRONG_PRODUCT", "OTHER",
                ], route_sheet_status: ["PENDING", "IN_PROGRESS", "COMPLETED"], sales_price_list_type: ["PERCENTAGE", "PRICE"], sales_return_resolution: [
                    "RESTOCK", "REPLACEMENT", "CREDIT", "REFUND", "DISCARD",
                ], sales_return_status: [
                    "REQUESTED", "RECEIVED", "APPROVED", "REJECTED", "CLOSED",
                ], stock_movement_type: [
                    "INBOUND", "OUTBOUND", "ADJUSTMENT", "TRANSFER", "POS_SALE",
                ], product_content_unit: ["LT", "KG", "UN"], unit_of_measure_type: ["UN", "KG", "LT", "MT", "CAJA"],
            },
        },
    } as const];
