/**
 * A compact view of a bill for the "Your bills" list on the home page. People appear only by
 * id, never by name: the list only needs to know what *you* owe or are owed.
 */
import type { BillSnapshot } from "./bill-snapshot";
import { settle } from "./settlement";
import { splitBill } from "./split";

export interface BillSummary {
  slug: string;
  title: string;
  payerName: string;
  createdAt: string;
  totalCents: number;
  unclaimedCents: number;
  /** Still owed to the payer by people who haven't paid, excluding the payer's own share. */
  outstandingCents: number;
  paidCount: number;
  owingCount: number;
  /** By participant id, so a device can find its own share. */
  people: Record<string, { totalCents: number; isPaid: boolean; isPayer: boolean }>;
}

export function summarizeBill(snapshot: BillSnapshot, createdAt: string): BillSummary {
  const split = splitBill({ ...snapshot.bill, ...snapshot });
  const settlement = settle(snapshot, split);
  return {
    slug: snapshot.bill.slug,
    title: snapshot.bill.title,
    payerName: snapshot.bill.payerName,
    createdAt,
    totalCents: split.billTotalCents,
    unclaimedCents: split.unclaimedTotalCents,
    outstandingCents: settlement.outstandingCents,
    paidCount: settlement.paidCount,
    owingCount: settlement.owingCount,
    people: Object.fromEntries(
      settlement.rows.map((r) => [r.participantId, { totalCents: r.totalCents, isPaid: r.isPaid, isPayer: r.isPayer }]),
    ),
  };
}

export type BillStatus =
  | { kind: "collect"; cents: number } // Host: money still to come in.
  | { kind: "settled" } // Host: everyone who owes has paid.
  | { kind: "waiting" } // Host: nobody has joined yet.
  | { kind: "owe"; cents: number } // Participant: what you owe the payer.
  | { kind: "paid" } // Participant: marked as paid.
  | { kind: "payer" } // Participant who is also the payer.
  | { kind: "nothing" }; // Participant with nothing claimed yet.

/** The one line that matters to this device: what's left to collect, or what you owe. */
export function billStatus(summary: BillSummary, view: { isHost: boolean; participantId: string | null }): BillStatus {
  const me = view.participantId ? summary.people[view.participantId] : undefined;
  if (view.isHost) {
    if (summary.owingCount === 0) return { kind: "waiting" };
    return summary.outstandingCents > 0 ? { kind: "collect", cents: summary.outstandingCents } : { kind: "settled" };
  }
  if (!me) return { kind: "nothing" };
  if (me.isPayer) return { kind: "payer" };
  if (me.isPaid) return { kind: "paid" };
  return me.totalCents > 0 ? { kind: "owe", cents: me.totalCents } : { kind: "nothing" };
}
