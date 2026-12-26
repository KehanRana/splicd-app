import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import { serverEnv } from "./env";

let client: SupabaseClient<Database> | undefined;

/**
 * Service-role client. It bypasses RLS, so only call it after validating input with Zod and
 * checking the caller's token (see ./auth.ts). The "server-only" import makes the build fail
 * if a client component ever imports this file.
 */
export function db(): SupabaseClient<Database> {
  if (!client) {
    const env = serverEnv();
    client = createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return client;
}
