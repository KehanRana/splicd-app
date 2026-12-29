import { describe, expect, it } from "vitest";
import { db } from "@/lib/server/supabase";
import { anonClient } from "./helpers";

// Acceptance criterion 5: the public key can't read or write anything directly.
const TABLES = ["bills", "bill_secrets", "participants", "participant_secrets", "items", "item_claims", "rate_limits"] as const;
const PERMISSION_DENIED = "42501";

describe("public (anon) key", () => {
  const anon = anonClient();

  it.each(TABLES)("can't read or write %s", async (table) => {
    const read = await anon.from(table).select("*").limit(1);
    expect(read.error?.code).toBe(PERMISSION_DENIED);
    const write = await anon.from(table).insert({} as never);
    expect(write.error?.code).toBe(PERMISSION_DENIED);
  });

  it("can't call create_bill", async () => {
    const { error } = await anon.rpc("create_bill", {
      p_slug: "anonCheck01",
      p_title: "x",
      p_payer_name: "y",
      p_host_token_hash: "a".repeat(64),
      p_items: [{ name: "a", price_cents: 1 }],
    });
    expect(error?.code).toBe(PERMISSION_DENIED);
  });

  it("can't call hit_rate_limit", async () => {
    const { error } = await anon.rpc("hit_rate_limit", { p_key: "x", p_limit: 1, p_window_seconds: 60 });
    expect(error?.code).toBe(PERMISSION_DENIED);
  });
});

describe("service role", () => {
  it.each(TABLES)("can read %s", async (table) => {
    const { error } = await db().from(table).select("*", { count: "exact", head: true });
    expect(error).toBeNull();
  });
});
