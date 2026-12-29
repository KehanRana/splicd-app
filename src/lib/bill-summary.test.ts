import { describe, expect, it } from "vitest";
import type { BillSnapshot } from "./bill-snapshot";
import { billStatus, summarizeBill } from "./bill-summary";

const snapshot: BillSnapshot = {
  bill: {
    id: "b",
    slug: "abcdEFGH12",
    title: "Sunday Lunch",
    payerName: "Kehan",
    surcharge: null,
    tax: null,
    discount: null,
    payment: null,
    updatedAt: "2026-12-27T00:00:00+00:00",
  },
  participants: [
    { id: "k", displayName: "Kehan", isPaid: false, createdAt: "2026-12-27T00:00:01+00:00" },
    { id: "a", displayName: "Alex", isPaid: true, createdAt: "2026-12-27T00:00:02+00:00" },
    { id: "s", displayName: "Sam", isPaid: false, createdAt: "2026-12-27T00:00:03+00:00" },
  ],
  items: [
    { id: "i1", name: "Pizza", priceCents: 3000, position: 0, createdAt: "2026-12-27T00:00:00+00:00" },
    { id: "i2", name: "Beer", priceCents: 1000, position: 1, createdAt: "2026-12-27T00:00:00+00:00" },
  ],
  claims: [
    { itemId: "i1", participantId: "k" },
    { itemId: "i1", participantId: "a" },
    { itemId: "i1", participantId: "s" },
  ],
};

const summary = summarizeBill(snapshot, "2026-12-27T00:00:00+00:00");

describe("summarizeBill", () => {
  it("totals the bill and what's still to collect, leaving out the payer", () => {
    expect(summary).toMatchObject({
      slug: "abcdEFGH12",
      title: "Sunday Lunch",
      totalCents: 4000,
      unclaimedCents: 1000,
      outstandingCents: 1000, // Sam's $10. Alex has paid; Kehan is the payer.
      paidCount: 1,
      owingCount: 2,
    });
  });

  it("lists people by id only", () => {
    expect(summary.people).toEqual({
      k: { totalCents: 1000, isPaid: false, isPayer: true },
      a: { totalCents: 1000, isPaid: true, isPayer: false },
      s: { totalCents: 1000, isPaid: false, isPayer: false },
    });
    expect(JSON.stringify(summary)).not.toContain("Alex");
  });
});

describe("billStatus", () => {
  it("tells the host what's left to collect, or that it's settled", () => {
    expect(billStatus(summary, { isHost: true, participantId: "k" })).toEqual({ kind: "collect", cents: 1000 });
    const allPaid = summarizeBill(
      { ...snapshot, participants: snapshot.participants.map((p) => ({ ...p, isPaid: true })) },
      "2026-12-27T00:00:00+00:00",
    );
    expect(billStatus(allPaid, { isHost: true, participantId: null })).toEqual({ kind: "settled" });
    const empty = summarizeBill({ ...snapshot, participants: [], claims: [] }, "2026-12-27T00:00:00+00:00");
    expect(billStatus(empty, { isHost: true, participantId: null })).toEqual({ kind: "waiting" });
  });

  it("tells a participant what they owe, or that they've paid", () => {
    expect(billStatus(summary, { isHost: false, participantId: "s" })).toEqual({ kind: "owe", cents: 1000 });
    expect(billStatus(summary, { isHost: false, participantId: "a" })).toEqual({ kind: "paid" });
    expect(billStatus(summary, { isHost: false, participantId: "k" })).toEqual({ kind: "payer" });
  });

  it("handles a participant who was removed or hasn't claimed anything", () => {
    expect(billStatus(summary, { isHost: false, participantId: "gone" })).toEqual({ kind: "nothing" });
    const noClaims = summarizeBill({ ...snapshot, claims: [] }, "2026-12-27T00:00:00+00:00");
    expect(billStatus(noClaims, { isHost: false, participantId: "s" })).toEqual({ kind: "nothing" });
  });
});
