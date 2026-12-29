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
    expect(preview.card.total).toBe("$35.40");
    expect(preview.card.lines).toEqual([
      { label: "2 items", amount: "$34.00" },
      { label: "Surcharge 10%", amount: "$3.40" },
      { label: "Discount", amount: "−$2.00" },
    ]);
  });

  it("shows how much is still unclaimed", () => {
    // Beer ($10.00) plus its share of extras is unclaimed.
    expect(billPreview(snapshot).card.status).toEqual({ label: "Still to claim", amount: "$10.41", tone: "warn" });
  });

  it("says when everything is claimed", () => {
    const all = { ...snapshot, claims: [...snapshot.claims, { itemId: "i2", participantId: "p1" }] };
    expect(billPreview(all).card.status).toMatchObject({ label: "Everything’s claimed" });
  });

  it("never mentions who has joined", () => {
    expect(JSON.stringify(billPreview(snapshot))).not.toContain("Alex");
  });

  it("uses a singular for one item", () => {
    const one = { ...snapshot, items: snapshot.items.slice(0, 1), claims: [] };
    expect(billPreview(one).card.lines[0].label).toBe("1 item");
  });

  it("has a home card whose sample lines add up", () => {
    // $24.00 + $18.00 = $42.00, 10% = $4.20, total $46.20.
    expect(HOME_PREVIEW.total).toBe("$46.20");
  });
});
