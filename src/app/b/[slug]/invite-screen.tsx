"use client";

import { useId, useState, useTransition } from "react";
import { joinBill } from "@/app/actions/participants";
import { errorTextClass, inputClass, primaryButtonClass } from "@/app/styles";
import { formatCents } from "@/lib/money";
import { LIMITS } from "@/lib/schemas";

/** The participant row as returned by joinBill, in the shape the realtime reducer applies. */
export type JoinedRecord = { id: string; bill_id: string; display_name: string; is_paid: boolean; created_at: string };

/** Shared by the invite screen and the join card on the full bill page. */
export function useJoin(billId: string, initialName: string, onJoined: (participant: JoinedRecord, token: string) => void) {
  const [name, setName] = useState(initialName);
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

  return { name, setName, error, pending, submit };
}

/**
 * What a friend sees the first time they open a bill link (inspired by Splitwise's invite):
 * whose bill it is and what it came to, and one field to join. The full bill is one tap away.
 */
export function InviteScreen({
  billId,
  title,
  payerName,
  totalCents,
  itemCount,
  peopleCount,
  onJoined,
  onViewBill,
}: {
  billId: string;
  title: string;
  payerName: string;
  totalCents: number;
  itemCount: number;
  peopleCount: number;
  onJoined: (participant: JoinedRecord, token: string) => void;
  onViewBill: () => void;
}) {
  const inputId = useId();
  const join = useJoin(billId, "", onJoined);
  const full = peopleCount >= LIMITS.maxParticipants;
  const people = peopleCount === 0 ? "No one has joined yet" : `${peopleCount} ${peopleCount === 1 ? "person has" : "people have"} joined`;

  return (
    <div className="flex flex-col gap-8 pt-12">
      <div className="flex flex-col gap-3">
        <h1 className="text-[32px] font-bold leading-[1.15] tracking-tight text-ink text-balance">
          {payerName} invited you to split <span className="break-words text-accent-ink">{title}</span> for{" "}
          <span className="tabular-nums text-accent-ink">{formatCents(totalCents)}</span>
        </h1>
        <p className="text-sm text-ink-3">
          {itemCount} {itemCount === 1 ? "item" : "items"} · {people}
        </p>
      </div>

      {full ? (
        <p className="rounded-xl border border-line bg-surface p-4 text-sm text-ink-2">
          This bill already has {LIMITS.maxParticipants} people on it, so no one else can join.
        </p>
      ) : (
        <form onSubmit={join.submit} noValidate className="flex flex-col gap-3">
          <label htmlFor={inputId} className="text-sm font-medium text-ink">
            Your name
          </label>
          <input
            id={inputId}
            value={join.name}
            onChange={(e) => join.setName(e.target.value)}
            placeholder="So everyone knows who had what"
            maxLength={LIMITS.nameMax}
            autoComplete="given-name"
            enterKeyHint="go"
            aria-invalid={!!join.error}
            aria-describedby={join.error ? `${inputId}-error` : undefined}
            className={inputClass}
          />
          {join.error && (
            <p id={`${inputId}-error`} role="alert" className={errorTextClass}>
              {join.error}
            </p>
          )}
          <button type="submit" disabled={join.pending} className={`${primaryButtonClass} w-full`}>
            {join.pending ? "Joining…" : "Join and claim your items"}
          </button>
          <p className="text-center text-xs text-ink-3">No sign-up. Your name only shows on this bill.</p>
        </form>
      )}

      <div className="flex flex-col items-center gap-1 text-center">
        <button
          type="button"
          onClick={onViewBill}
          className="h-11 px-3 text-sm text-ink-2 underline-offset-2 transition-colors duration-150 hover:text-ink hover:underline"
        >
          Just looking? View the bill
        </button>
        <p className="max-w-xs text-xs text-ink-3">
          Joined on another phone? Open your personal link there, or ask {payerName} for a new one.
        </p>
      </div>
    </div>
  );
}
