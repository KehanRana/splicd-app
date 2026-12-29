/**
 * Per-person breakdowns for the summary: which items each person had, their share of each,
 * and their share of each extra (surcharge, tax, discount). Every person's lines add up
 * exactly to the total splitBill() gave them.
 */
import type { BillSnapshot } from "./bill-snapshot";
import { type SplitResult, allocate } from "./split";

export type ExtraKind = "surcharge" | "tax" | "discount";

export interface Breakdown {
  items: Array<{ itemId: string; name: string; cents: number; sharedWith: number }>;
  subtotalCents: number;
  /** Signed: discount lines are negative. Only extras the bill actually has. */
  extras: Array<{ kind: ExtraKind; cents: number }>;
  totalCents: number;
}

export function breakdowns(snapshot: BillSnapshot, split: SplitResult): Map<string, Breakdown> {
  const nameOf = new Map(snapshot.items.map((i) => [i.id, i.name]));
  const people = split.participants;

  // Each extra is shared out the same way splitBill shares the combined adjustment: by
  // subtotal, with unclaimed items as one more share, largest-remainder rounding.
  const weights = [...people.map((p) => p.subtotalCents), split.unclaimedItemsCents];
  const extraAmounts: Array<[ExtraKind, number]> = [
    ["surcharge", split.surchargeCents],
    ["tax", split.taxCents],
    ["discount", -split.discountCents],
  ];
  const present = extraAmounts.filter(([, cents]) => cents !== 0);
  const shares = present.map(([, cents]) =>
    split.itemsSubtotalCents === 0 ? weights.map(() => 0) : allocate(cents, weights),
  );

  const result = new Map<string, Breakdown>();
  people.forEach((person, i) => {
    const items = split.items.flatMap((item) => {
      const share = item.shares.find((s) => s.participantId === person.participantId);
      return share
        ? [{ itemId: item.itemId, name: nameOf.get(item.itemId) ?? "", cents: share.cents, sharedWith: item.shares.length }]
        : [];
    });

    const extras = present.map(([kind], k) => ({ kind, cents: shares[k][i] }));
    // Rounding each extra separately can drift a cent or two from the combined adjustment;
    // put the difference on this person's largest extra so the lines add up exactly.
    const drift = person.adjustmentCents - extras.reduce((sum, e) => sum + e.cents, 0);
    if (drift !== 0 && extras.length > 0) {
      const largest = extras.reduce((a, b) => (Math.abs(b.cents) > Math.abs(a.cents) ? b : a));
      largest.cents += drift;
    }

    result.set(person.participantId, {
      items,
      subtotalCents: person.subtotalCents,
      extras: extras.filter((e) => e.cents !== 0),
      totalCents: person.totalCents,
    });
  });
  return result;
}
