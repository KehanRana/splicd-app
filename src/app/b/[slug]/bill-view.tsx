"use client";

import { Check, CircleDashed } from "lucide-react";
import { useId, useState } from "react";
import { setClaim, setPaid } from "@/app/actions/participants";
import { errorTextClass, inputClass, primaryButtonClass, secondaryButtonClass } from "@/app/styles";
import type { BillSnapshot, SnapshotParticipant } from "@/lib/bill-snapshot";
import { type ParticipantIdentity, forgetParticipant, personalLink, saveParticipant } from "@/lib/bill-session";
import { formatCents } from "@/lib/money";
import { LIMITS } from "@/lib/schemas";
import { type ItemSplit, splitBill } from "@/lib/split";
import { HostEditor } from "./host-editor";
import { SettlementSection } from "./settlement-section";
import { CopyButton, SharePanel } from "./share-panel";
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
      <div className="flex flex-col gap-2" aria-busy="true">
        <h1 className="break-words text-[28px] font-medium leading-tight text-ink text-balance">{bill.title}</h1>
        <p className="text-ink-2">
          Paid by <span className="text-ink">{bill.payerName}</span> ·{" "}
          <span className="font-mono tabular-nums">{formatCents(split.billTotalCents)}</span>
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

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <header className="flex flex-col gap-2">
          <div className="flex items-start justify-between gap-3">
            <h1 className="min-w-0 break-words text-[28px] font-medium leading-tight text-ink text-balance">
              {bill.title}
            </h1>
            <div className="flex shrink-0 items-center gap-3">
              <ConnectionBadge connection={live.connection} />
              {isHost && !live.deleted && (
                <button
                  type="button"
                  aria-pressed={editing}
                  onClick={() => setEditing((e) => !e)}
                  className={`${secondaryButtonClass} aria-pressed:bg-raised`}
                >
                  {editing ? "Done" : "Edit bill"}
                </button>
              )}
            </div>
          </div>
          <p className="text-ink-2">
            Paid by <span className="text-ink">{bill.payerName}</span> ·{" "}
            <span className="font-mono tabular-nums">{formatCents(split.billTotalCents)}</span>
          </p>
        </header>

        {live.deleted && (
          <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
            The host deleted this bill
          </p>
        )}

        <SharePanel slug={bill.slug} host={host} />
      </div>

      {notice && (
        <p role="alert" className="rounded-lg border border-warn-line bg-surface p-3 text-sm text-ink">
          {notice}
        </p>
      )}

      {isClient &&
        !live.deleted &&
        (me && identity ? (
          <IdentityBar slug={bill.slug} me={me} identity={identity} onSignOut={() => forgetParticipant(bill.slug)} />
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
        <section aria-labelledby="items-heading" className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="items-heading" tabIndex={-1} className="text-base font-medium text-ink focus:outline-none">
              Items
            </h2>
            {split.unclaimedTotalCents > 0 && (
              <p className="flex items-center gap-1.5 text-sm text-warn">
                <CircleDashed size={16} strokeWidth={1.5} aria-hidden="true" className="self-center" />
                <span className="font-mono tabular-nums">{formatCents(split.unclaimedTotalCents)}</span> unclaimed
              </p>
            )}
          </div>
          {isHost && participants.length > 0 && (
            <ClaimForPicker
              participants={participants}
              meId={me?.id}
              value={activeId}
              onChange={setClaimForId}
            />
          )}
          {canClaim && (
            <p className="text-sm text-ink-2">
              {activeId === me?.id
                ? "Tap everything you had or shared"
                : `Tap everything ${nameOf.get(activeId!)} had or shared`}
            </p>
          )}
          <ul className="flex flex-col gap-2">
            {split.items.map((item, i) => (
              <li key={item.itemId}>
                <ItemCard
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
            label={activeId === me?.id ? "Your total" : `${nameOf.get(activeId)}'s total`}
            totalCents={split.participants.find((p) => p.participantId === activeId)?.totalCents ?? 0}
            itemCount={claims.filter((c) => c.participantId === activeId).length}
            isPaid={participants.find((p) => p.id === activeId)?.isPaid ?? false}
          />
        </>
      )}
    </div>
  );
}

/**
 * Pinned to the bottom while you tap items, so your total is always in view (inspired by
 * Splitwise). Done takes you to where to pay, or to the summary if the host hasn't said.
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
    <section
      aria-label={label}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 shadow-[0_-8px_24px_rgba(0,0,0,0.06)] backdrop-blur-sm"
    >
      <div className="mx-auto flex w-full max-w-md items-center justify-between gap-4 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
        <div className="min-w-0">
          <p className="text-xs text-ink-3">{label}</p>
          <p className="flex items-baseline gap-2">
            {/* Announced politely as taps change it. */}
            <span aria-live="polite" className="font-mono text-xl font-medium tabular-nums text-ink">
              {formatCents(totalCents)}
            </span>
            <span className="text-xs text-ink-3">
              {itemCount === 0 ? "Tap what you had" : `${itemCount} ${itemCount === 1 ? "item" : "items"}`}
            </span>
          </p>
        </div>
        {isPaid ? (
          <span className="inline-flex h-11 items-center gap-1.5 px-2 text-sm text-ok">
            <Check size={16} strokeWidth={1.5} aria-hidden="true" />
            Paid
          </span>
        ) : (
          <button type="button" onClick={done} disabled={itemCount === 0} className={`${primaryButtonClass} px-6`}>
            Done
          </button>
        )}
      </div>
    </section>
  );
}

function ConnectionBadge({ connection }: { connection: Connection }) {
  const label = { connecting: "Connecting…", live: "Live", offline: "Reconnecting…" }[connection];
  return (
    <span role="status" className="flex items-center gap-1.5 text-xs text-ink-3">
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${
          connection === "live" ? "bg-ok" : connection === "offline" ? "bg-warn" : "bg-ink-3"
        }`}
      />
      {label}
    </span>
  );
}

function ClaimForPicker({
  participants,
  meId,
  value,
  onChange,
}: {
  participants: SnapshotParticipant[];
  meId: string | undefined;
  value: string | undefined;
  onChange: (participantId: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-3">
      <label htmlFor={id} className="shrink-0 text-sm font-medium text-ink">
        Tap items for
      </label>
      <select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value)} className={`${inputClass} min-w-0 flex-1`}>
        {!value && (
          <option value="" disabled>
            Choose a person
          </option>
        )}
        {participants.map((p) => (
          <option key={p.id} value={p.id}>
            {p.id === meId ? `${p.displayName} (you)` : p.displayName}
          </option>
        ))}
      </select>
    </div>
  );
}

function ItemCard({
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
  const mine = split.shares.some((s) => s.participantId === activeId);

  const body = (
    <>
      <span className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 items-start gap-3 text-ink">
          {onToggle && (
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border transition-colors duration-150 ${
                mine ? "border-accent bg-accent text-on-accent" : "border-line-strong bg-surface text-transparent"
              }`}
            >
              <Check size={14} strokeWidth={2} />
            </span>
          )}
          <span className="min-w-0 break-words">{name}</span>
        </span>
        <span className="shrink-0 font-mono tabular-nums text-ink">{formatCents(split.priceCents)}</span>
      </span>
      <span className={`mt-2 flex flex-wrap gap-1.5 text-[13px] ${onToggle ? "pl-8" : ""}`}>
        {unclaimed ? (
          <span className="text-warn">
            Unclaimed{onToggle && <span className="text-ink-3"> · tap if you had this</span>}
          </span>
        ) : (
          split.shares.map((s) => (
            <span
              key={s.participantId}
              className={`rounded-full px-2 py-0.5 ${
                s.participantId === activeId ? "bg-surface font-medium text-accent-ink" : "bg-raised text-ink-2"
              }`}
            >
              {s.participantId === meId ? "You" : nameOf.get(s.participantId)}{" "}
              <span className="font-mono tabular-nums">{formatCents(s.cents)}</span>
            </span>
          ))
        )}
      </span>
    </>
  );

  const frame = `block min-h-14 w-full rounded-xl border p-4 text-left ${
    mine
      ? "border-accent/60 bg-accent-soft"
      : unclaimed
        ? "border-dashed border-warn-line bg-surface"
        : "border-line bg-surface"
  }`;

  if (!onToggle) return <div className={frame}>{body}</div>;
  return (
    <button
      type="button"
      aria-pressed={mine}
      onClick={() => onToggle(split.itemId, mine)}
      className={`${frame} transition-[background-color,border-color,transform] duration-150 ease-out hover:border-line-strong active:scale-[0.99]`}
    >
      {body}
    </button>
  );
}

function IdentityBar({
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
  return (
    <section aria-label="You" className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-ink">
          You&apos;re <span className="font-medium">{me.displayName}</span>
        </p>
        <button
          type="button"
          onClick={onSignOut}
          className="h-11 px-2 text-sm text-ink-2 underline-offset-2 transition-colors duration-150 hover:text-ink hover:underline"
        >
          Not you?
        </button>
      </div>
      <p className="text-sm text-ink-2">To use another phone, open your personal link there. Keep it to yourself.</p>
      <CopyButton text={() => personalLink(slug, identity)} label="Copy my personal link" className="w-full" />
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
      <p className="rounded-xl border border-line bg-surface p-4 text-sm text-ink-2">
        This bill already has {LIMITS.maxParticipants} people on it, so no one else can join.
      </p>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="font-medium text-ink">
          {isHost ? "Did you eat too? Add yourself" : "Join to claim what you had"}
        </label>
        <p className="text-sm text-ink-2">
          {isHost
            ? "Add your name so your own items count towards the split"
            : "Enter your name, then tap the items you had or shared"}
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
          className={`${inputClass} min-w-0 flex-1`}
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
