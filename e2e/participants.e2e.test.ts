import { describe, expect, it } from "vitest";
import { joinBill, reissueParticipantLink, setClaim, setPaid } from "@/app/actions/participants";
import { LIMITS } from "@/lib/schemas";
import { db } from "@/lib/server/supabase";
import { splitBill } from "@/lib/split";
import { BASE_URL, fetchPage, ok, snapshotOf, setupTestBills } from "./helpers";

// Flow B (join, claim, personal links) and Flow C (mark as paid).
const bills = setupTestBills();
const asParticipant = (token: string) => ({ role: "participant" as const, participantToken: token });
const asHost = (token: string) => ({ role: "host" as const, hostToken: token });

describe("joinBill", () => {
  it("adds a participant and stores only their token's hash", async () => {
    const { billId, slug } = await bills.create("Join");
    const alex = ok(await joinBill({ billId, displayName: "  Alex  " }));

    expect(alex.participant).toMatchObject({ bill_id: billId, display_name: "Alex", is_paid: false });
    expect(alex.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const { data: secret } = await db()
      .from("participant_secrets")
      .select("token_hash")
      .eq("participant_id", alex.participant.id)
      .single();
    expect(secret?.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(await snapshotOf(slug))).not.toContain(alex.token);
  });

  it("rejects a duplicate name, ignoring case and spaces", async () => {
    const { billId } = await bills.create("Duplicate name");
    ok(await joinBill({ billId, displayName: "Alex" }));
    expect(await joinBill({ billId, displayName: " ALEX " })).toMatchObject({ ok: false, code: "conflict" });
  });

  it("rejects an unknown bill", async () => {
    const result = await joinBill({ billId: "8b6b5f1e-2f7a-4c3e-9d1a-3c2b1a0f9e8d", displayName: "Alex" });
    expect(result).toMatchObject({ ok: false, code: "not_found" });
  });

  it(`stops at ${LIMITS.maxParticipants} people`, async () => {
    const { billId } = await bills.create("Full");
    // Insert directly, so this doesn't spend the join rate limit.
    const rows = Array.from({ length: LIMITS.maxParticipants }, (_, i) => ({ bill_id: billId, display_name: `P${i}` }));
    const { error } = await db().from("participants").insert(rows);
    expect(error).toBeNull();
    expect(await joinBill({ billId, displayName: "One too many" })).toMatchObject({ ok: false, code: "conflict" });
  });
});

describe("setClaim", () => {
  it("lets people claim for themselves, and only the host claim for others", async () => {
    const { billId, slug, hostToken, snapshot } = await bills.create("Claims", [
      { name: "Dumplings", priceCents: 1000 },
      { name: "Beer", priceCents: 900 },
    ]);
    const [dumplings, beer] = snapshot.items;
    const alex = ok(await joinBill({ billId, displayName: "Alex" }));
    const sam = ok(await joinBill({ billId, displayName: "Sam" }));
    const claim = (itemId: string, participantId: string, claimed: boolean, actor: object) =>
      setClaim({ billId, itemId, participantId, claimed, actor });

    expect(await claim(dumplings.id, alex.participant.id, true, asParticipant(alex.token))).toEqual({ ok: true, data: null });
    // Claiming twice is harmless.
    expect((await claim(dumplings.id, alex.participant.id, true, asParticipant(alex.token))).ok).toBe(true);
    // Alex can't claim for Sam; the host can; a wrong host token can't.
    expect(await claim(beer.id, sam.participant.id, true, asParticipant(alex.token))).toMatchObject({ code: "unauthorized" });
    expect((await claim(beer.id, sam.participant.id, true, asHost(hostToken))).ok).toBe(true);
    expect(await claim(beer.id, sam.participant.id, false, asHost("B".repeat(43)))).toMatchObject({ code: "unauthorized" });

    let snap = await snapshotOf(slug);
    expect(snap.claims).toHaveLength(2);

    expect((await claim(dumplings.id, alex.participant.id, false, asParticipant(alex.token))).ok).toBe(true);
    snap = await snapshotOf(slug);
    expect(snap.claims).toEqual([{ itemId: beer.id, participantId: sam.participant.id }]);
  });

  it("splits a $10.00 item three ways as 334/333/333 (acceptance criterion 3)", async () => {
    const { billId, slug, snapshot } = await bills.create("Three ways", [{ name: "Pizza", priceCents: 1000 }]);
    for (const name of ["A", "B", "C"]) {
      const p = ok(await joinBill({ billId, displayName: name }));
      ok(await setClaim({ billId, itemId: snapshot.items[0].id, participantId: p.participant.id, claimed: true, actor: asParticipant(p.token) }));
    }
    const snap = await snapshotOf(slug);
    const split = splitBill({ ...snap.bill, ...snap });
    expect(split.participants.map((p) => p.totalCents).sort().reverse()).toEqual([334, 333, 333]);
  });

  it("rejects a participant or item from another bill", async () => {
    const a = await bills.create("Bill A");
    const b = await bills.create("Bill B");
    const pat = ok(await joinBill({ billId: b.billId, displayName: "Pat" }));
    const alex = ok(await joinBill({ billId: a.billId, displayName: "Alex" }));

    // Pat's token on bill A.
    const crossParticipant = await setClaim({
      billId: a.billId,
      itemId: a.snapshot.items[0].id,
      participantId: pat.participant.id,
      claimed: true,
      actor: asParticipant(pat.token),
    });
    expect(crossParticipant).toMatchObject({ ok: false, code: "unauthorized" });

    // Alex on bill A claiming bill B's item.
    const crossItem = await setClaim({
      billId: a.billId,
      itemId: b.snapshot.items[0].id,
      participantId: alex.participant.id,
      claimed: true,
      actor: asParticipant(alex.token),
    });
    expect(crossItem).toMatchObject({ ok: false, code: "not_found" });
  });
});

describe("reissueParticipantLink", () => {
  it("replaces the token so the old link stops working", async () => {
    const { billId, hostToken, snapshot } = await bills.create("Reissue");
    const alex = ok(await joinBill({ billId, displayName: "Alex" }));
    const itemId = snapshot.items[0].id;
    const claimAs = (token: string) =>
      setClaim({ billId, itemId, participantId: alex.participant.id, claimed: true, actor: asParticipant(token) });

    expect(await reissueParticipantLink({ billId, hostToken: alex.token, participantId: alex.participant.id })).toMatchObject({
      code: "unauthorized",
    });
    const fresh = ok(await reissueParticipantLink({ billId, hostToken, participantId: alex.participant.id }));
    expect(fresh.token).not.toBe(alex.token);
    expect(await claimAs(alex.token)).toMatchObject({ ok: false, code: "unauthorized" });
    expect((await claimAs(fresh.token)).ok).toBe(true);
  });
});

describe("setPaid", () => {
  it("is host-only and scoped to the bill", async () => {
    const { billId, slug, hostToken } = await bills.create("Paid");
    const other = await bills.create("Other paid");
    const alex = ok(await joinBill({ billId, displayName: "Alex" }));
    const pat = ok(await joinBill({ billId: other.billId, displayName: "Pat" }));

    expect(await setPaid({ billId, hostToken: alex.token, participantId: alex.participant.id, isPaid: true })).toMatchObject({
      code: "unauthorized",
    });
    expect(await setPaid({ billId, hostToken, participantId: alex.participant.id, isPaid: true })).toEqual({ ok: true, data: null });
    expect((await snapshotOf(slug)).participants[0].isPaid).toBe(true);
    expect(await setPaid({ billId, hostToken, participantId: pat.participant.id, isPaid: true })).toMatchObject({
      code: "not_found",
    });
  });
});

describe.skipIf(!BASE_URL)("rendered page", () => {
  it("shows participants but never their tokens", async () => {
    const { billId, slug, hostToken } = await bills.create("Rendered people");
    const alex = ok(await joinBill({ billId, displayName: "Alex" }));
    const page = await fetchPage(`/b/${slug}`);
    expect(page.html).toContain("Alex");
    expect(page.html).not.toContain(alex.token);
    expect(page.html).not.toContain(hostToken);
  });
});
