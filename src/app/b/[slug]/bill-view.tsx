"use client";

import { useId, useState, useTransition } from "react";
import { joinBill, setClaim, setPaid } from "@/app/actions/participants";
import type { BillSnapshot, SnapshotParticipant } from "@/lib/bill-snapshot";
import { type ParticipantIdentity, forgetParticipant, personalLink, saveParticipant } from "@/lib/bill-session";
import { formatCents } from "@/lib/money";
import { LIMITS } from "@/lib/schemas";
import { type ItemSplit, splitBill } from "@/lib/split";
import { HostEditor } from "./host-editor";
import { SettlementSection } from "./settlement-section";
import { CopyButton, SharePanel } from "./share-panel";
import { useHostSession } from "./use-host-session";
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

  // A saved identity whose participant was removed by the host no longer counts.
  const me = identity ? participants.find((p) => p.id === identity.participantId) : undefined;
  const split = splitBill({ ...bill, participants, items, claims });
  const nameOf = new Map(participants.map((p) => [p.id, p.displayName]));
  const isHost = host.status === "host";
  // Whose claims a tap changes: yourself, or (for the host) whoever is picked in "Tap items for".
  const activeId = (isHost && participants.some((p) => p.id === claimForId) ? claimForId : null) ?? me?.id;
  const canClaim = !!activeId && !live.deleted && (activeId === me?.id ? !!identity : isHost);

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

  return (
    <div className="flex flex-col gap-6">
      <header>
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight">{bill.title}</h1>
          <div className="flex shrink-0 items-center gap-3">
            <ConnectionBadge connection={live.connection} />
            {isHost && !live.deleted && (
              <button
                type="button"
                aria-pressed={editing}
                onClick={() => setEditing((e) => !e)}
                className="h-11 rounded-lg border border-zinc-300 px-3 text-sm font-semibold aria-pressed:border-emerald-700 aria-pressed:bg-emerald-700 aria-pressed:text-white dark:border-zinc-700"
              >
                {editing ? "Done" : "Edit bill"}
              </button>
            )}
          </div>
        </div>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          Paid by <span className="font-medium text-zinc-900 dark:text-zinc-100">{bill.payerName}</span> ·{" "}
          <span className="tabular-nums">{formatCents(split.billTotalCents)}</span>
        </p>
      </header>

      {live.deleted && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
          This bill has been deleted by the host.
        </p>
      )}

      <SharePanel slug={bill.slug} host={host} />

      {notice && (
        <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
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
        <section aria-labelledby="items-heading">
          <div className="mb-2 flex items-baseline justify-between gap-3">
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
          {isHost && participants.length > 0 && (
            <ClaimForPicker
              participants={participants}
              meId={me?.id}
              value={activeId}
              onChange={setClaimForId}
            />
          )}
          {canClaim && (
            <p className="mb-2 text-sm text-zinc-600 dark:text-zinc-400">
              {activeId === me?.id
                ? "Tap everything you had or shared."
                : `Tap everything ${nameOf.get(activeId!)} had or shared.`}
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
    </div>
  );
}

function ConnectionBadge({ connection }: { connection: Connection }) {
  const label = { connecting: "Connecting…", live: "Live", offline: "Reconnecting…" }[connection];
  return (
    <span role="status" className="mt-1.5 flex shrink-0 items-center gap-1.5 text-xs font-medium text-zinc-500">
      <span
        aria-hidden="true"
        className={`h-2 w-2 rounded-full ${
          connection === "live" ? "bg-emerald-500" : connection === "offline" ? "bg-amber-500" : "bg-zinc-400"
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
    <div className="mb-3 flex items-center gap-2">
      <label htmlFor={id} className="shrink-0 text-sm font-medium">
        Tap items for
      </label>
      <select
        id={id}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 text-base text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
      >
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
      <span className="flex justify-between gap-3">
        <span className="flex items-center gap-2 font-medium">
          {onToggle && (
            <span
              aria-hidden="true"
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs ${
                mine
                  ? "border-emerald-700 bg-emerald-700 text-white"
                  : "border-zinc-400 text-transparent dark:border-zinc-600"
              }`}
            >
              ✓
            </span>
          )}
          {name}
        </span>
        <span className="tabular-nums">{formatCents(split.priceCents)}</span>
      </span>
      <span className="mt-1.5 flex flex-wrap gap-1.5 text-sm">
        {unclaimed ? (
          <span className="font-medium text-amber-800 dark:text-amber-300">
            Unclaimed{onToggle ? " · tap if you had this" : ""}
          </span>
        ) : (
          split.shares.map((s) => (
            <span
              key={s.participantId}
              className={`rounded-full px-2 py-0.5 tabular-nums ${
                s.participantId === activeId
                  ? "bg-emerald-100 font-medium text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100"
                  : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
              }`}
            >
              {s.participantId === meId ? "You" : nameOf.get(s.participantId)} {formatCents(s.cents)}
            </span>
          ))
        )}
      </span>
    </>
  );

  const frame = `block min-h-14 w-full rounded-lg border p-3 text-left ${
    mine
      ? "border-emerald-600 bg-emerald-50/60 dark:border-emerald-700 dark:bg-emerald-950/40"
      : unclaimed
        ? "border-dashed border-amber-400 bg-amber-50/60 dark:border-amber-700 dark:bg-amber-950/40"
        : "border-zinc-200 dark:border-zinc-800"
  }`;

  if (!onToggle) return <div className={frame}>{body}</div>;
  return (
    <button
      type="button"
      aria-pressed={mine}
      onClick={() => onToggle(split.itemId, mine)}
      className={`${frame} transition-colors active:scale-[0.99] hover:border-emerald-500`}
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
    <section aria-label="You" className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
      <div className="flex items-center justify-between gap-3">
        <p>
          You&apos;re <span className="font-semibold">{me.displayName}</span>
        </p>
        <button
          type="button"
          onClick={onSignOut}
          className="h-11 px-2 text-sm font-medium text-zinc-600 underline-offset-2 hover:underline dark:text-zinc-400"
        >
          Not you?
        </button>
      </div>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
        To use another phone, open your personal link there. Keep it to yourself.
      </p>
      <CopyButton text={() => personalLink(slug, identity)} label="Copy my personal link" className="mt-2 w-full" />
    </section>
  );
}

type JoinedRecord = { id: string; bill_id: string; display_name: string; is_paid: boolean; created_at: string };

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
  const [name, setName] = useState(suggestedName);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (name.trim() === "") {
      setError("Enter your name");
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await joinBill({ billId, displayName: name });
      if (result.ok) onJoined(result.data.participant, result.data.token);
      else setError(result.fieldErrors?.displayName?.[0] ?? result.message);
    });
  }

  if (full) {
    return (
      <p className="rounded-lg bg-zinc-100 p-4 text-sm text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
        This bill already has {LIMITS.maxParticipants} people on it, so no one else can join.
      </p>
    );
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950"
    >
      <label htmlFor={inputId} className="block font-semibold text-emerald-950 dark:text-emerald-50">
        {isHost ? "Did you eat too? Add yourself" : "Join to claim what you had"}
      </label>
      <p className="mt-1 text-sm text-emerald-900/80 dark:text-emerald-100/80">
        {isHost
          ? "Add your name so your own items count towards the split."
          : "Enter your name, then tap the items you had or shared."}
      </p>
      <div className="mt-3 flex gap-2">
        <input
          id={inputId}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
          maxLength={LIMITS.nameMax}
          autoComplete="given-name"
          aria-invalid={!!error}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className="h-11 min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 text-base text-zinc-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 aria-[invalid=true]:border-red-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
        />
        <button
          type="submit"
          disabled={pending}
          className="h-11 shrink-0 rounded-lg bg-emerald-700 px-5 font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
        >
          {pending ? "Joining…" : "Join"}
        </button>
      </div>
      {error && (
        <p id={`${inputId}-error`} role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </form>
  );
}
