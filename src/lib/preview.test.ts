import { describe, expect, it } from "vitest";
import type { BillSnapshot } from "./bill-snapshot";
import { HOME_PREVIEW, billPreview } from "./preview";

const snapshot: BillSnapshot = {
  bill: {
    id: "b",
    slug: "abcdEFGH12",
    title: "Sunday Lunch",
    payerName: "Lemur",
    surcharge: { kind: "percent", bps: 1000 },
    tax: null,
    discount: { kind: "fixed", cents: 200 },
    payment: null,
    updatedAt: "2026-12-27T00:00:00+00:00",
  },
  participants: [{ id: "p1", displayName: "Alex", isPaid: false, createdAt: "2026-12-27T00:00:01+00:00" }],
  items: [
    { id: "i1", name: "Parma", priceCents: 2400, position: 0, createdAt: "2026-12-27T00:00:00+00:00" },
    { id: "i2", name: "Beer", priceCents: 1000, position: 1, createdAt: "2026-12-27T00:00:00+00:00" },
  ],
  claims: [{ itemId: "i1", participantId: "p1" }],
};

describe("billPreview", () => {
  it("describes the bill with its payer and total", () => {
    const preview = billPreview(snapshot);
    // $34.00 + 10% ($3.40) - $2.00
    expect(preview.title).toBe("Sunday Lunch");
    expect(preview.description).toBe("Paid by Lemur · $35.40. Tap what you had and see what you owe.");
    expect(preview.card).toEqual({
      kind: "bill",
      title: "Sunday Lunch",
      payerName: "Lemur",
      total: "$35.40",
      // Beer ($10.00) plus its share of extras is unclaimed.
      meta: "2 items · $10.41 still to claim",
      cta: "Tap what you had",
    });
  });

  it("says when everything is claimed", () => {
    const all = { ...snapshot, claims: [...snapshot.claims, { itemId: "i2", participantId: "p1" }] };
    expect(billPreview(all).card).toMatchObject({ meta: "2 items · everything’s claimed" });
  });

  it("never mentions who has joined", () => {
    expect(JSON.stringify(billPreview(snapshot))).not.toContain("Alex");
  });

  it("uses a singular for one item, and says nothing about claims before anyone joins", () => {
    const one = { ...snapshot, items: snapshot.items.slice(0, 1), participants: [], claims: [] };
    expect(billPreview(one).card).toMatchObject({ meta: "1 item · $24.40 still to claim" });
    const allClaimedNoOne = { ...snapshot, items: [], participants: [], claims: [] };
    expect(billPreview(allClaimedNoOne).card).toMatchObject({ meta: "0 items" });
  });

  it("has a home card with the DESIGN.md tagline", () => {
    expect(HOME_PREVIEW).toMatchObject({ kind: "home", headline: "Splitting bills as easily as splitting the dinner." });
  });
});
