import { describe, expect, it } from "vitest";
import type { BillSnapshot } from "./bill-snapshot";
import { breakdowns } from "./breakdown";
import { type Adjustment, splitBill } from "./split";

function bill(
  items: Array<[string, number]>,
  claims: Array<[string, string]>,
  extras: { surcharge?: Adjustment; tax?: Adjustment; discount?: Adjustment } = {},
  people = ["a", "b", "c"],
): BillSnapshot {
  return {
    bill: {
      id: "b",
      slug: "abcdEFGH12",
      title: "Dinner",
      payerName: "Kehan",
      surcharge: extras.surcharge ?? null,
      tax: extras.tax ?? null,
      discount: extras.discount ?? null,
      payment: null,
      updatedAt: "2026-12-27T00:00:00+00:00",
    },
    participants: people.map((id, i) => ({ id, displayName: id, isPaid: false, createdAt: `2026-12-27T00:00:0${i}+00:00` })),
    items: items.map(([name, priceCents], i) => ({ id: `i${i}`, name, priceCents, position: i, createdAt: "2026-12-27T00:00:00+00:00" })),
    claims: claims.map(([itemId, participantId]) => ({ itemId, participantId })),
  };
}

const run = (s: BillSnapshot) => breakdowns(s, splitBill({ ...s.bill, ...s }));

describe("breakdowns", () => {
  it("lists each person's items and their share of each", () => {
    const s = bill(
      [
        ["Pizza", 1000],
        ["Beer", 900],
      ],
      [
        ["i0", "a"],
        ["i0", "b"],
        ["i0", "c"],
        ["i1", "a"],
      ],
    );
    const a = run(s).get("a")!;
    expect(a.items).toEqual([
      { itemId: "i0", name: "Pizza", cents: 334, sharedWith: 3 },
      { itemId: "i1", name: "Beer", cents: 900, sharedWith: 1 },
    ]);
    expect(a.subtotalCents).toBe(1234);
    expect(a.extras).toEqual([]);
    expect(a.totalCents).toBe(1234);
  });

  it("shows each extra separately, signed, adding up to the total", () => {
    const s = bill([["Pizza", 3000]], [["i0", "a"], ["i0", "b"], ["i0", "c"]], {
      surcharge: { kind: "percent", bps: 1000 },
      tax: { kind: "fixed", cents: 100 },
      discount: { kind: "fixed", cents: 200 },
    });
    const result = run(s);
    for (const person of result.values()) {
      expect(person.extras.map((e) => e.kind)).toEqual(["surcharge", "tax", "discount"]);
      expect(person.extras.find((e) => e.kind === "discount")!.cents).toBeLessThan(0);
      expect(person.subtotalCents + person.extras.reduce((s, e) => s + e.cents, 0)).toBe(person.totalCents);
    }
    expect(result.get("a")!.extras).toEqual([
      { kind: "surcharge", cents: 100 },
      { kind: "tax", cents: 34 },
      { kind: "discount", cents: -67 },
    ]);
  });

  it("gives someone with nothing claimed an empty breakdown", () => {
    const s = bill([["Pizza", 3000]], [["i0", "a"]], { surcharge: { kind: "fixed", cents: 300 } });
    expect(run(s).get("c")).toEqual({ items: [], subtotalCents: 0, extras: [], totalCents: 0 });
  });

  it("always adds up exactly (randomised)", () => {
    let seed = 7;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    const adj = (): Adjustment => (rand(2) ? { kind: "fixed", cents: rand(3000) } : { kind: "percent", bps: rand(2500) });

    for (let run_ = 0; run_ < 300; run_++) {
      const people = Array.from({ length: rand(5) + 1 }, (_, i) => `p${i}`);
      const items = Array.from({ length: rand(6) + 1 }, (_, i): [string, number] => [`Item ${i}`, rand(9000) + 1]);
      const claims = items.flatMap((_, i) => people.filter(() => rand(3) === 0).map((p): [string, string] => [`i${i}`, p]));
      const s = bill(items, claims, { surcharge: adj(), tax: adj(), discount: adj() }, people);
      const split = splitBill({ ...s.bill, ...s });
      for (const [id, b] of breakdowns(s, split)) {
        const person = split.participants.find((p) => p.participantId === id)!;
        expect(b.items.reduce((sum, i) => sum + i.cents, 0)).toBe(person.subtotalCents);
        expect(b.subtotalCents + b.extras.reduce((sum, e) => sum + e.cents, 0)).toBe(person.totalCents);
      }
    }
  });
});
