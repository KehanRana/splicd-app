"use client";

import type { BillSnapshot } from "@/lib/bill-snapshot";
import { shareLink } from "@/lib/bill-session";
import { formatBps, formatCents } from "@/lib/money";
import { settle, settlementText } from "@/lib/settlement";
import type { Adjustment, SplitResult } from "@/lib/split";
import { CopyButton } from "./share-panel";

function adjustmentLabel(name: string, adjustment: Adjustment | null) {
  return adjustment?.kind === "percent" ? `${name} (${formatBps(adjustment.bps)})` : name;
}

function signedCents(cents: number) {
  return cents < 0 ? `−${formatCents(-cents)}` : `+${formatCents(cents)}`;
}

/** Flow C: what everyone owes the payer, with Mark as paid for the host (FR-8) and Copy summary (FR-9). */
export function SettlementSection({
  snapshot,
  split,
  meId,
  isHost,
  onTogglePaid,
}: {
  snapshot: BillSnapshot;
  split: SplitResult;
  meId: string | undefined;
  isHost: boolean;
  onTogglePaid: (participantId: string, isPaid: boolean) => void;
}) {
  const { bill } = snapshot;
  const settlement = settle(snapshot, split);

  return (
    <section aria-labelledby="summary-heading">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 id="summary-heading" className="font-semibold">
          Who owes {bill.payerName}
        </h2>
        {settlement.owingCount > 0 && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {settlement.paidCount} of {settlement.owingCount} paid
          </p>
        )}
      </div>

      {settlement.rows.length === 0 ? (
        <p className="rounded-lg bg-zinc-100 p-4 text-sm text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
          No one has joined yet. Share the link so everyone can tap what they had.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {settlement.rows.map((row) => (
            <li key={row.participantId} className="flex min-h-16 items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate font-medium">
                  {row.displayName}
                  {row.participantId === meId && <span className="font-normal text-zinc-500"> (you)</span>}
                </p>
                <p className="text-xs tabular-nums text-zinc-500">
                  Items {formatCents(row.subtotalCents)}
                  {row.adjustmentCents !== 0 && <> · Extras {signedCents(row.adjustmentCents)}</>}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="font-semibold tabular-nums">{formatCents(row.totalCents)}</span>
                {row.isPayer ? (
                  <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                    Paid the bill
                  </span>
                ) : isHost ? (
                  <button
                    type="button"
                    aria-pressed={row.isPaid}
                    aria-label={`${row.displayName} has paid`}
                    onClick={() => onTogglePaid(row.participantId, !row.isPaid)}
                    className="h-11 min-w-24 rounded-lg border px-3 text-sm font-semibold aria-pressed:border-emerald-700 aria-pressed:bg-emerald-700 aria-pressed:text-white border-zinc-300 text-zinc-700 hover:border-emerald-600 dark:border-zinc-700 dark:text-zinc-300"
                  >
                    {row.isPaid ? "✓ Paid" : "Mark paid"}
                  </button>
                ) : (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      row.isPaid
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200"
                        : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                    }`}
                  >
                    {row.isPaid ? "✓ Paid" : "Unpaid"}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <dl className="mt-4 flex flex-col gap-1 text-sm tabular-nums text-zinc-600 dark:text-zinc-400">
        <div className="flex justify-between">
          <dt>Items</dt>
          <dd>{formatCents(split.itemsSubtotalCents)}</dd>
        </div>
        {split.surchargeCents > 0 && (
          <div className="flex justify-between">
            <dt>{adjustmentLabel("Surcharge", bill.surcharge)}</dt>
            <dd>{formatCents(split.surchargeCents)}</dd>
          </div>
        )}
        {split.taxCents > 0 && (
          <div className="flex justify-between">
            <dt>{adjustmentLabel("Tax", bill.tax)}</dt>
            <dd>{formatCents(split.taxCents)}</dd>
          </div>
        )}
        {split.discountCents > 0 && (
          <div className="flex justify-between">
            <dt>{adjustmentLabel("Discount", bill.discount)}</dt>
            <dd>−{formatCents(split.discountCents)}</dd>
          </div>
        )}
        <div className="flex justify-between border-t border-zinc-200 pt-2 text-base font-semibold text-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <dt>Total</dt>
          <dd>{formatCents(split.billTotalCents)}</dd>
        </div>
        {split.unclaimedTotalCents > 0 && (
          <div className="flex justify-between font-medium text-amber-800 dark:text-amber-300">
            <dt>
              <span aria-hidden="true">⚠ </span>Unclaimed
            </dt>
            <dd>{formatCents(split.unclaimedTotalCents)}</dd>
          </div>
        )}
        {settlement.owingCount > 0 && (
          <div className="flex justify-between">
            <dt>Still to collect</dt>
            <dd>{formatCents(settlement.outstandingCents)}</dd>
          </div>
        )}
      </dl>

      <CopyButton
        text={() => settlementText(snapshot, split, shareLink(bill.slug))}
        label="Copy summary for the group chat"
        className="mt-4 w-full"
      />
    </section>
  );
}
