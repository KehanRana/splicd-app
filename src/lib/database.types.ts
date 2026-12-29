export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      bill_secrets: {
        Row: {
          bill_id: string
          host_token_hash: string
        }
        ComputedFields: never
        Insert: {
          bill_id: string
          host_token_hash: string
        }
        Update: {
          bill_id?: string
          host_token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "bill_secrets_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: true
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
        ]
      }
      bills: {
        Row: {
          bank_account_name: string | null
          bank_account_number: string | null
          bank_bsb: string | null
          created_at: string
          discount_kind: Database["public"]["Enums"]["adjustment_kind"]
          discount_value: number
          id: string
          payer_name: string
          payid: string | null
          slug: string
          surcharge_kind: Database["public"]["Enums"]["adjustment_kind"]
          surcharge_value: number
          tax_kind: Database["public"]["Enums"]["adjustment_kind"]
          tax_value: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bank_account_name?: string | null
          bank_account_number?: string | null
          bank_bsb?: string | null
          created_at?: string
          discount_kind?: Database["public"]["Enums"]["adjustment_kind"]
          discount_value?: number
          id?: string
          payer_name: string
          payid?: string | null
          slug: string
          surcharge_kind?: Database["public"]["Enums"]["adjustment_kind"]
          surcharge_value?: number
          tax_kind?: Database["public"]["Enums"]["adjustment_kind"]
          tax_value?: number
          title: string
          updated_at?: string
        }
        Update: {
          bank_account_name?: string | null
          bank_account_number?: string | null
          bank_bsb?: string | null
          created_at?: string
          discount_kind?: Database["public"]["Enums"]["adjustment_kind"]
          discount_value?: number
          id?: string
          payer_name?: string
          payid?: string | null
          slug?: string
          surcharge_kind?: Database["public"]["Enums"]["adjustment_kind"]
          surcharge_value?: number
          tax_kind?: Database["public"]["Enums"]["adjustment_kind"]
          tax_value?: number
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      item_claims: {
        Row: {
          bill_id: string
          created_at: string
          item_id: string
          participant_id: string
        }
        ComputedFields: never
        Insert: {
          bill_id: string
          created_at?: string
          item_id: string
          participant_id: string
        }
        Update: {
          bill_id?: string
          created_at?: string
          item_id?: string
          participant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "item_claims_item_id_bill_id_fkey"
            columns: ["item_id", "bill_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id", "bill_id"]
          },
          {
            foreignKeyName: "item_claims_participant_id_bill_id_fkey"
            columns: ["participant_id", "bill_id"]
            isOneToOne: false
            referencedRelation: "participants"
            referencedColumns: ["id", "bill_id"]
          },
        ]
      }
      items: {
        Row: {
          bill_id: string
          created_at: string
          id: string
          name: string
          position: number
          price_cents: number
        }
        ComputedFields: never
        Insert: {
          bill_id: string
          created_at?: string
          id?: string
          name: string
          position?: number
          price_cents: number
        }
        Update: {
          bill_id?: string
          created_at?: string
          id?: string
          name?: string
          position?: number
          price_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "items_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
        ]
      }
      participant_secrets: {
        Row: {
          participant_id: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          participant_id: string
          token_hash: string
        }
        Update: {
          participant_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "participant_secrets_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: true
            referencedRelation: "participants"
            referencedColumns: ["id"]
          },
        ]
      }
      participants: {
        Row: {
          bill_id: string
          created_at: string
          display_name: string
          id: string
          is_paid: boolean
        }
        ComputedFields: never
        Insert: {
          bill_id: string
          created_at?: string
          display_name: string
          id?: string
          is_paid?: boolean
        }
        Update: {
          bill_id?: string
          created_at?: string
          display_name?: string
          id?: string
          is_paid?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "participants_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limits: {
        Row: {
          hits: number
          key: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          hits?: number
          key: string
          window_start: string
        }
        Update: {
          hits?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      create_bill: {
        Args: {
          p_bank_account_name?: string
          p_bank_account_number?: string
          p_bank_bsb?: string
          p_discount_kind?: Database["public"]["Enums"]["adjustment_kind"]
          p_discount_value?: number
          p_host_token_hash: string
          p_items: Json
          p_payer_name: string
          p_payid?: string
          p_slug: string
          p_surcharge_kind?: Database["public"]["Enums"]["adjustment_kind"]
          p_surcharge_value?: number
          p_tax_kind?: Database["public"]["Enums"]["adjustment_kind"]
          p_tax_value?: number
          p_title: string
        }
        Returns: string
      }
      hit_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number }
        Returns: boolean
      }
    }
    Enums: {
      adjustment_kind: "fixed" | "percent"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      adjustment_kind: ["fixed", "percent"],
    },
  },
} as const
