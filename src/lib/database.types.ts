export type AdjustmentKind = "fixed" | "percent";

type Table<Row, Insert, Relationships extends unknown[] = []> = {
  Row: Row;
  Insert: Insert;
  Update: Partial<Insert>;
  Relationships: Relationships;
};

export type Database = {
  public: {
    Tables: {
      bills: Table<
        {
          id: string;
          slug: string;
          title: string;
          payer_name: string;
          surcharge_kind: AdjustmentKind;
          surcharge_value: number;
          tax_kind: AdjustmentKind;
          tax_value: number;
          discount_kind: AdjustmentKind;
          discount_value: number;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          slug: string;
          title: string;
          payer_name: string;
          surcharge_kind?: AdjustmentKind;
          surcharge_value?: number;
          tax_kind?: AdjustmentKind;
          tax_value?: number;
          discount_kind?: AdjustmentKind;
          discount_value?: number;
          created_at?: string;
          updated_at?: string;
        }
      >;
      bill_secrets: Table<
        { bill_id: string; host_token_hash: string },
        { bill_id: string; host_token_hash: string },
        [
          {
            foreignKeyName: "bill_secrets_bill_id_fkey";
            columns: ["bill_id"];
            isOneToOne: true;
            referencedRelation: "bills";
            referencedColumns: ["id"];
          },
        ]
      >;
      participants: Table<
        { id: string; bill_id: string; display_name: string; is_paid: boolean; created_at: string },
        { id?: string; bill_id: string; display_name: string; is_paid?: boolean; created_at?: string },
        [
          {
            foreignKeyName: "participants_bill_id_fkey";
            columns: ["bill_id"];
            isOneToOne: false;
            referencedRelation: "bills";
            referencedColumns: ["id"];
          },
        ]
      >;
      participant_secrets: Table<
        { participant_id: string; token_hash: string },
        { participant_id: string; token_hash: string },
        [
          {
            foreignKeyName: "participant_secrets_participant_id_fkey";
            columns: ["participant_id"];
            isOneToOne: true;
            referencedRelation: "participants";
            referencedColumns: ["id"];
          },
        ]
      >;
      items: Table<
        { id: string; bill_id: string; name: string; price_cents: number; position: number; created_at: string },
        { id?: string; bill_id: string; name: string; price_cents: number; position?: number; created_at?: string },
        [
          {
            foreignKeyName: "items_bill_id_fkey";
            columns: ["bill_id"];
            isOneToOne: false;
            referencedRelation: "bills";
            referencedColumns: ["id"];
          },
        ]
      >;
      item_claims: Table<
        { item_id: string; participant_id: string; bill_id: string; created_at: string },
        { item_id: string; participant_id: string; bill_id: string; created_at?: string },
        [
          {
            foreignKeyName: "item_claims_item_id_bill_id_fkey";
            columns: ["item_id", "bill_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id", "bill_id"];
          },
          {
            foreignKeyName: "item_claims_participant_id_bill_id_fkey";
            columns: ["participant_id", "bill_id"];
            isOneToOne: false;
            referencedRelation: "participants";
            referencedColumns: ["id", "bill_id"];
          },
        ]
      >;
    };
    Views: { [_ in never]: never };
    Functions: {
      create_bill: {
        Args: {
          p_slug: string;
          p_title: string;
          p_payer_name: string;
          p_host_token_hash: string;
          p_items: { name: string; price_cents: number }[];
          p_surcharge_kind?: AdjustmentKind;
          p_surcharge_value?: number;
          p_tax_kind?: AdjustmentKind;
          p_tax_value?: number;
          p_discount_kind?: AdjustmentKind;
          p_discount_value?: number;
        };
        Returns: string;
      };
    };
    Enums: { adjustment_kind: AdjustmentKind };
    CompositeTypes: { [_ in never]: never };
  };
};
