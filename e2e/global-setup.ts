import { createClient } from "@supabase/supabase-js";

/** Every test bill's title starts with this, so leftovers from a crashed run can be found and deleted. */
export const E2E_TITLE_PREFIX = "[e2e]";

function admin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
}

async function sweep() {
  const { error } = await admin().from("bills").delete().like("title", `${E2E_TITLE_PREFIX}%`);
  if (error) throw error;
}

export async function setup() {
  const missing = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"].filter(
    (name) => !process.env[name],
  );
  if (missing.length) {
    throw new Error(`e2e tests need ${missing.join(", ")}. Put them in .env.local or .env.e2e.local.`);
  }
  console.log(`e2e: running against ${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).host}`);
  if (process.env.E2E_BASE_URL) console.log(`e2e: page checks against ${process.env.E2E_BASE_URL}`);
  else console.log("e2e: page checks skipped (set E2E_BASE_URL to run them)");
  await sweep();
  return sweep;
}
