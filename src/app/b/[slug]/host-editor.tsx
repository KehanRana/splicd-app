"use client";

import { useId, useState, useTransition } from "react";
import { addItem, deleteItem, duplicateItem, removeParticipant, updateAdjustments, updateItem } from "@/app/actions/host";
import { joinBill, reissueParticipantLink } from "@/app/actions/participants";
import {
  AdjustmentFields,
  type AdjustmentDrafts,
  EMPTY_ADJUSTMENTS,
  draftFromAdjustment,
  inputClass,
  parseAdjustments,
} from "@/app/form-controls";
import type { BillChange } from "@/lib/bill-changes";
import type { BillSnapshot, SnapshotItem, SnapshotParticipant } from "@/lib/bill-snapshot";
import { personalLink } from "@/lib/bill-session";
import { parseDollarsToCents } from "@/lib/money";
import { LIMITS } from "@/lib/schemas";
import type { ActionResult } from "@/lib/server/action";
import { CopyButton } from "./share-panel";

type Props = {
  snapshot: BillSnapshot;
  hostToken: string;
  meId: string | undefined;
  apply: (change: BillChange) => void;
  refresh: () => Promise<void>;
  onError: (message: string) => void;
};

const secondaryButton =
  "h-11 shrink-0 rounded-lg border border-zinc-300 px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800";
const dangerButton =
  "h-11 shrink-0 rounded-lg border border-red-300 px-3 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950";
const primaryButton =
  "h-11 shrink-0 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50";

function itemRecord(billId: string, item: SnapshotItem) {
  return {
    id: item.id,
    bill_id: billId,
    name: item.name,
    price_cents: item.priceCents,
    position: item.position,
    created_at: item.createdAt,
  };
}

function participantRecord(billId: string, p: SnapshotParticipant) {
  return { id: p.id, bill_id: billId, display_name: p.displayName, is_paid: p.isPaid, created_at: p.createdAt };
}

/** FR-7: everything the host can change after creating the bill. */
export function HostEditor(props: Props) {
  /** Runs a host action and reports failures. On failure the page refetches to undo any local change. */
  async function run<T>(action: Promise<ActionResult<T>>, onSuccess: (data: T) => void): Promise<boolean> {
    const result = await action;
    if (result.ok) {
      onSuccess(result.data);
      return true;
    }
    props.onError(result.fieldErrors ? Object.values(result.fieldErrors).flat()[0] ?? result.message : result.message);
    void props.refresh();
    return false;
  }

  return (
    <div className="flex flex-col gap-8">
      <ItemsEditor {...props} run={run} />
      <AdjustmentsEditor {...props} run={run} />
      <PeopleEditor {...props} run={run} />
    </div>
  );
}

type Run = <T>(action: Promise<ActionResult<T>>, onSuccess: (data: T) => void) => Promise<boolean>;

// Items -------------------------------------------------------------------------------------

function ItemsEditor({ snapshot, hostToken, apply, run }: Props & { run: Run }) {
  const { bill, items, claims } = snapshot;
  const billId = bill.id;
  const auth = { billId, hostToken };
  const full = items.length >= LIMITS.maxItems;

  return (
    <section aria-labelledby="edit-items-heading">
      <h2 id="edit-items-heading" className="mb-2 font-semibold">
        Items
      </h2>
      <ul className="flex flex-col gap-3">
        {items.map((item, index) => (
          // Keyed on name and price too, so the inputs reset if the item changes on another device.
          <li key={`${item.id}:${item.name}:${item.priceCents}`}>
            <EditableItem
              item={item}
              index={index}
              claimCount={claims.filter((c) => c.itemId === item.id).length}
              canDelete={items.length > 1}
              canDuplicate={!full}
              onSave={(patch) =>
                run(updateItem({ ...auth, itemId: item.id, ...patch }), (record) =>
                  apply({ table: "items", op: "UPDATE", record }),
                )
              }
              onDuplicate={() =>
                run(duplicateItem({ ...auth, itemId: item.id }), (record) =>
                  apply({ table: "items", op: "INSERT", record }),
                )
              }
              onDelete={() => {
                apply({ table: "items", op: "DELETE", record: itemRecord(billId, item) });
                return run(deleteItem({ ...auth, itemId: item.id }), () => {});
              }}
            />
          </li>
        ))}
      </ul>
      {full ? (
        <p className="mt-3 text-sm text-zinc-500">This bill has the maximum of {LIMITS.maxItems} items.</p>
      ) : (
        <AddItemForm
          onAdd={(name, priceCents) =>
            run(addItem({ ...auth, name, priceCents }), (record) => apply({ table: "items", op: "INSERT", record }))
          }
        />
      )}
    </section>
  );
}

function EditableItem({
  item,
  index,
  claimCount,
  canDelete,
  canDuplicate,
  onSave,
  onDuplicate,
  onDelete,
}: {
  item: SnapshotItem;
  index: number;
  claimCount: number;
  canDelete: boolean;
  canDuplicate: boolean;
  onSave: (patch: { name?: string; priceCents?: number }) => Promise<boolean>;
  onDuplicate: () => Promise<boolean>;
  onDelete: () => Promise<boolean>;
}) {
  const [name, setName] = useState(item.name);
  const [price, setPrice] = useState((item.priceCents / 100).toFixed(2));
  const [pending, startTransition] = useTransition();

  const priceCents = parseDollarsToCents(price);
  const nameError = name.trim() === "" ? "Add a name" : null;
  const priceError = priceCents === null || priceCents > LIMITS.maxCents ? "Enter a price like 12.50" : null;
  const changed = name.trim() !== item.name || priceCents !== item.priceCents;

  function save(event: React.FormEvent) {
    event.preventDefault();
    if (!changed || nameError || priceError || priceCents === null) return;
    const patch: { name?: string; priceCents?: number } = {};
    if (name.trim() !== item.name) patch.name = name.trim();
    if (priceCents !== item.priceCents) patch.priceCents = priceCents;
    startTransition(async () => {
      await onSave(patch);
    });
  }

  function remove() {
    const warning = claimCount > 0 ? ` ${claimCount} ${claimCount === 1 ? "person has" : "people have"} claimed it.` : "";
    if (!window.confirm(`Delete “${item.name}”?${warning}`)) return;
    startTransition(async () => {
      await onDelete();
    });
  }

  return (
    <form onSubmit={save} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
      <div className="flex gap-2">
        <input
          className={`${inputClass} flex-1`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={LIMITS.itemNameMax}
          autoComplete="off"
          aria-label={`Item ${index + 1} name`}
          aria-invalid={!!nameError}
        />
        <div className="relative w-28 shrink-0">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-zinc-500">$</span>
          <input
            className={`${inputClass} pl-7 text-right tabular-nums`}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            inputMode="decimal"
            autoComplete="off"
            aria-label={`Item ${index + 1} price`}
            aria-invalid={!!priceError}
          />
        </div>
      </div>
      {(nameError || priceError) && (
        <p className="mt-1 text-sm text-red-600 dark:text-red-400">{nameError ?? priceError}</p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="submit" disabled={!changed || pending || !!nameError || !!priceError} className={primaryButton}>
          Save
        </button>
        <button
          type="button"
          disabled={pending || !canDuplicate}
          onClick={() => startTransition(async () => void (await onDuplicate()))}
          className={secondaryButton}
        >
          Duplicate
        </button>
        <button
          type="button"
          disabled={pending || !canDelete}
          onClick={remove}
          title={canDelete ? undefined : "A bill needs at least one item"}
          className={dangerButton}
        >
          Delete
        </button>
      </div>
    </form>
  );
}

function AddItemForm({ onAdd }: { onAdd: (name: string, priceCents: number) => Promise<boolean> }) {
  const id = useId();
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [pending, startTransition] = useTransition();

  const priceCents = parseDollarsToCents(price);
  const error =
    name.trim() === ""
      ? "Add a name"
      : priceCents === null || priceCents > LIMITS.maxCents
        ? "Enter a price like 12.50"
        : null;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setShowErrors(true);
    if (error || priceCents === null) return;
    startTransition(async () => {
      if (await onAdd(name.trim(), priceCents)) {
        setName("");
        setPrice("");
        setShowErrors(false);
      }
    });
  }

  return (
    <form onSubmit={submit} noValidate className="mt-3 rounded-lg border border-dashed border-zinc-300 p-3 dark:border-zinc-700">
      <p id={id} className="mb-2 text-sm font-medium">
        Add an item
      </p>
      <div className="flex gap-2">
        <input
          className={`${inputClass} flex-1`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Item"
          maxLength={LIMITS.itemNameMax}
          autoComplete="off"
          aria-label="New item name"
          aria-describedby={id}
          aria-invalid={showErrors && name.trim() === ""}
        />
        <div className="relative w-28 shrink-0">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-zinc-500">$</span>
          <input
            className={`${inputClass} pl-7 text-right tabular-nums`}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="0.00"
            inputMode="decimal"
            autoComplete="off"
            aria-label="New item price"
            aria-invalid={showErrors && priceCents === null}
          />
        </div>
      </div>
      {showErrors && error && <p className="mt-1 text-sm text-red-600 dark:text-red-400">{error}</p>}
      <button type="submit" disabled={pending} className={`${primaryButton} mt-2`}>
        {pending ? "Adding…" : "Add item"}
      </button>
    </form>
  );
}

// Adjustments -------------------------------------------------------------------------------

function draftsFor(bill: BillSnapshot["bill"]): AdjustmentDrafts {
  return {
    surcharge: draftFromAdjustment(bill.surcharge, EMPTY_ADJUSTMENTS.surcharge),
    tax: draftFromAdjustment(bill.tax, EMPTY_ADJUSTMENTS.tax),
    discount: draftFromAdjustment(bill.discount, EMPTY_ADJUSTMENTS.discount),
  };
}

function AdjustmentsEditor({ snapshot, hostToken, apply, run }: Props & { run: Run }) {
  const { bill } = snapshot;
  const id = useId();
  const [drafts, setDrafts] = useState(() => draftsFor(bill));
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const parsed = parseAdjustments(drafts);
  const invalid = Object.values(parsed).includes("invalid");
  const changed = JSON.stringify(drafts) !== JSON.stringify(draftsFor(bill));

  function save(event: React.FormEvent) {
    event.preventDefault();
    if (invalid) return;
    const value = (a: (typeof parsed)[keyof typeof parsed]) => (a === "invalid" ? null : a);
    startTransition(async () => {
      const ok = await run(
        updateAdjustments({
          billId: bill.id,
          hostToken,
          surcharge: value(parsed.surcharge),
          tax: value(parsed.tax),
          discount: value(parsed.discount),
        }),
        (record) => apply({ table: "bills", op: "UPDATE", record }),
      );
      setSaved(ok);
    });
  }

  return (
    <section aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="mb-2 font-semibold">
        Surcharge, tax &amp; discount
      </h2>
      <form onSubmit={save} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
        <AdjustmentFields
          idPrefix={id}
          drafts={drafts}
          parsed={parsed}
          onChange={(key, patch) => {
            setSaved(false);
            setDrafts((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
          }}
        />
        <div className="mt-3 flex items-center gap-3">
          <button type="submit" disabled={!changed || invalid || pending} className={primaryButton}>
            {pending ? "Saving…" : "Save changes"}
          </button>
          {saved && !changed && (
            <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400">
              Saved ✓
            </span>
          )}
        </div>
      </form>
    </section>
  );
}

// People ------------------------------------------------------------------------------------

function PeopleEditor({ snapshot, hostToken, meId, apply, run }: Props & { run: Run }) {
  const { bill, participants } = snapshot;
  const auth = { billId: bill.id, hostToken };
  // Fresh personal links to hand out, by participant id. Tokens are only ever shown once.
  const [links, setLinks] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  const remember = (participantId: string, token: string) =>
    setLinks((prev) => ({ ...prev, [participantId]: personalLink(bill.slug, { participantId, token }) }));

  function remove(p: SnapshotParticipant) {
    const self = p.id === meId ? " That's you on this device." : "";
    if (!window.confirm(`Remove ${p.displayName} from the bill? Their claims will be removed too.${self}`)) return;
    apply({ table: "participants", op: "DELETE", record: participantRecord(bill.id, p) });
    startTransition(async () => {
      await run(removeParticipant({ ...auth, participantId: p.id }), () => {});
    });
  }

  function newLink(p: SnapshotParticipant) {
    const self = p.id === meId ? " This device will stop working as you until you open the new link." : "";
    if (!window.confirm(`Make a new personal link for ${p.displayName}? Their old link will stop working.${self}`)) return;
    startTransition(async () => {
      await run(reissueParticipantLink({ ...auth, participantId: p.id }), (data) => remember(data.participantId, data.token));
    });
  }

  return (
    <section aria-labelledby="edit-people-heading">
      <h2 id="edit-people-heading" className="mb-2 font-semibold">
        People
      </h2>
      {participants.length > 0 && (
        <ul className="flex flex-col gap-2">
          {participants.map((p) => (
            <li key={p.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate font-medium">
                  {p.displayName}
                  {p.id === meId && <span className="font-normal text-zinc-500"> (you)</span>}
                </span>
                <span className="flex gap-2">
                  <button type="button" disabled={pending} onClick={() => newLink(p)} className={secondaryButton}>
                    New link
                  </button>
                  <button type="button" disabled={pending} onClick={() => remove(p)} className={dangerButton}>
                    Remove
                  </button>
                </span>
              </div>
              {links[p.id] && (
                <div className="mt-2">
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    Send this to {p.displayName} privately. It only works for them.
                  </p>
                  <CopyButton text={() => links[p.id]} label={`Copy ${p.displayName}'s link`} className="mt-2 w-full" />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {participants.length < LIMITS.maxParticipants && (
        <AddPersonForm
          onAdd={(displayName) =>
            run(joinBill({ billId: bill.id, displayName }), (data) => {
              apply({ table: "participants", op: "INSERT", record: data.participant });
              remember(data.participant.id, data.token);
            })
          }
        />
      )}
    </section>
  );
}

/** For friends without a phone: the host adds them and claims for them, or sends them their link later. */
function AddPersonForm({ onAdd }: { onAdd: (displayName: string) => Promise<boolean> }) {
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (name.trim() === "") return;
    startTransition(async () => {
      if (await onAdd(name.trim())) setName("");
    });
  }

  return (
    <form onSubmit={submit} className="mt-3 rounded-lg border border-dashed border-zinc-300 p-3 dark:border-zinc-700">
      <p className="mb-2 text-sm font-medium">Add someone who isn&apos;t on their phone</p>
      <div className="flex gap-2">
        <input
          className={`${inputClass} min-w-0 flex-1`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Their name"
          maxLength={LIMITS.nameMax}
          autoComplete="off"
          aria-label="Name of person to add"
        />
        <button type="submit" disabled={pending || name.trim() === ""} className={primaryButton}>
          {pending ? "Adding…" : "Add"}
        </button>
      </div>
      <p className="mt-2 text-xs text-zinc-500">
        You can then tap items for them, or send them their personal link to do it themselves.
      </p>
    </form>
  );
}

