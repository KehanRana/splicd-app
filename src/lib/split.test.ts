import { describe, expect, it } from "vitest";
import { allocate, percentOfCents, splitBill, type SplitInput } from "./split";

const people = (...ids: string[]) => ids.map((id) => ({ id }));
const totals = (input: SplitInput) =>
  Object.fromEntries(splitBill(input).participants.map((p) => [p.participantId, p.totalCents]));

describe("allocate", () => {
  it("splits evenly when there is no remainder", () => {
    expect(allocate(900, [1, 1, 1])).toEqual([300, 300, 300]);
  });

  it("gives leftover cents to the largest remainders", () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(10, [3, 7])).toEqual([3, 7]);
    expect(allocate(1, [1, 2])).toEqual([0, 1]);
  });

  it("rotates ties using tieOffset", () => {
    expect(allocate(100, [1, 1, 1], 1)).toEqual([33, 34, 33]);
    expect(allocate(100, [1, 1, 1], 5)).toEqual([33, 33, 34]);
  });

  it("handles negative totals symmetrically", () => {
    expect(allocate(-100, [1, 1, 1])).toEqual([-34, -33, -33]);
  });

  it("returns zeros when all weights are zero", () => {
    expect(allocate(500, [0, 0])).toEqual([0, 0]);
    expect(allocate(500, [])).toEqual([]);
  });

  it("rejects non-integer or negative weights", () => {
    expect(() => allocate(100, [1.5])).toThrow(RangeError);
    expect(() => allocate(100, [-1])).toThrow(RangeError);
    expect(() => allocate(1.5, [1])).toThrow(RangeError);
  });
});

describe("percentOfCents", () => {
  it("rounds half up to the nearest cent", () => {
    expect(percentOfCents(10000, 1000)).toBe(1000); // 10% of $100
    expect(percentOfCents(1005, 1000)).toBe(101); // 100.5¢ -> 101¢
    expect(percentOfCents(1004, 1000)).toBe(100); // 100.4¢ -> 100¢
    expect(percentOfCents(999, 150)).toBe(15); // 1.5% of $9.99 = 14.985¢ -> 15¢
  });
});

describe("splitBill", () => {
  it("splits a $10.00 item three ways as 334/333/333 (acceptance criterion 3)", () => {
    const result = splitBill({
      participants: people("a", "b", "c"),
      items: [{ id: "i1", priceCents: 1000 }],
      claims: ["a", "b", "c"].map((p) => ({ itemId: "i1", participantId: p })),
    });
    expect(result.items[0].shares.map((s) => s.cents)).toEqual([334, 333, 333]);
    expect(result.participants.map((p) => p.totalCents)).toEqual([334, 333, 333]);
    expect(result.unclaimedTotalCents).toBe(0);
  });

  it("rotates the extra cent across items so one person doesn't always pay it", () => {
    const result = splitBill({
      participants: people("a", "b", "c"),
      items: [1, 2, 3].map((n) => ({ id: `i${n}`, priceCents: 1000 })),
      claims: ["i1", "i2", "i3"].flatMap((itemId) =>
        ["a", "b", "c"].map((participantId) => ({ itemId, participantId })),
      ),
    });
    expect(result.participants.map((p) => p.totalCents)).toEqual([1000, 1000, 1000]);
  });

  it("applies a 10% surcharge proportionally across 5 items (acceptance criterion 1)", () => {
    const input: SplitInput = {
      participants: people("a", "b"),
      items: [
        { id: "i1", priceCents: 2400 },
        { id: "i2", priceCents: 1800 },
        { id: "i3", priceCents: 3200 },
        { id: "i4", priceCents: 950 },
        { id: "i5", priceCents: 1250 },
      ],
      claims: [
        { itemId: "i1", participantId: "a" },
        { itemId: "i2", participantId: "b" },
        { itemId: "i3", participantId: "a" },
        { itemId: "i3", participantId: "b" },
        { itemId: "i4", participantId: "a" },
        { itemId: "i5", participantId: "b" },
      ],
      surcharge: { kind: "percent", bps: 1000 },
    };
    const result = splitBill(input);
    expect(result.itemsSubtotalCents).toBe(9600);
    expect(result.surchargeCents).toBe(960);
    expect(result.billTotalCents).toBe(10560);
    // a: 2400 + 1600 + 950 = 4950, b: 1800 + 1600 + 1250 = 4650
    expect(totals(input)).toEqual({ a: 4950 + 495, b: 4650 + 465 });
  });

  it("supports fixed adjustments and a discount larger than the surcharge", () => {
    const result = splitBill({
      participants: people("a", "b", "c"),
      items: [{ id: "i1", priceCents: 1000 }],
      claims: ["a", "b", "c"].map((p) => ({ itemId: "i1", participantId: p })),
      surcharge: { kind: "fixed", cents: 50 },
      discount: { kind: "fixed", cents: 200 },
    });
    expect(result.netAdjustmentCents).toBe(-150);
    expect(result.participants.map((p) => p.adjustmentCents)).toEqual([-50, -50, -50]);
    expect(result.participants.map((p) => p.totalCents)).toEqual([284, 283, 283]);
  });

  it("caps the discount so the bill total never goes negative", () => {
    const result = splitBill({
      participants: people("a"),
      items: [{ id: "i1", priceCents: 500 }],
      claims: [{ itemId: "i1", participantId: "a" }],
      discount: { kind: "fixed", cents: 9999 },
    });
    expect(result.discountCents).toBe(500);
    expect(result.billTotalCents).toBe(0);
    expect(result.participants[0].totalCents).toBe(0);
  });

  it("highlights unclaimed items and keeps their adjustment share unallocated", () => {
    const result = splitBill({
      participants: people("a", "b"),
      items: [
        { id: "i1", priceCents: 1000 },
        { id: "i2", priceCents: 1000 },
      ],
      claims: [{ itemId: "i1", participantId: "a" }],
      surcharge: { kind: "percent", bps: 1000 },
    });
    expect(result.items[1].shares).toEqual([]);
    expect(result.unclaimedItemsCents).toBe(1000);
    expect(result.unclaimedAdjustmentCents).toBe(100);
    expect(result.unclaimedTotalCents).toBe(1100);
    // a pays only the surcharge on their own item, not the whole surcharge.
    expect(result.participants[0]).toMatchObject({ subtotalCents: 1000, adjustmentCents: 100, totalCents: 1100 });
    expect(result.participants[1].totalCents).toBe(0);
  });

  it("keeps a person's total stable when others claim later", () => {
    const base: SplitInput = {
      participants: people("a", "b"),
      items: [
        { id: "i1", priceCents: 3000 },
        { id: "i2", priceCents: 2000 },
      ],
      claims: [{ itemId: "i1", participantId: "a" }],
      surcharge: { kind: "fixed", cents: 500 },
    };
    const before = totals(base).a;
    const after = totals({ ...base, claims: [...base.claims, { itemId: "i2", participantId: "b" }] }).a;
    expect(before).toBe(3300);
    expect(after).toBe(before);
  });

  it("gives everyone $0.00 and leaves adjustments unallocated when nothing is claimed", () => {
    const result = splitBill({
      participants: people("a", "b"),
      items: [{ id: "i1", priceCents: 1000 }],
      claims: [],
      tax: { kind: "fixed", cents: 100 },
    });
    expect(result.participants.map((p) => p.totalCents)).toEqual([0, 0]);
    expect(result.claimedSubtotalCents).toBe(0);
    expect(result.unclaimedTotalCents).toBe(1100);
  });

  it("handles a bill with no participants or no items", () => {
    expect(splitBill({ participants: [], items: [{ id: "i1", priceCents: 500 }], claims: [] }).unclaimedTotalCents).toBe(500);
    const empty = splitBill({ participants: people("a"), items: [], claims: [], surcharge: { kind: "fixed", cents: 100 } });
    expect(empty.participants[0].totalCents).toBe(0);
    expect(empty.unclaimedTotalCents).toBe(100);
  });

  it("ignores duplicate claims and claims for unknown items or participants", () => {
    const result = splitBill({
      participants: people("a", "b"),
      items: [{ id: "i1", priceCents: 1000 }],
      claims: [
        { itemId: "i1", participantId: "a" },
        { itemId: "i1", participantId: "a" },
        { itemId: "i1", participantId: "ghost" },
        { itemId: "deleted", participantId: "b" },
      ],
    });
    expect(result.items[0].shares).toEqual([{ participantId: "a", cents: 1000 }]);
  });

  it("orders claimants by participant order, not claim order", () => {
    const result = splitBill({
      participants: people("a", "b", "c"),
      items: [{ id: "i1", priceCents: 1000 }],
      claims: ["c", "a", "b"].map((p) => ({ itemId: "i1", participantId: p })),
    });
    expect(result.items[0].shares.map((s) => s.participantId)).toEqual(["a", "b", "c"]);
  });

  it("rejects invalid prices and duplicate participants", () => {
    expect(() => splitBill({ participants: [], items: [{ id: "i", priceCents: 9.99 }], claims: [] })).toThrow(RangeError);
    expect(() => splitBill({ participants: [], items: [{ id: "i", priceCents: -1 }], claims: [] })).toThrow(RangeError);
    expect(() => splitBill({ participants: people("a", "a"), items: [], claims: [] })).toThrow();
  });

  it("always sums exactly to the bill total (randomised)", () => {
    let seed = 42;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };

    for (let run = 0; run < 500; run++) {
      const participants = people(...Array.from({ length: rand(6) + 1 }, (_, i) => `p${i}`));
      const items = Array.from({ length: rand(8) + 1 }, (_, i) => ({ id: `i${i}`, priceCents: rand(20000) }));
      const claims = items.flatMap((it) =>
        participants.filter(() => rand(3) === 0).map((p) => ({ itemId: it.id, participantId: p.id })),
      );
      const adj = () =>
        rand(2) === 0 ? { kind: "fixed" as const, cents: rand(3000) } : { kind: "percent" as const, bps: rand(2500) };

      const r = splitBill({ participants, items, claims, surcharge: adj(), tax: adj(), discount: adj() });

      for (const item of r.items) {
        expect(item.shares.reduce((a, s) => a + s.cents, 0)).toBe(item.shares.length ? item.priceCents : 0);
      }
      const owed = r.participants.reduce((a, p) => a + p.totalCents, 0);
      expect(owed + r.unclaimedTotalCents).toBe(r.billTotalCents);
      expect(r.participants.reduce((a, p) => a + p.subtotalCents, 0)).toBe(r.claimedSubtotalCents);
      for (const p of r.participants) expect(p.totalCents).toBeGreaterThanOrEqual(0);
      if (r.unclaimedItemsCents === 0 && r.itemsSubtotalCents > 0) expect(r.unclaimedAdjustmentCents).toBe(0);
    }
  });
});
