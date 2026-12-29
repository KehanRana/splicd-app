/** Settlement figures and the plain-text summary for pasting into a group chat (Flow C, FR-9). */
import type { BillSnapshot } from "./bill-snapshot";
import { formatCents } from "./money";
import { paymentLines } from "./payment";
import type { SplitResult } from "./split";

/** True if this participant is the person who paid. Matches by name, like the join form's uniqueness check. */
export function isPayer(displayName: string, payerName: string): boolean {
  return displayName.trim().toLowerCase() === payerName.trim().toLowerCase();
}

export interface Settlement {
  rows: Array<{
    participantId: string;
    displayName: string;
    subtotalCents: number;
    adjustmentCents: number;
    totalCents: number;
    isPaid: boolean;
    isPayer: boolean;
  }>;
  /** Owed by people who haven't paid yet, excluding the payer's own share. */
  outstandingCents: number;
  paidCount: number;
  /** Everyone except the payer. */
  owingCount: number;
}

export function settle(snapshot: BillSnapshot, split: SplitResult): Settlement {
  const totals = new Map(split.participants.map((p) => [p.participantId, p]));
  const rows = snapshot.participants.map((p) => {
    const t = totals.get(p.id);
    return {
      participantId: p.id,
      displayName: p.displayName,
      subtotalCents: t?.subtotalCents ?? 0,
      adjustmentCents: t?.adjustmentCents ?? 0,
      totalCents: t?.totalCents ?? 0,
      isPaid: p.isPaid,
      isPayer: isPayer(p.displayName, snapshot.bill.payerName),
    };
  });
  const owing = rows.filter((r) => !r.isPayer);
  return {
    rows,
    outstandingCents: owing.filter((r) => !r.isPaid).reduce((sum, r) => sum + r.totalCents, 0),
    paidCount: owing.filter((r) => r.isPaid).length,
    owingCount: owing.length,
  };
}

export function settlementText(snapshot: BillSnapshot, split: SplitResult, link: string): string {
  const { bill } = snapshot;
  const { rows, outstandingCents } = settle(snapshot, split);
  const lines = [`${bill.title}`, `Paid by ${bill.payerName} · Total ${formatCents(split.billTotalCents)}`, ""];

  if (rows.length === 0) {
    lines.push("No one has claimed anything yet.");
  } else {
    for (const r of rows) {
      if (r.isPayer) lines.push(`${r.displayName}: ${formatCents(r.totalCents)} (paid the bill)`);
      else lines.push(`${r.displayName} owes ${formatCents(r.totalCents)}${r.isPaid ? " ✓ paid" : ""}`);
    }
  }

  lines.push("");
  if (split.unclaimedTotalCents > 0) lines.push(`Still unclaimed: ${formatCents(split.unclaimedTotalCents)}`);
  if (rows.some((r) => !r.isPayer)) lines.push(`Still to collect: ${formatCents(outstandingCents)}`);
  const pay = paymentLines(bill.payerName, bill.payment);
  if (pay.length > 0) lines.push("", ...pay, "");
  lines.push(`Tap what you had: ${link}`);
  return lines.join("\n");
}
