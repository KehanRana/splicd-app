"use client";

import { Check } from "lucide-react";
import { useId, useState } from "react";
import { linkButtonClass, primaryButtonClass, sectionLabelClass, secondaryButtonClass } from "@/app/styles";
import { Avatar, SectionLabel } from "@/app/ui";
import type { BillSnapshot } from "@/lib/bill-snapshot";
import { shareLink } from "@/lib/bill-session";
import { type Breakdown, type ExtraKind, breakdowns } from "@/lib/breakdown";
import { formatBps, formatCents } from "@/lib/money";
import { type PaymentDetails, formatBsb, formatPayId, hasPaymentDetails } from "@/lib/payment";
import { type Settlement, settle, settlementText } from "@/lib/settlement";
import type { Adjustment, SplitResult } from "@/lib/split";
import { CopyButton, CopyField, useCopy, useShare } from "./share-panel";

function adjustmentLabel(name: string, adjustment: Adjustment | null) {
  return adjustment?.kind === "percent" ? `${name} ${formatBps(adjustment.bps)}` : name;
}

function signedCents(cents: number) {
  return cents < 0 ? `−${formatCents(-cents)}` : `+${formatCents(cents)}`;
}

type Row = Settlement["rows"][number];

/**
 * Flow C, "Review the amounts" (DESIGN.md): who the payer is owed by, grouped into
 * unclaimed, pending and paid. Tap a person for their breakdown; the host marks them paid or
 * nudges them from there. Then where to pay, and the summary for the group chat.
 */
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
  const byPerson = breakdowns(snapshot, split);
  const extraLabels: Record<ExtraKind, string> = {
    surcharge: adjustmentLabel("Surcharge", bill.surcharge),
    tax: adjustmentLabel("Tax", bill.tax),
    discount: adjustmentLabel("Discount", bill.discount),
  };

  const payerShare = settlement.rows.filter((r) => r.isPayer).reduce((sum, r) => sum + r.totalCents, 0);
  // Everything except the payer's own share, unclaimed items included: someone owes it.
  const owedCents = split.billTotalCents - payerShare;
  const paidCents = settlement.rows.filter((r) => !r.isPayer && r.isPaid).reduce((sum, r) => sum + r.totalCents, 0);
  const pending = settlement.rows.filter((r) => !r.isPayer && !r.isPaid);
  const paid = settlement.rows.filter((r) => r.isPayer || r.isPaid);
  const unclaimedItems = split.items.filter((i) => i.shares.length === 0);
  const nameOf = new Map(snapshot.items.map((i) => [i.id, i.name]));

  const rowProps = (row: Row) => ({
    row,
    isMe: row.participantId === meId,
    isHost,
    breakdown: byPerson.get(row.participantId),
    extraLabels,
    payerName: bill.payerName,
    billTitle: bill.title,
    slug: bill.slug,
    onTogglePaid,
  });

  return (
    <section aria-labelledby="summary-heading" className="flex flex-col gap-7">
      <header className="flex flex-col gap-1">
        <h2
          id="summary-heading"
          tabIndex={-1}
          className="scroll-mt-6 text-[24px] font-bold leading-tight tracking-tight text-ink text-balance focus:outline-none"
        >
          {bill.payerName} is owed <span className="tabular-nums">{formatCents(owedCents)}</span>
        </h2>
        {settlement.owingCount > 0 && (
          <p className="text-sm text-ink-2">
            <span className="tabular-nums">{formatCents(paidCents)}</span> paid ·{" "}
            <span className="tabular-nums">{formatCents(settlement.outstandingCents)}</span> to go ·{" "}
            <span className="tabular-nums">{settlement.paidCount}</span> of{" "}
            <span className="tabular-nums">{settlement.owingCount}</span> paid
          </p>
        )}
        {bill.payment?.payId && <PayIdLine payId={bill.payment.payId} />}
      </header>

      {settlement.rows.length === 0 && (
        <p className="text-sm text-ink-2">No one has joined yet. Share the link so everyone can tap what they had.</p>
      )}

      {unclaimedItems.length > 0 && (
        <Group label="Unclaimed" id="unclaimed-label">
          {unclaimedItems.map((item) => (
            <li key={item.itemId} className="flex min-h-12 items-center justify-between gap-3 py-2">
              <span className="min-w-0 break-words text-ink">
                {nameOf.get(item.itemId)} <span className="text-ink-3">(unclaimed)</span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-ink">{formatCents(item.priceCents)}</span>
            </li>
          ))}
          {split.unclaimedAdjustmentCents !== 0 && (
            <li className="flex min-h-10 items-center justify-between gap-3 py-2 text-sm text-ink-3">
              <span>Their share of extras</span>
              <span className="tabular-nums">{signedCents(split.unclaimedAdjustmentCents)}</span>
            </li>
          )}
        </Group>
      )}

      {pending.length > 0 && (
        <Group label="Pending" id="pending-label">
          {pending.map((row) => (
            <PersonRow key={row.participantId} {...rowProps(row)} />
          ))}
        </Group>
      )}

      {paid.length > 0 && (
        <Group label="Paid" id="paid-label">
          {paid.map((row) => (
            <PersonRow key={row.participantId} {...rowProps(row)} />
          ))}
        </Group>
      )}

      <dl className="flex flex-col gap-2 border-t border-line pt-4 text-sm">
        <Line label="Items" amount={formatCents(split.itemsSubtotalCents)} />
        {split.surchargeCents > 0 && <Line label={extraLabels.surcharge} amount={formatCents(split.surchargeCents)} />}
        {split.taxCents > 0 && <Line label={extraLabels.tax} amount={formatCents(split.taxCents)} />}
        {split.discountCents > 0 && <Line label={extraLabels.discount} amount={`−${formatCents(split.discountCents)}`} />}
        <div className="flex items-baseline justify-between gap-3 pt-1 text-base font-bold text-ink">
          <dt>Total</dt>
          <dd className="tabular-nums">{formatCents(split.billTotalCents)}</dd>
        </div>
      </dl>

      {hasPaymentDetails(bill.payment) && (
        <PayCard
          payerName={bill.payerName}
          payment={bill.payment}
          reference={bill.title}
          myShareCents={myShareCents(settlement.rows.find((r) => r.participantId === meId))}
        />
      )}

      <div className="flex flex-col items-center gap-1">
        <CopyButton
          text={() => settlementText(snapshot, split, shareLink(bill.slug))}
          label="Copy text summary"
          primary
          className="w-full"
        />
        <ShareLinkButton url={shareLink(bill.slug)} title={bill.title} />
      </div>
    </section>
  );
}

function Group({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <SectionLabel id={id}>{label}</SectionLabel>
      <ul aria-labelledby={id} className="flex flex-col divide-y divide-line">
        {children}
      </ul>
    </div>
  );
}

function Line({ label, amount }: { label: string; amount: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-ink-2">
      <dt>{label}</dt>
      <dd className="tabular-nums">{amount}</dd>
    </div>
  );
}

function PayIdLine({ payId }: { payId: string }) {
  const { copied, copy } = useCopy();
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-2">
      <span>
        PayID: <span className="tabular-nums">{formatPayId(payId)}</span>
      </span>
      <button type="button" onClick={() => copy(payId)} className={`${linkButtonClass} min-h-0 py-2`}>
        {copied ? "Copied" : "Copy"}
      </button>
    </p>
  );
}

function ShareLinkButton({ url, title }: { url: string; title: string }) {
  const { share } = useShare();
  return (
    <button type="button" onClick={() => share({ url, title }, "Bill link copied")} className={linkButtonClass}>
      Share link with friends
    </button>
  );
}

/**
 * One person: avatar, name and what they owe. Tap to see exactly where it comes from (inspired
 * by Splitwise). The host nudges pending people, and marks them paid from the breakdown.
 */
function PersonRow({
  row,
  isMe,
  isHost,
  breakdown,
  extraLabels,
  payerName,
  billTitle,
  slug,
  onTogglePaid,
}: {
  row: Row;
  isMe: boolean;
  isHost: boolean;
  breakdown: Breakdown | undefined;
  extraLabels: Record<ExtraKind, string>;
  payerName: string;
  billTitle: string;
  slug: string;
  onTogglePaid: (participantId: string, isPaid: boolean) => void;
}) {
  // Your own row starts open: it's the one you came to check.
  const [open, setOpen] = useState(isMe);
  const panelId = useId();
  const { share } = useShare();
  const tag = row.isPayer ? " (Payer)" : isMe ? " (You)" : "";

  function nudge() {
    void share(
      {
        text: `Hey ${row.displayName}, you owe ${payerName} ${formatCents(row.totalCents)} for ${billTitle}. See your items and how to pay:`,
        url: shareLink(slug),
      },
      `Reminder for ${row.displayName} copied`,
    );
  }

  return (
    <li className="py-1">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left"
        >
          <Avatar name={row.displayName} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold text-ink">
              {row.displayName}
              <span className="font-normal text-ink-3">{tag}</span>
            </span>
          </span>
          <span className="shrink-0 font-semibold tabular-nums text-ink">{formatCents(row.totalCents)}</span>
        </button>
        {row.isPayer ? null : row.isPaid ? (
          <span className="inline-flex w-16 shrink-0 items-center justify-end gap-1 text-sm font-semibold text-ok">
            <Check size={14} strokeWidth={2.5} aria-hidden="true" />
            Paid
          </span>
        ) : isHost ? (
          <button
            type="button"
            onClick={nudge}
            aria-label={`Nudge ${row.displayName}`}
            className="h-8 w-16 shrink-0 rounded-full border border-accent text-xs font-semibold text-accent-ink transition-colors duration-150 hover:bg-accent-soft"
          >
            nudge
          </button>
        ) : (
          <span className="w-16 shrink-0 text-right text-xs text-ink-3">Unpaid</span>
        )}
      </div>

      {open && breakdown && (
        <div id={panelId} className="mb-3 ml-10 flex flex-col gap-3 rounded-2xl bg-raised p-4 text-sm">
          {breakdown.items.length === 0 ? (
            <p className="text-ink-3">Nothing claimed yet</p>
          ) : (
            <dl className="flex flex-col gap-1.5">
              {breakdown.items.map((item) => (
                <div key={item.itemId} className="flex items-baseline justify-between gap-3 text-ink-2">
                  <dt className="min-w-0">
                    <span className="break-words">{item.name}</span>
                    {item.sharedWith > 1 && <span className="text-ink-3"> · split {item.sharedWith} ways</span>}
                  </dt>
                  <dd className="shrink-0 tabular-nums">{formatCents(item.cents)}</dd>
                </div>
              ))}
              {breakdown.extras.length > 0 && (
                <>
                  <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-line-strong pt-2 text-ink-2">
                    <dt>Subtotal</dt>
                    <dd className="tabular-nums">{formatCents(breakdown.subtotalCents)}</dd>
                  </div>
                  {breakdown.extras.map((extra) => (
                    <div key={extra.kind} className="flex items-baseline justify-between gap-3 text-ink-2">
                      <dt>{extraLabels[extra.kind]}</dt>
                      <dd className="tabular-nums">{signedCents(extra.cents)}</dd>
                    </div>
                  ))}
                </>
              )}
            </dl>
          )}
          {isHost && !row.isPayer && (
            <button
              type="button"
              onClick={() => onTogglePaid(row.participantId, !row.isPaid)}
              className={`${row.isPaid ? secondaryButtonClass : primaryButtonClass} h-10 self-start px-4 text-sm ${
                row.isPaid ? "bg-surface" : ""
              }`}
            >
              {row.isPaid ? `Mark ${row.displayName} unpaid` : `Mark ${row.displayName} as paid`}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** Many Australian banks cap a payment reference at 18 characters. */
const REFERENCE_MAX = 18;

/** What this device still owes, if it's a participant who hasn't paid and isn't the payer. */
function myShareCents(row: { totalCents: number; isPaid: boolean; isPayer: boolean } | undefined) {
  return row && !row.isPaid && !row.isPayer && row.totalCents > 0 ? row.totalCents : null;
}

/** Where to send the money, with a copy button for each detail a banking app asks for. */
function PayCard({
  payerName,
  payment,
  reference,
  myShareCents,
}: {
  payerName: string;
  payment: PaymentDetails;
  reference: string;
  myShareCents: number | null;
}) {
  const ref = reference.length > REFERENCE_MAX ? reference.slice(0, REFERENCE_MAX).trimEnd() : reference;
  return (
    <section
      id="pay"
      tabIndex={-1}
      aria-labelledby="pay-heading"
      className="flex scroll-mt-6 flex-col gap-1 focus:outline-none"
    >
      <h3 id="pay-heading" className={sectionLabelClass}>
        Pay {payerName}
      </h3>
      <div className="flex flex-col divide-y divide-line">
        {myShareCents !== null && (
          // Banking apps want a plain number, so copy "12.01" rather than "$12.01".
          <CopyField label="Your share" value={formatCents(myShareCents)} copyValue={(myShareCents / 100).toFixed(2)} />
        )}
        {payment.payId && <CopyField label="PayID" value={formatPayId(payment.payId)} copyValue={payment.payId} />}
        {payment.bank && (
          <>
            <CopyField label="BSB" value={formatBsb(payment.bank.bsb)} copyValue={payment.bank.bsb} />
            <CopyField label="Account number" value={payment.bank.accountNumber} />
            <CopyField label="Account name" value={payment.bank.accountName} />
          </>
        )}
        <CopyField label="Reference" value={ref} />
      </div>
    </section>
  );
}
