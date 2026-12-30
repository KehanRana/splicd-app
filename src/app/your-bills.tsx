"use client";

import { Check, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { listBills } from "@/app/actions/bills";
import { CopyButton } from "@/app/b/[slug]/share-panel";
import { useFeedback } from "@/app/feedback";
import {
  type SavedBill,
  forgetBill,
  hostLink,
  loadHostToken,
  parseSavedBills,
  readSavedBillsRaw,
  subscribeToSession,
} from "@/lib/bill-session";
import { type BillSummary, billStatus } from "@/lib/bill-summary";
import { formatCents } from "@/lib/money";
import { sectionLabelClass } from "@/app/styles";

const MAX_BILLS = 50;
const DAY = new Intl.DateTimeFormat("en-AU", { weekday: "short", day: "numeric", month: "short" });

/**
 * Bills this device hosts or has joined, so a host can come back to chase payments without an
 * account. Built from the host and personal links the browser already keeps. Shows nothing on a
 * device that has none.
 */
export function YourBills() {
  const raw = useSyncExternalStore(subscribeToSession, readSavedBillsRaw, () => "[]");
  const saved = useMemo(() => parseSavedBills(raw).slice(0, MAX_BILLS), [raw]);
  const slugsKey = saved.map((b) => b.slug).join(",");
  const [summaries, setSummaries] = useState<BillSummary[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    if (!slugsKey) return;
    let cancelled = false;
    const slugs = slugsKey.split(",");
    listBills({ slugs })
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setStatus("error");
          return;
        }
        // Only after a successful load: bills that came back missing were deleted.
        const found = new Set(result.data.map((b) => b.slug));
        for (const slug of slugs) if (!found.has(slug)) forgetBill(slug);
        setSummaries(result.data);
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [slugsKey]);

  if (saved.length === 0) return null;

  const savedBySlug = new Map(saved.map((b) => [b.slug, b]));
  const shown = summaries.filter((s) => savedBySlug.has(s.slug));

  return (
    <>
      <section aria-labelledby="your-bills-heading" className="mb-10 flex flex-col gap-1">
        <h2 id="your-bills-heading" className={sectionLabelClass}>
          Your bills
        </h2>
        {shown.length === 0 && status === "loading" && (
          <ul className="mt-2 flex flex-col gap-2" aria-busy="true" aria-label="Loading your bills">
            {saved.slice(0, 3).map((b) => (
              <li key={b.slug} className="h-14 animate-pulse rounded-2xl bg-raised" />
            ))}
          </ul>
        )}
        {shown.length === 0 && status === "error" && (
          <p className="py-3 text-sm text-ink-2">
            Couldn&apos;t load your bills. Check your connection, then refresh the page.
          </p>
        )}
        {shown.length > 0 && (
          <ul className="flex flex-col divide-y divide-line">
            {shown.map((summary) => (
              <BillRow key={summary.slug} summary={summary} saved={savedBySlug.get(summary.slug)!} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function BillRow({ summary, saved }: { summary: BillSummary; saved: SavedBill }) {
  const { confirm, toast } = useFeedback();
  const status = billStatus(summary, saved);

  async function remove() {
    const token = saved.isHost ? loadHostToken(saved.slug) : null;
    const ok = await confirm({
      title: `Remove “${summary.title}” from this list?`,
      body: token ? (
        <>
          <p>
            This phone forgets your host link, so you&apos;ll need a saved copy to manage the bill again. The bill
            itself isn&apos;t deleted.
          </p>
          <CopyButton text={() => hostLink(saved.slug, token)} label="Copy host link first" className="mt-3 w-full" />
        </>
      ) : (
        "This phone forgets your personal link. The bill itself isn't deleted, and your personal link still opens it."
      ),
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!ok) return;
    forgetBill(saved.slug);
    toast(`Removed “${summary.title}” from your bills`);
  }

  return (
    <li className="flex">
      <Link
        href={`/b/${summary.slug}`}
        className="flex min-h-16 min-w-0 flex-1 flex-col justify-center gap-1 py-3 pr-2 transition-opacity duration-150 hover:opacity-80"
      >
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate font-semibold text-ink">{summary.title}</span>
          <StatusText status={status} />
        </span>
        <span className="truncate text-xs text-ink-3">
          {saved.isHost ? "Hosting" : "Joined"} · {DAY.format(new Date(summary.createdAt))} ·{" "}
          <span className="tabular-nums">{formatCents(summary.totalCents)}</span>
          {summary.unclaimedCents > 0 && (
            <>
              {" · "}
              <span className="text-warn">
                <span className="tabular-nums">{formatCents(summary.unclaimedCents)}</span> unclaimed
              </span>
            </>
          )}
        </span>
      </Link>
      <button
        type="button"
        onClick={remove}
        aria-label={`Remove ${summary.title} from this list`}
        className="-mr-3 flex w-11 shrink-0 items-center justify-center rounded-full text-ink-3 transition-colors duration-150 hover:text-ink"
      >
        <X size={16} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </li>
  );
}

function StatusText({ status }: { status: ReturnType<typeof billStatus> }) {
  const amount = (cents: number) => <span className="tabular-nums">{formatCents(cents)}</span>;
  switch (status.kind) {
    case "collect":
      return <span className="shrink-0 text-sm font-semibold text-ink">{amount(status.cents)} to collect</span>;
    case "owe":
      return (
        <span className="shrink-0 text-sm font-semibold text-ink">
          You owe <span className="text-accent-ink">{amount(status.cents)}</span>
        </span>
      );
    case "settled":
    case "paid":
      return (
        <span className="inline-flex shrink-0 items-center gap-1 text-sm text-ok">
          <Check size={14} strokeWidth={1.5} aria-hidden="true" />
          {status.kind === "settled" ? "Settled" : "Paid"}
        </span>
      );
    case "waiting":
      return <span className="shrink-0 text-sm text-ink-3">No one yet</span>;
    case "payer":
      return <span className="shrink-0 text-sm text-ink-3">You paid</span>;
    case "nothing":
      return <span className="shrink-0 text-sm text-ink-3">Nothing claimed</span>;
  }
}
