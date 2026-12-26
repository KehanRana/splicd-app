/**
 * Bill split engine. Pure, integer-cent math only.
 *
 * Notes:
 * - Adjustments can be a fixed amount or a percentage (basis points) of the items subtotal.
 * - Adjustments are apportioned against the FULL items subtotal, not just the claimed part.
 *   The share belonging to unclaimed items stays in an "unclaimed" bucket, so a person's
 *   total does not jump when someone else claims or unclaims an item.
 * - The discount is capped so the bill total can never go negative.
 */

export type Adjustment =
  | { kind: "fixed"; cents: number }
  /** 1 bps = 0.01%, so 10% = 1000 bps. */
  | { kind: "percent"; bps: number };

export interface SplitInput {
  /** Join order. It decides who gets leftover cents, so keep it stable (e.g. by created_at). */
  participants: ReadonlyArray<{ id: string }>;
  /** Display order. It is used to rotate who gets leftover cents from item to item. */
  items: ReadonlyArray<{ id: string; priceCents: number }>;
  claims: ReadonlyArray<{ itemId: string; participantId: string }>;
  surcharge?: Adjustment | null;
  tax?: Adjustment | null;
  discount?: Adjustment | null;
}

export interface ItemSplit {
  itemId: string;
  priceCents: number;
  /** Claimants in participant order with their exact share. Empty means unclaimed. */
  shares: Array<{ participantId: string; cents: number }>;
}

export interface ParticipantTotal {
  participantId: string;
  subtotalCents: number;
  /** Can be negative when the discount is larger than surcharge + tax. */
  adjustmentCents: number;
  totalCents: number;
}

export interface SplitResult {
  itemsSubtotalCents: number;
  surchargeCents: number;
  taxCents: number;
  discountCents: number;
  netAdjustmentCents: number;
  billTotalCents: number;
  items: ItemSplit[];
  participants: ParticipantTotal[];
  claimedSubtotalCents: number;
  unclaimedItemsCents: number;
  unclaimedAdjustmentCents: number;
  /** Unclaimed items plus their share of adjustments (the "Unclaimed AUD" figure). */
  unclaimedTotalCents: number;
}

function assertCents(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer, got ${value}`);
  }
}

/** Rounds a percentage of `baseCents` to the nearest cent, with halves rounded up. */
export function percentOfCents(baseCents: number, bps: number): number {
  assertCents(baseCents, "baseCents");
  assertCents(bps, "bps");
  return Math.floor((baseCents * bps + 5000) / 10000);
}

export function resolveAdjustment(
  adjustment: Adjustment | null | undefined,
  itemsSubtotalCents: number,
): number {
  if (!adjustment) return 0;
  if (adjustment.kind === "fixed") {
    assertCents(adjustment.cents, "adjustment cents");
    return adjustment.cents;
  }
  return percentOfCents(itemsSubtotalCents, adjustment.bps);
}

/**
 * Largest-remainder apportionment: splits `total` (which may be negative) across `weights`
 * so the parts sum to exactly `total`. Leftover cents go to the largest fractional
 * remainders. Ties are broken by index, starting from `tieOffset`.
 * If every weight is zero, every part is zero.
 */
export function allocate(total: number, weights: readonly number[], tieOffset = 0): number[] {
  if (!Number.isSafeInteger(total)) throw new RangeError(`total must be an integer, got ${total}`);
  weights.forEach((w, i) => assertCents(w, `weights[${i}]`));

  const n = weights.length;
  const weightSum = weights.reduce((a, b) => a + b, 0);
  if (n === 0 || weightSum === 0 || total === 0) return weights.map(() => 0);

  const sign = total < 0 ? -1 : 1;
  const magnitude = Math.abs(total);
  if (!Number.isSafeInteger(magnitude * weightSum)) {
    throw new RangeError("amounts too large to split safely");
  }

  const parts = weights.map((w) => Math.floor((magnitude * w) / weightSum));
  const remainders = weights.map((w, i) => ({ i, r: (magnitude * w) % weightSum }));
  let leftover = magnitude - parts.reduce((a, b) => a + b, 0);

  const offset = ((tieOffset % n) + n) % n;
  remainders.sort((a, b) => b.r - a.r || ((a.i - offset + n) % n) - ((b.i - offset + n) % n));
  for (const { i, r } of remainders) {
    if (leftover === 0 || r === 0) break;
    parts[i] += 1;
    leftover -= 1;
  }

  // `|| 0` turns -0 into 0 so it never renders as "-$0.00".
  return parts.map((p) => sign * p || 0);
}

export function splitBill(input: SplitInput): SplitResult {
  const participantIndex = new Map(input.participants.map((p, i) => [p.id, i]));
  if (participantIndex.size !== input.participants.length) {
    throw new Error("duplicate participant id");
  }
  input.items.forEach((item) => assertCents(item.priceCents, `price of item ${item.id}`));

  // Claims can briefly point at deleted rows while realtime events arrive. Ignore those,
  // and ignore duplicate claims.
  const claimantsByItem = new Map<string, Set<string>>(input.items.map((it) => [it.id, new Set()]));
  for (const claim of input.claims) {
    if (participantIndex.has(claim.participantId)) {
      claimantsByItem.get(claim.itemId)?.add(claim.participantId);
    }
  }

  const subtotals = input.participants.map(() => 0);
  let unclaimedItemsCents = 0;

  const items: ItemSplit[] = input.items.map((item, itemIdx) => {
    const claimants = [...claimantsByItem.get(item.id)!].sort(
      (a, b) => participantIndex.get(a)! - participantIndex.get(b)!,
    );
    if (claimants.length === 0) {
      unclaimedItemsCents += item.priceCents;
      return { itemId: item.id, priceCents: item.priceCents, shares: [] };
    }
    // Rotate the tie-break per item so the same person doesn't always absorb the extra cent.
    const parts = allocate(item.priceCents, claimants.map(() => 1), itemIdx);
    const shares = claimants.map((participantId, i) => {
      subtotals[participantIndex.get(participantId)!] += parts[i];
      return { participantId, cents: parts[i] };
    });
    return { itemId: item.id, priceCents: item.priceCents, shares };
  });

  const itemsSubtotalCents = input.items.reduce((a, it) => a + it.priceCents, 0);
  const claimedSubtotalCents = itemsSubtotalCents - unclaimedItemsCents;

  const surchargeCents = resolveAdjustment(input.surcharge, itemsSubtotalCents);
  const taxCents = resolveAdjustment(input.tax, itemsSubtotalCents);
  const discountCents = Math.min(
    resolveAdjustment(input.discount, itemsSubtotalCents),
    itemsSubtotalCents + surchargeCents + taxCents,
  );
  const netAdjustmentCents = surchargeCents + taxCents - discountCents;

  // Unclaimed items act as one extra weight, so their share of the adjustment stays unallocated.
  // With no priced items there is nothing to weight by, so the whole adjustment stays unclaimed.
  const adjustmentParts =
    itemsSubtotalCents === 0
      ? [...subtotals.map(() => 0), netAdjustmentCents]
      : allocate(netAdjustmentCents, [...subtotals, unclaimedItemsCents]);
  const unclaimedAdjustmentCents = adjustmentParts[subtotals.length];

  const participants: ParticipantTotal[] = input.participants.map((p, i) => ({
    participantId: p.id,
    subtotalCents: subtotals[i],
    adjustmentCents: adjustmentParts[i],
    totalCents: subtotals[i] + adjustmentParts[i],
  }));

  return {
    itemsSubtotalCents,
    surchargeCents,
    taxCents,
    discountCents,
    netAdjustmentCents,
    billTotalCents: itemsSubtotalCents + netAdjustmentCents,
    items,
    participants,
    claimedSubtotalCents,
    unclaimedItemsCents,
    unclaimedAdjustmentCents,
    unclaimedTotalCents: unclaimedItemsCents + unclaimedAdjustmentCents,
  };
}
