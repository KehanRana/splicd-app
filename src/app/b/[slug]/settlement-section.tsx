"use client";

import { Check, CircleDashed } from "lucide-react";
import { Docket, DocketLine } from "@/app/docket";
import type { BillSnapshot } from "@/lib/bill-snapshot";
import { shareLink } from "@/lib/bill-session";
import { formatBps, formatCents } from "@/lib/money";
import { type PaymentDetails, formatBsb, formatPayId, hasPaymentDetails } from "@/lib/payment";
import { settle, settlementText } from "@/lib/settlement";
import type { Adjustment, SplitResult } from "@/lib/split";
import { CopyButton, CopyField } from "./share-panel";

function adjustmentLabel(name: string, adjustment: Adjustment | null) {
  return adjustment?.kind === "percent" ? `${name} ${formatBps(adjustment.bps)}` : name;
}

function signedCents(cents: number) {
  return cents < 0 ? `−${formatCents(-cents)}` : `+${formatCents(cents)}`;
}

/**
 * Flow C: what everyone owes the payer, printed as a docket, with Mark as paid for the host
 * (FR-8) and Copy summary (FR-9).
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

  return (
    <section aria-labelledby="summary-heading" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="summary-heading" tabIndex={-1} className="scroll-mt-6 text-base font-medium text-ink focus:outline-none">
          Who owes {bill.payerName}
        </h2>
        {settlement.owingCount > 0 && (
          <p className="text-sm text-ink-3">
            <span className="font-mono tabular-nums">{settlement.paidCount}</span> of{" "}
            <span className="font-mono tabular-nums">{settlement.owingCount}</span> paid
          </p>
        )}
      </div>

      <Docket label="Settlement">
        {settlement.rows.length === 0 ? (
          <p className="font-sans text-ink-2">No one has joined yet. Share the link so everyone can tap what they had.</p>
        ) : (
          <ul className="-my-3 flex flex-col divide-y divide-dashed divide-line-strong">
            {settlement.rows.map((row) => (
              <li key={row.participantId} className="flex min-h-16 items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate font-sans text-[15px] text-ink">
                    {row.displayName}
                    {row.participantId === meId && <span className="text-ink-3"> (you)</span>}
                  </p>
                  {/* The body face here: monospace is too wide to fit beside the amount on a phone. */}
                  <p className="truncate font-sans text-xs tabular-nums text-ink-3">
                    Items {formatCents(row.subtotalCents)}
                    {row.adjustmentCents !== 0 && <> · Extras {signedCents(row.adjustmentCents)}</>}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="text-[15px] font-medium text-ink">{formatCents(row.totalCents)}</span>
                  <PaidStatus
                    isPayer={row.isPayer}
                    isPaid={row.isPaid}
                    name={row.displayName}
                    onToggle={isHost ? () => onTogglePaid(row.participantId, !row.isPaid) : undefined}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}

        <hr className="docket-rule my-3" />

        <dl className="flex flex-col gap-2">
          <DocketLine label="Items" amount={formatCents(split.itemsSubtotalCents)} />
          {split.surchargeCents > 0 && (
            <DocketLine label={adjustmentLabel("Surcharge", bill.surcharge)} amount={formatCents(split.surchargeCents)} />
          )}
          {split.taxCents > 0 && <DocketLine label={adjustmentLabel("Tax", bill.tax)} amount={formatCents(split.taxCents)} />}
          {split.discountCents > 0 && (
            <DocketLine
              label={adjustmentLabel("Discount", bill.discount)}
              amount={`−${formatCents(split.discountCents)}`}
            />
          )}
          <hr className="docket-rule my-1" />
          <DocketLine label="Total" amount={formatCents(split.billTotalCents)} total />
          {split.unclaimedTotalCents > 0 && (
            <DocketLine
              tone="warn"
              label={
                <>
                  <CircleDashed size={14} strokeWidth={1.5} aria-hidden="true" />
                  Unclaimed
                </>
              }
              amount={formatCents(split.unclaimedTotalCents)}
            />
          )}
          {settlement.owingCount > 0 && (
            <DocketLine tone="muted" label="Still to collect" amount={formatCents(settlement.outstandingCents)} />
          )}
        </dl>
      </Docket>

      {hasPaymentDetails(bill.payment) && (
        <PayCard
          payerName={bill.payerName}
          payment={bill.payment}
          reference={bill.title}
          myShareCents={myShareCents(settlement.rows.find((r) => r.participantId === meId))}
        />
      )}

      <CopyButton
        text={() => settlementText(snapshot, split, shareLink(bill.slug))}
        label="Copy summary for the group chat"
        className="w-full"
      />
    </section>
  );
}

function PaidStatus({
  isPayer,
  isPaid,
  name,
  onToggle,
}: {
  isPayer: boolean;
  isPaid: boolean;
  name: string;
  onToggle?: () => void;
}) {
  if (isPayer) return <span className="w-20 text-right font-sans text-xs text-ink-3">Paid the bill</span>;

  if (onToggle) {
    return (
      <button
        type="button"
        aria-pressed={isPaid}
        aria-label={`${name} has paid`}
        onClick={onToggle}
        className="inline-flex h-11 w-24 items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface font-sans text-sm text-ink transition-[background-color,border-color,transform] duration-150 ease-out hover:bg-raised active:scale-[0.98] aria-pressed:border-ok/40 aria-pressed:text-ok"
      >
        {isPaid && <Check size={16} strokeWidth={1.5} aria-hidden="true" />}
        {isPaid ? "Paid" : "Mark paid"}
      </button>
    );
  }

  return (
    <span className={`inline-flex w-20 items-center justify-end gap-1 font-sans text-xs ${isPaid ? "text-ok" : "text-ink-3"}`}>
      {isPaid && <Check size={14} strokeWidth={1.5} aria-hidden="true" />}
      {isPaid ? "Paid" : "Unpaid"}
    </span>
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
      className="flex scroll-mt-6 flex-col gap-3 rounded-xl border border-line bg-surface p-4 focus:outline-none"
    >
      <h3 id="pay-heading" className="font-medium text-ink">
        Pay {payerName}
      </h3>
      {myShareCents !== null && (
        // Banking apps want a plain number, so copy "12.01" rather than "$12.01".
        <CopyField label="Your share" value={formatCents(myShareCents)} copyValue={(myShareCents / 100).toFixed(2)} />
      )}
      {payment.payId && <CopyField label="PayID" value={formatPayId(payment.payId)} copyValue={payment.payId} />}
      {payment.bank && (
        <>
          <CopyField label="BSB" value={formatBsb(payment.bank.bsb)} copyValue={payment.bank.bsb} />
          <CopyField label="Account number" value={payment.bank.accountNumber} />
          <CopyField label="Account name" value={payment.bank.accountName} mono={false} />
        </>
      )}
      <CopyField label="Reference" value={ref} mono={false} />
    </section>
  );
}
