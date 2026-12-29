import { describe, expect, it } from "vitest";
import { updateAdjustments } from "@/app/actions/host";
import { joinBill, setClaim, setPaid } from "@/app/actions/participants";
import { parseBillChange } from "@/lib/bill-changes";
import { db } from "@/lib/server/supabase";
import { listen, ok, setupTestBills } from "./helpers";

// FR-5 and acceptance criterion 2: changes reach a public-key subscriber, without secrets.
const bills = setupTestBills();

describe("realtime broadcasts", () => {
  it("deliver every change, in a shape the page can parse, within about a second", async () => {
    const { billId, hostToken, snapshot } = await bills.create("Realtime");
    const channel = await listen(billId);
    try {
      const alex = ok(await joinBill({ billId, displayName: "Alex" }));
      const sentAt = Date.now();
      ok(await setClaim({ billId, itemId: snapshot.items[0].id, participantId: alex.participant.id, claimed: true, actor: { role: "participant", participantToken: alex.token } }));
      const [claim] = await channel.waitFor((b) => b.table === "item_claims" && b.op === "INSERT");
      expect(claim).toBeDefined();
      expect(Date.now() - sentAt).toBeLessThan(3000); // Generous: includes the action's own round trip.

      ok(await setPaid({ billId, hostToken, participantId: alex.participant.id, isPaid: true }));
      ok(await updateAdjustments({ billId, hostToken, surcharge: { kind: "percent", bps: 1000 } }));
      await channel.waitFor((b) => b.table === "bills" && b.op === "UPDATE");

      const kinds = channel.received.map((b) => `${b.table} ${b.op}`);
      expect(kinds).toEqual(["participants INSERT", "item_claims INSERT", "participants UPDATE", "bills UPDATE"]);
      for (const b of channel.received) expect(parseBillChange(b)).not.toBeNull();

      const everything = JSON.stringify(channel.received);
      expect(everything).not.toContain(alex.token);
      expect(everything).not.toContain(hostToken);
      expect(everything).not.toContain("token_hash");
    } finally {
      await channel.close();
    }
  });

  it("broadcast cascaded deletes when a bill is deleted", async () => {
    const { billId, slug, snapshot } = await bills.create("Delete cascade");
    const alex = ok(await joinBill({ billId, displayName: "Alex" }));
    ok(await setClaim({ billId, itemId: snapshot.items[0].id, participantId: alex.participant.id, claimed: true, actor: { role: "participant", participantToken: alex.token } }));
    const channel = await listen(billId);
    try {
      await db().from("bills").delete().eq("slug", slug);
      const deletes = await channel.waitFor((b) => b.op === "DELETE", 4);
      expect(deletes.map((b) => b.table).sort()).toEqual(["bills", "item_claims", "items", "participants"]);
    } finally {
      await channel.close();
    }
  });
});
