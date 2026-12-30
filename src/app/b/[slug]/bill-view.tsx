"use client";

import { ArrowLeft, Check } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { setClaim, setPaid } from "@/app/actions/participants";
import {
  errorTextClass,
  inputClass,
  linkButtonClass,
  primaryButtonClass,
  secondaryButtonClass,
  sectionLabelClass,
} from "@/app/styles";
import { ArrowButton, Avatar, AvatarStack } from "@/app/ui";
import type { BillSnapshot, SnapshotParticipant } from "@/lib/bill-snapshot";
import {
  type ParticipantIdentity,
  forgetParticipant,
  hostLink,
  personalLink,
  saveParticipant,
  shareLink,
} from "@/lib/bill-session";
import { formatCents } from "@/lib/money";
import { LIMITS } from "@/lib/schemas";
import { type ItemSplit, splitBill } from "@/lib/split";
import { HostEditor } from "./host-editor";
import { SettlementSection } from "./settlement-section";
import { InvalidHostLinkBanner, ShareIconButton, useCopy } from "./share-panel";
import { InviteScreen, type JoinedRecord, useJoin } from "./invite-screen";
import { useHasHostLink, useHostSession } from "./use-host-session";
import { type Connection, useLiveBill } from "./use-live-bill";
import { useIsClient, useParticipantIdentity } from "./use-participant";

export function BillView({ snapshot: initial }: { snapshot: BillSnapshot }) {
  const live = useLiveBill(initial);
  const { bill, participants, items, claims } = live.snapshot;
  const host = useHostSession(bill.slug, bill.id);
  const identity = useParticipantIdentity(bill.slug);
  const isClient = useIsClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [claimForId, setClaimForId] = useState<string | null>(null);
  const hasHostLink = useHasHostLink(bill.slug);
  const [viewing, setViewing] = useState(false);

  // A saved identity whose participant was removed by the host no longer counts.
  const me = identity ? participants.find((p) => p.id === identity.participantId) : undefined;
  const split = splitBill({ ...bill, participants, items, claims });
  const nameOf = new Map(participants.map((p) => [p.id, p.displayName]));
  const isHost = host.status === "host";
  // Whose claims a tap changes: yourself, or (for the host) whoever is picked in "Tap items for".
  const activeId = (isHost && participants.some((p) => p.id === claimForId) ? claimForId : null) ?? me?.id;
  const canClaim = !!activeId && !live.deleted && (activeId === me?.id ? !!identity : isHost);
  const showTotalBar = canClaim && !editing;
  // First visit to a link: nothing on this device ties you to the bill yet, so show the invite.
  // Hosts and returning friends go straight to the full bill.
  const showInvite =
    !hasHostLink && !identity && !viewing && !live.deleted && host.status !== "host" && host.status !== "invalid";

  function onJoined(participant: JoinedRecord, token: string) {
    saveParticipant(bill.slug, { participantId: participant.id, token });
    // Show yourself straight away rather than waiting for the broadcast.
    live.apply({ table: "participants", op: "INSERT", record: participant });
    setNotice(null);
  }

  async function toggleClaim(itemId: string, currentlyClaimed: boolean) {
    if (!activeId || !canClaim) return;
    const asSelf = activeId === me?.id && identity;
    const actor = asSelf
      ? { role: "participant" as const, participantToken: identity.token }
      : host.status === "host"
        ? { role: "host" as const, hostToken: host.hostToken }
        : null;
    if (!actor) return;

    const record = { item_id: itemId, participant_id: activeId, bill_id: bill.id };
    // Optimistic: the server echo of the same change is a no-op.
    live.apply({ table: "item_claims", op: currentlyClaimed ? "DELETE" : "INSERT", record });
    const result = await setClaim({ billId: bill.id, itemId, participantId: activeId, claimed: !currentlyClaimed, actor });
    if (result.ok) return;
    void live.refresh();
    if (result.code === "unauthorized" && asSelf) {
      forgetParticipant(bill.slug);
      setNotice(
        "Your personal link is no longer valid on this device. Ask the host for a new one, or join with a different name.",
      );
    } else {
      setNotice(result.message);
    }
  }

  async function togglePaid(participantId: string, isPaid: boolean) {
    if (host.status !== "host") return;
    const participant = participants.find((p) => p.id === participantId);
    if (!participant) return;
    live.apply({
      table: "participants",
      op: "UPDATE",
      record: {
        id: participant.id,
        bill_id: bill.id,
        display_name: participant.displayName,
        is_paid: isPaid,
        created_at: participant.createdAt,
      },
    });
    const result = await setPaid({ billId: bill.id, hostToken: host.hostToken, participantId, isPaid });
    if (!result.ok) {
      void live.refresh();
      setNotice(result.message);
    }
  }

  // During server render and hydration we can't see this device's saved links yet, so show
  // only what both views share. Avoids flashing the full bill at a first-time visitor.
  if (!isClient) {
    return (
      <div className="flex flex-col gap-2 pt-14" aria-busy="true">
        <h1 className="break-words text-[30px] font-bold leading-tight tracking-tight text-ink text-balance">{bill.title}</h1>
        <p className="text-sm text-ink-2">
          Paid by {bill.payerName} · <span className="tabular-nums">{formatCents(split.billTotalCents)}</span>
        </p>
      </div>
    );
  }

  if (showInvite) {
    return (
      <InviteScreen
        billId={bill.id}
        title={bill.title}
        payerName={bill.payerName}
        totalCents={split.billTotalCents}
        itemCount={items.length}
        peopleCount={participants.length}
        onJoined={(participant, token) => {
          onJoined(participant, token);
          // The full bill replaces the invite; start at the top with the items in focus.
          setTimeout(() => {
            window.scrollTo(0, 0);
            document.getElementById("items-heading")?.focus({ preventScroll: true });
          }, 50);
        }}
        onViewBill={() => setViewing(true)}
      />
    );
  }

  const headline = editing
    ? "Edit the bill."
    : canClaim
      ? activeId === me?.id
        ? "Tap what you ate or shared."
        : `Tap what ${nameOf.get(activeId!)} had.`
      : isHost
        ? "Review the amounts."
        : "Here’s the bill.";

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-5">
        <nav className="-mx-2 flex items-center justify-between gap-3" aria-label="Bill">
          <Link
            href="/"
            className="inline-flex h-11 items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-raised"
          >
            <ArrowLeft size={18} strokeWidth={2} aria-hidden="true" />
            Bills
          </Link>
          <div className="flex items-center gap-2">
            {isHost && !live.deleted && (
              <>
                <span className="rounded-full bg-raised px-3 py-1 text-xs font-semibold text-ink-2">Host mode</span>
                <button
                  type="button"
                  aria-pressed={editing}
                  onClick={() => setEditing((e) => !e)}
                  className={`${secondaryButtonClass} h-9 px-4 aria-pressed:bg-ink aria-pressed:text-surface`}
                >
                  {editing ? "Done" : "Edit"}
                </button>
              </>
            )}
            <ShareIconButton url={shareLink(bill.slug)} title={bill.title} />
          </div>
        </nav>

        <header className="flex flex-col gap-2">
          <h1 className="text-[30px] font-bold leading-[1.1] tracking-tight text-ink text-balance">{headline}</h1>
          <p className="text-sm text-ink-2">
            <span className="break-words">{bill.title}</span> • Paid by {bill.payerName}
          </p>
          <ShareLinkLine slug={bill.slug} />
          {host.status === "host" && <HostLinkLine slug={bill.slug} token={host.hostToken} />}
        </header>

        {host.status === "invalid" && <InvalidHostLinkBanner />}
        {live.deleted && (
          <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger">
            The host deleted this bill
          </p>
        )}
        {notice && (
          <p role="alert" className="rounded-2xl bg-raised px-4 py-3 text-sm text-ink">
            {notice}
          </p>
        )}
      </div>

      {!live.deleted &&
        (me && identity ? (
          <IdentityLine slug={bill.slug} me={me} identity={identity} onSignOut={() => forgetParticipant(bill.slug)} />
        ) : (
          <JoinCard
            key={host.status}
            billId={bill.id}
            suggestedName={host.status === "host" && !participants.length ? bill.payerName : ""}
            isHost={host.status === "host"}
            full={participants.length >= LIMITS.maxParticipants}
            onJoined={onJoined}
          />
        ))}

      {editing && host.status === "host" ? (
        <HostEditor
          snapshot={live.snapshot}
          hostToken={host.hostToken}
          meId={me?.id}
          apply={live.apply}
          refresh={live.refresh}
          onError={setNotice}
        />
      ) : (
        <>
          {participants.length > 0 && (
            <AtTable
              participants={participants}
              meId={me?.id}
              activeId={activeId}
              connection={live.connection}
              onPick={isHost ? setClaimForId : undefined}
            />
          )}

          <section aria-labelledby="items-heading" className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="items-heading" tabIndex={-1} className={`${sectionLabelClass} focus:outline-none`}>
                Items
              </h2>
              {split.unclaimedTotalCents > 0 && (
                <p className="text-xs text-ink-3">
                  <span className="tabular-nums">{formatCents(split.unclaimedTotalCents)}</span> unclaimed
                </p>
              )}
            </div>
            <ul className="flex flex-col divide-y divide-line">
              {split.items.map((item, i) => (
                <li key={item.itemId}>
                  <ItemRow
                    name={items[i].name}
                    split={item}
                    meId={me?.id}
                    activeId={activeId}
                    nameOf={nameOf}
                    onToggle={canClaim ? toggleClaim : undefined}
                  />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <SettlementSection
        snapshot={live.snapshot}
        split={split}
        meId={me?.id}
        isHost={host.status === "host"}
        onTogglePaid={togglePaid}
      />

      {showTotalBar && activeId && (
        <>
          {/* Room for the bar, so it never covers the end of the page. */}
          <div aria-hidden="true" className="h-20" />
          <YourTotalBar
            label={activeId === me?.id ? "Your share" : `${nameOf.get(activeId)}’s share`}
            totalCents={split.participants.find((p) => p.participantId === activeId)?.totalCents ?? 0}
            itemCount={claims.filter((c) => c.participantId === activeId).length}
            isPaid={participants.find((p) => p.id === activeId)?.isPaid ?? false}
          />
        </>
      )}
    </div>
  );
}

/** "splicd.app/b/x7k2p8 Copy link" under the headline. */
function ShareLinkLine({ slug }: { slug: string }) {
  const { copied, copy } = useCopy();
  const url = shareLink(slug);
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-3">
      <span className="break-all">{url.replace(/^https?:\/\//, "")}</span>
      <button type="button" onClick={() => copy(url)} className={`${linkButtonClass} min-h-0 py-2`}>
        {copied ? "Copied" : "Copy link"}
      </button>
    </p>
  );
}

/** Hosts need their host link to manage the bill from another phone. */
function HostLinkLine({ slug, token }: { slug: string; token: string }) {
  const { copied, copy } = useCopy();
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-xs text-ink-3">
      <span>Keep your host link private. You need it to edit from another phone.</span>
      <button type="button" onClick={() => copy(hostLink(slug, token))} className={`${linkButtonClass} min-h-0 py-2 text-xs`}>
        {copied ? "Copied" : "Save host link"}
      </button>
    </p>
  );
}

/** "4 at table • live", then everyone's avatar. The host taps one to claim items for them. */
function AtTable({
  participants,
  meId,
  activeId,
  connection,
  onPick,
}: {
  participants: SnapshotParticipant[];
  meId: string | undefined;
  activeId: string | undefined;
  connection: Connection;
  onPick?: (participantId: string) => void;
}) {
  const status = {
    live: <span className="text-live">live</span>,
    connecting: <span>connecting…</span>,
    offline: <span className="text-warn">reconnecting…</span>,
  }[connection];

  return (
    <section aria-labelledby="table-heading" className="flex flex-col gap-3">
      <h2 id="table-heading" className={sectionLabelClass}>
        <span className="tabular-nums">{participants.length}</span> at table •{" "}
        <span role="status" className="normal-case tracking-normal">
          {status}
        </span>
      </h2>
      {onPick && <p className="-mt-1 text-xs text-ink-3">Tap a person to claim items for them</p>}
      <ul className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
        {participants.map((p) => {
          const active = p.id === activeId;
          const label = p.id === meId ? `${p.displayName} (you)` : p.displayName;
          const body = (
            <>
              <Avatar name={p.displayName} size="md" ring={active} />
              <span className={`max-w-16 truncate text-xs ${active ? "font-semibold text-ink" : "text-ink-2"}`}>
                {p.id === meId ? "You" : p.displayName}
              </span>
            </>
          );
          return (
            <li key={p.id} className="shrink-0">
              {onPick ? (
                <button
                  type="button"
                  aria-pressed={active}
                  aria-label={`Claim items for ${label}`}
                  onClick={() => onPick(p.id)}
                  className="flex min-w-14 flex-col items-center gap-1.5 rounded-xl py-1"
                >
                  {body}
                </button>
              ) : (
                <div className="flex min-w-14 flex-col items-center gap-1.5 py-1" aria-label={label}>
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ItemRow({
  name,
  split,
  meId,
  activeId,
  nameOf,
  onToggle,
}: {
  name: string;
  split: ItemSplit;
  meId: string | undefined;
  /** The person a tap claims for. Usually you; for the host, whoever is picked. */
  activeId: string | undefined;
  nameOf: Map<string, string>;
  onToggle?: (itemId: string, currentlyClaimed: boolean) => void;
}) {
  const unclaimed = split.shares.length === 0;
  const activeShare = split.shares.find((s) => s.participantId === activeId);
  const mine = !!activeShare;
  const claimers = split.shares.map((s) => nameOf.get(s.participantId) ?? "");

  const body = (
    <>
      {onToggle && (
        <span
          aria-hidden="true"
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border-2 transition-colors duration-150 ${
            mine ? "border-accent bg-accent text-on-accent" : "border-line-strong text-transparent"
          }`}
        >
          <Check size={13} strokeWidth={3} />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 break-words font-semibold text-ink">{name}</span>
          <span className="shrink-0 font-semibold tabular-nums text-ink">{formatCents(split.priceCents)}</span>
        </span>
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-ink-3">
          {unclaimed ? (
            <span>
              Unclaimed (<span className="tabular-nums">{formatCents(split.priceCents)}</span>)
            </span>
          ) : (
            <>
              <span>Claimed by</span>
              <AvatarStack names={claimers} />
              <span className="sr-only">{claimers.join(", ")}</span>
              {split.shares.length > 1 && <span>· Split {split.shares.length} ways</span>}
              {activeShare && (
                <span className="font-semibold text-accent-ink">
                  · {activeId === meId ? "You" : nameOf.get(activeShare.participantId)}{" "}
                  <span className="tabular-nums">{formatCents(activeShare.cents)}</span>
                </span>
              )}
            </>
          )}
        </span>
      </span>
    </>
  );

  const frame = "flex min-h-14 w-full items-start gap-3 py-3.5 text-left";
  if (!onToggle) return <div className={frame}>{body}</div>;
  return (
    <button
      type="button"
      aria-pressed={mine}
      onClick={() => onToggle(split.itemId, mine)}
      className={`${frame} transition-[opacity,transform] duration-150 ease-out active:scale-[0.99]`}
    >
      {body}
    </button>
  );
}

/** "You're Alex", with your personal link for other phones. */
function IdentityLine({
  slug,
  me,
  identity,
  onSignOut,
}: {
  slug: string;
  me: SnapshotParticipant;
  identity: ParticipantIdentity;
  onSignOut: () => void;
}) {
  const { copied, copy } = useCopy();
  return (
    <section aria-label="You" className="flex items-center gap-3">
      <Avatar name={me.displayName} size="md" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-ink">You’re {me.displayName}</p>
        <button
          type="button"
          onClick={() => copy(personalLink(slug, identity))}
          className={`${linkButtonClass} min-h-0 py-1 text-xs`}
        >
          {copied ? "Copied your personal link" : "Copy my link for another phone"}
        </button>
      </div>
      <button
        type="button"
        onClick={onSignOut}
        className="h-11 shrink-0 px-2 text-sm text-ink-3 underline-offset-2 transition-colors duration-150 hover:text-ink hover:underline"
      >
        Not you?
      </button>
    </section>
  );
}

function JoinCard({
  billId,
  suggestedName,
  isHost,
  full,
  onJoined,
}: {
  billId: string;
  suggestedName: string;
  isHost: boolean;
  full: boolean;
  onJoined: (participant: JoinedRecord, token: string) => void;
}) {
  const inputId = useId();
  const { name, setName, error, pending, submit } = useJoin(billId, suggestedName, onJoined);

  if (full) {
    return (
      <p className="text-sm text-ink-2">
        This bill already has {LIMITS.maxParticipants} people on it, so no one else can join.
      </p>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3 rounded-2xl bg-raised p-4">
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="font-semibold text-ink">
          {isHost ? "Did you eat too? Add yourself" : "Join to claim what you had"}
        </label>
        <p className="text-sm text-ink-2">
          {isHost ? "So your own items count towards the split" : "Then tap the items you had or shared"}
        </p>
      </div>
      <div className="flex gap-2">
        <input
          id={inputId}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
          maxLength={LIMITS.nameMax}
          autoComplete="given-name"
          aria-invalid={!!error}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className={`${inputClass} min-w-0 flex-1 bg-surface`}
        />
        <button type="submit" disabled={pending} className={`${primaryButtonClass} shrink-0 px-5`}>
          {pending ? "Joining…" : "Join"}
        </button>
      </div>
      {error && (
        <p id={`${inputId}-error`} role="alert" className={errorTextClass}>
          {error}
        </p>
      )}
    </form>
  );
}

/**
 * "Your share: $25.68" pinned to the bottom while you tap items. The arrow takes you to where
 * to pay, or to the summary if the host hasn't said.
 */
function YourTotalBar({
  label,
  totalCents,
  itemCount,
  isPaid,
}: {
  label: string;
  totalCents: number;
  itemCount: number;
  isPaid: boolean;
}) {
  function done() {
    const target = document.getElementById("pay") ?? document.getElementById("summary-heading");
    if (!target) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    target.focus({ preventScroll: true });
  }

  return (
    <section aria-label={label} className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface">
      <div className="mx-auto flex w-full max-w-md items-center justify-between gap-4 px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
        <div className="min-w-0">
          <p className="text-[17px] font-bold text-ink">
            {label}:{" "}
            {/* Announced politely as taps change it. */}
            <span aria-live="polite" className="tabular-nums">
              {formatCents(totalCents)}
            </span>
          </p>
          <p className="text-xs text-ink-3">
            {itemCount === 0 ? "Tap what you had" : `${itemCount} ${itemCount === 1 ? "item" : "items"}`}
          </p>
        </div>
        {isPaid ? (
          <span className="inline-flex h-12 items-center gap-1.5 px-2 text-sm font-semibold text-ok">
            <Check size={16} strokeWidth={2} aria-hidden="true" />
            Paid
          </span>
        ) : (
          <ArrowButton aria-label="Done, show how to pay" onClick={done} disabled={itemCount === 0} />
        )}
      </div>
    </section>
  );
}
