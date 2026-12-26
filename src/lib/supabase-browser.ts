import { type SupabaseClient, createClient } from "@supabase/supabase-js";

let client: SupabaseClient | undefined;

/**
 * Browser client, used only to subscribe to Realtime broadcasts. The public key can't read
 * or write any table (see the migration), so all data goes through server actions.
 */
export function browserSupabase(): SupabaseClient {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set. See .env.example.");
    client = createClient(url, key, {
      // No Supabase Auth here. detectSessionInUrl must stay off so it never touches our #host / #p fragments.
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return client;
}
