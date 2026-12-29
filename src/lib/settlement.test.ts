import { describe, expect, it } from "vitest";
import type { BillSnapshot } from "./bill-snapshot";
import { isPayer, settle, settlementText } from "./settlement";
import { splitBill } from "./split";

const base: BillSnapshot = {
  bill: {
    id: "b",
    slug: "abcdEFGH12",
    title: "Friday dinner",
    payerName: "Kehan",
    surcharge: { kind: "percent", bps: 1000 },
    tax: null,
    discount: null,
    payment: null,
    updatedAt: "2026-12-27T00:00:00+00:00",
  },
  participants: [
    { id: "k", displayName: "kehan", isPaid: false, createdAt: "2026-12-27T00:00:01+00:00" },
    { id: "a", displayName: "Alex", isPaid: true, createdAt: "2026-12-27T00:00:02+00:00" },
    { id: "s", displayName: "Sam", isPaid: false, createdAt: "2026-12-27T00:00:03+00:00" },
  ],
  items: [
    { id: "i1", name: "Dumplings", priceCents: 3000, position: 0, createdAt: "2026-12-27T00:00:00+00:00" },
    { id: "i2", name: "Beer", priceCents: 1000, position: 1, createdAt: "2026-12-27T00:00:00+00:00" },
    { id: "i3", name: "Rice", priceCents: 500, position: 2, createdAt: "2026-12-27T00:00:00+00:00" },
  ],
  claims: [
    { itemId: "i1", participantId: "k" },
    { itemId: "i1", participantId: "a" },
    { itemId: "i1", participantId: "s" },
    { itemId: "i2", participantId: "s" },
  ],
};
const split = (s: BillSnapshot) => splitBill({ ...s.bill, ...s });

describe("isPayer", () => {
  it("matches names ignoring case and spaces", () => {
    expect(isPayer(" KEHAN", "Kehan ")).toBe(true);
    expect(isPayer("Kehan R", "Kehan")).toBe(false);
  });
});

describe("settle", () => {
  it("leaves the payer out of what's still to collect", () => {
    const result = settle(base, split(base));
    expect(result.rows.map((r) => [r.displayName, r.totalCents, r.isPayer])).toEqual([
      ["kehan", 1100, true],
      ["Alex", 1100, false],
      ["Sam", 2200, false],
    ]);
    expect(result.outstandingCents).toBe(2200); // Alex has paid, Kehan is the payer.
    expect(result).toMatchObject({ paidCount: 1, owingCount: 2 });
  });
});

describe("settlementText", () => {
  it("lists what everyone owes, unclaimed items and the link", () => {
    expect(settlementText(base, split(base), "https://splicd.app/b/abcdEFGH12")).toBe(
      [
        "Friday dinner",
        "Paid by Kehan · Total $49.50",
        "",
        "kehan: $11.00 (paid the bill)",
        "Alex owes $11.00 ✓ paid",
        "Sam owes $22.00",
        "",
        "Still unclaimed: $5.50",
        "Still to collect: $22.00",
        "Tap what you had: https://splicd.app/b/abcdEFGH12",
      ].join("\n"),
    );
  });

  it("tells the group chat how to pay the host", () => {
    const withPayment = {
      ...base,
      bill: {
        ...base.bill,
        payment: { payId: "0412345678", bank: { bsb: "062000", accountNumber: "12345678", accountName: "K Ran" } },
      },
    };
    const text = settlementText(withPayment, split(withPayment), "https://splicd.app/b/abcdEFGH12");
    expect(text).toContain(
      ["Pay Kehan:", "PayID 0412 345 678", "BSB 062-000 · Acc 12345678 · K Ran", "", "Tap what you had:"].join("\n"),
    );
  });

  it("handles a bill nobody has joined", () => {
    const empty = { ...base, participants: [], claims: [] };
    const text = settlementText(empty, split(empty), "L");
    expect(text).toContain("No one has claimed anything yet.");
    expect(text).not.toContain("Still to collect");
  });
});
