import { describe, expect, it } from "vitest";
import { createBill } from "@/app/actions/bills";
import { joinBill } from "@/app/actions/participants";
import { RATE_LIMITS } from "@/lib/server/rate-limit";
import { db } from "@/lib/server/supabase";
import { E2E_TITLE_PREFIX } from "./global-setup";
import { ok, setupTestBills, waitForWindowRoom } from "./helpers";

const bills = setupTestBills();
const perMinute = RATE_LIMITS.createBill[0].limit;
const joinLimit = RATE_LIMITS.joinBill[0].limit;

describe("rate limits", () => {
  it(`block bill ${perMinute + 1} in a minute from the same visitor`, async () => {
    await waitForWindowRoom(RATE_LIMITS.createBill[0].windowSeconds, 15);
    const results: string[] = [];
    for (let i = 0; i <= perMinute; i++) {
      const r = await createBill({ title: `${E2E_TITLE_PREFIX} Rate ${i}`, payerName: "Test", items: [{ name: "x", priceCents: 100 }] });
      if (r.ok) bills.track(r.data.slug);
      results.push(r.ok ? "ok" : r.code);
    }
    expect(results).toEqual([...Array(perMinute).fill("ok"), "rate_limited"]);

    const { data } = await db().from("rate_limits").select("key").like("key", "createBill:%");
    // Keys hold a hashed visitor, never an IP.
    for (const row of data ?? []) expect(row.key).toMatch(/^createBill:([0-9a-f]{32}|all):\d+$/);
  });

  it(`block join ${joinLimit + 1} in ten minutes`, async () => {
    const { billId } = await bills.create("Join limit");
    await waitForWindowRoom(RATE_LIMITS.joinBill[0].windowSeconds, 30);
    for (let i = 0; i < joinLimit; i++) ok(await joinBill({ billId, displayName: `P${i}` }));
    expect(await joinBill({ billId, displayName: "One more" })).toMatchObject({ ok: false, code: "rate_limited" });
  });

  it("don't count invalid input", async () => {
    for (let i = 0; i <= perMinute; i++) {
      expect(await createBill({ title: "", payerName: "", items: [] })).toMatchObject({ code: "invalid_input" });
    }
    const { slug } = ok(await createBill({ title: `${E2E_TITLE_PREFIX} After invalid`, payerName: "Test", items: [{ name: "x", priceCents: 1 }] }));
    bills.track(slug);
  });
});
