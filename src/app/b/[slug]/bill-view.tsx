"use client";

import { formatBps, formatCents } from "@/lib/money";
import type { BillSnapshot } from "@/lib/server/bills";
import { type Adjustment, splitBill } from "@/lib/split";
import { SharePanel } from "./share-panel";

function adjustmentLabel(name: string, adjustment: Adjustment | null) {
  return adjustment?.kind === "percent" ? `${name} (${formatBps(adjustment.bps)})` : name;
}

/** Read-only bill view. Flow B adds joining, claiming and realtime updates on top of this. */
export function BillView({ snapshot }: { snapshot: BillSnapshot }) {
  const { bill, participants, items, claims } = snapshot;
  const split = splitBill({ ...bill, participants, items, claims });
  const nameOf = new Map(participants.map((p) => [p.id, p.displayName]));
  const totalOf = new Map(split.participants.map((p) => [p.participantId, p.totalCents]));

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">{bill.title}</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          Paid by <span className="font-medium text-zinc-900 dark:text-zinc-100">{bill.payerName}</span> ·{" "}
          <span className="tabular-nums">{formatCents(split.billTotalCents)}</span>
        </p>
      </header>

      <SharePanel slug={bill.slug} billId={bill.id} />

      <section aria-labelledby="items-heading">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 id="items-heading" className="font-semibold">
            Items
          </h2>
          {split.unclaimedTotalCents > 0 && (
            <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
              <span aria-hidden="true">⚠ </span>
              {formatCents(split.unclaimedTotalCents)} unclaimed
            </p>
          )}
        </div>
        <ul className="flex flex-col gap-2">
          {split.items.map((item, i) => {
            const unclaimed = item.shares.length === 0;
            return (
              <li
                key={item.itemId}
                className={`min-h-14 rounded-lg border p-3 ${
                  unclaimed
                    ? "border-dashed border-amber-400 bg-amber-50/60 dark:border-amber-700 dark:bg-amber-950/40"
                    : "border-zinc-200 dark:border-zinc-800"
                }`}
              >
                <div className="flex justify-between gap-3">
                  <span className="font-medium">{items[i].name}</span>
                  <span className="tabular-nums">{formatCents(item.priceCents)}</span>
                </div>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  {unclaimed ? (
                    <span className="font-medium text-amber-800 dark:text-amber-300">Unclaimed</span>
                  ) : (
                    item.shares.map((s) => `${nameOf.get(s.participantId)} ${formatCents(s.cents)}`).join(" · ")
                  )}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="summary-heading">
        <h2 id="summary-heading" className="mb-2 font-semibold">
          Summary
        </h2>
        {participants.length === 0 ? (
          <p className="rounded-lg bg-zinc-100 p-4 text-sm text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
            No one has joined yet. Share the link so everyone can tap what they had.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {participants.map((p) => (
              <li key={p.id} className="flex min-h-14 items-center justify-between gap-3 px-3">
                <span className="font-medium">{p.displayName}</span>
                <span className="flex items-center gap-2">
                  <span className="tabular-nums">{formatCents(totalOf.get(p.id) ?? 0)}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      p.isPaid
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200"
                        : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                    }`}
                  >
                    {p.isPaid ? "✓ Paid" : "Unpaid"}
                  </span>
                </span>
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
        </dl>
      </section>
    </div>
  );
}
