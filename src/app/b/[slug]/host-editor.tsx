"use client";

import { useId, useState, useTransition } from "react";
import {
  addItem,
  deleteItem,
  duplicateItem,
  removeParticipant,
  updateAdjustments,
  updateItem,
  updatePayment,
} from "@/app/actions/host";
import { joinBill, reissueParticipantLink } from "@/app/actions/participants";
import { useFeedback } from "@/app/feedback";
import {
  AdjustmentFields,
  type AdjustmentDrafts,
  EMPTY_ADJUSTMENTS,
  draftFromAdjustment,
  draftFromPayment,
  PaymentFields,
  parsePaymentDraft,
  parseAdjustments,
} from "@/app/form-controls";
import {
  errorTextClass,
  inputClass,
  moneyInputClass,
  primaryButtonClass,
  linkButtonClass,
  secondaryButtonClass,
  sectionLabelClass,
} from "@/app/styles";
import { Avatar } from "@/app/ui";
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

const secondaryButton = `${secondaryButtonClass} h-10 shrink-0 px-4`;
const dangerButton =
  "inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-danger-soft px-4 text-sm font-semibold text-danger " +
  "transition-[filter,transform] duration-150 ease-out hover:brightness-95 active:scale-[0.98] disabled:opacity-50";
const primaryButton = `${primaryButtonClass} h-11 shrink-0`;
/** Items and people: flat rows with a faint divider, no boxes (DESIGN.md). */
const rowClass = "border-b border-line py-4";
/** Forms that group several fields: flat on white, whitespace instead of a box (DESIGN.md). */
const panelClass = "flex flex-col";
const headingClass = `${sectionLabelClass} mb-1`;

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
      <PaymentEditor {...props} run={run} />
      <PeopleEditor {...props} run={run} />
    </div>
  );
}

type Run = <T>(action: Promise<ActionResult<T>>, onSuccess: (data: T) => void) => Promise<boolean>;

// Items -------------------------------------------------------------------------------------

function ItemsEditor({ snapshot, hostToken, apply, run }: Props & { run: Run }) {
  const { toast } = useFeedback();
  const { bill, items, claims } = snapshot;
  const billId = bill.id;
  const auth = { billId, hostToken };
  const full = items.length >= LIMITS.maxItems;

  return (
    <section aria-labelledby="edit-items-heading">
      <h2 id="edit-items-heading" className={headingClass}>
        Items
      </h2>
      <ul className="flex flex-col">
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
                run(updateItem({ ...auth, itemId: item.id, ...patch }), (record) => {
                  apply({ table: "items", op: "UPDATE", record });
                  toast(`Saved “${record.name}”`);
                })
              }
              onDuplicate={() =>
                run(duplicateItem({ ...auth, itemId: item.id }), (record) => {
                  apply({ table: "items", op: "INSERT", record });
                  toast(`Duplicated “${record.name}”`);
                })
              }
              onDelete={() => {
                apply({ table: "items", op: "DELETE", record: itemRecord(billId, item) });
                return run(deleteItem({ ...auth, itemId: item.id }), () => toast(`Deleted “${item.name}”`));
              }}
            />
          </li>
        ))}
      </ul>
      {full ? (
        <p className="mt-3 text-sm text-ink-3">This bill has the maximum of {LIMITS.maxItems} items</p>
      ) : (
        <AddItemForm
          onAdd={(name, priceCents) =>
            run(addItem({ ...auth, name, priceCents }), (record) => {
              apply({ table: "items", op: "INSERT", record });
              toast(`Added “${record.name}”`);
            })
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
  const { confirm } = useFeedback();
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

  async function remove() {
    const claimed =
      claimCount > 0 ? ` ${claimCount} ${claimCount === 1 ? "person has" : "people have"} claimed it.` : "";
    const ok = await confirm({
      title: `Delete “${item.name}”?`,
      body: `It comes off the bill for everyone.${claimed}`,
      confirmLabel: "Delete item",
      tone: "danger",
    });
    if (!ok) return;
    startTransition(async () => {
      await onDelete();
    });
  }

  return (
    <form onSubmit={save} className={rowClass}>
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
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-3">$</span>
          <input
            className={moneyInputClass}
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
        <p className={errorTextClass}>{nameError ?? priceError}</p>
      )}
      {/* Save appears once you've changed something; the rest stay quiet text actions. */}
      <div className="mt-2 flex flex-wrap items-center gap-x-4">
        {changed && (
          <button type="submit" disabled={pending || !!nameError || !!priceError} className={`${primaryButton} h-10 px-5 text-sm`}>
            Save
          </button>
        )}
        <button
          type="button"
          disabled={pending || !canDuplicate}
          onClick={() => startTransition(async () => void (await onDuplicate()))}
          className={`${linkButtonClass} disabled:opacity-40`}
        >
          Duplicate
        </button>
        <button
          type="button"
          disabled={pending || !canDelete}
          onClick={remove}
          title={canDelete ? undefined : "A bill needs at least one item"}
          className={`${linkButtonClass} text-danger disabled:opacity-40`}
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
    <form onSubmit={submit} noValidate className={`${panelClass} mt-4`}>
      <p id={id} className="mb-3 text-sm font-medium text-ink">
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
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-3">$</span>
          <input
            className={moneyInputClass}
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
      {showErrors && error && <p className={errorTextClass}>{error}</p>}
      <button type="submit" disabled={pending} className={`${primaryButton} mt-3`}>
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
  const { toast } = useFeedback();
  const [pending, startTransition] = useTransition();
  const parsed = parseAdjustments(drafts);
  const invalid = Object.values(parsed).includes("invalid");
  const changed = JSON.stringify(drafts) !== JSON.stringify(draftsFor(bill));

  function save(event: React.FormEvent) {
    event.preventDefault();
    if (invalid) return;
    const value = (a: (typeof parsed)[keyof typeof parsed]) => (a === "invalid" ? null : a);
    startTransition(async () => {
      await run(
        updateAdjustments({
          billId: bill.id,
          hostToken,
          surcharge: value(parsed.surcharge),
          tax: value(parsed.tax),
          discount: value(parsed.discount),
        }),
        (record) => {
          apply({ table: "bills", op: "UPDATE", record });
          toast("Saved surcharge, tax and discount");
        },
      );
    });
  }

  return (
    <section aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className={headingClass}>
        Surcharge, tax &amp; discount
      </h2>
      <form onSubmit={save} className={panelClass}>
        <AdjustmentFields
          idPrefix={id}
          drafts={drafts}
          parsed={parsed}
          onChange={(key, patch) => setDrafts((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }))}
        />
        <button type="submit" disabled={!changed || invalid || pending} className={`${primaryButton} mt-3`}>
          {pending ? "Saving…" : "Save changes"}
        </button>
      </form>
    </section>
  );
}

// Payment details ---------------------------------------------------------------------------

function PaymentEditor({ snapshot, hostToken, apply, run }: Props & { run: Run }) {
  const { bill } = snapshot;
  const id = useId();
  const { toast } = useFeedback();
  const [draft, setDraft] = useState(() => draftFromPayment(bill.payment));
  const [showErrors, setShowErrors] = useState(false);
  const [pending, startTransition] = useTransition();
  const parsed = parsePaymentDraft(draft);
  const hasErrors = Object.keys(parsed.errors).length > 0;
  // Both sides are built in the same key order, so JSON comparison is enough.
  const changed = JSON.stringify(parsed.value) !== JSON.stringify(bill.payment);

  function save(event: React.FormEvent) {
    event.preventDefault();
    setShowErrors(true);
    if (hasErrors) return;
    startTransition(async () => {
      await run(updatePayment({ billId: bill.id, hostToken, payment: parsed.value }), (record) => {
        apply({ table: "bills", op: "UPDATE", record });
        toast(parsed.value ? "Saved payment details" : "Removed payment details");
        setShowErrors(false);
      });
    });
  }

  return (
    <section aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className={headingClass}>
        How friends pay you
      </h2>
      <form onSubmit={save} noValidate className={panelClass}>
        <PaymentFields
          idPrefix={id}
          draft={draft}
          errors={showErrors ? parsed.errors : {}}
          onChange={(patch) => setDraft((prev) => ({ ...prev, ...patch }))}
        />
        <button type="submit" disabled={!changed || pending} className={`${primaryButton} mt-4`}>
          {pending ? "Saving…" : "Save payment details"}
        </button>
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
  const { confirm, toast } = useFeedback();

  const remember = (participantId: string, token: string) =>
    setLinks((prev) => ({ ...prev, [participantId]: personalLink(bill.slug, { participantId, token }) }));

  async function remove(p: SnapshotParticipant) {
    const self = p.id === meId ? " That's you on this phone." : "";
    const ok = await confirm({
      title: `Remove ${p.displayName}?`,
      body: `Their claims come off the bill too, and their personal link stops working.${self}`,
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!ok) return;
    apply({ table: "participants", op: "DELETE", record: participantRecord(bill.id, p) });
    startTransition(async () => {
      await run(removeParticipant({ ...auth, participantId: p.id }), () => toast(`Removed ${p.displayName}`));
    });
  }

  async function newLink(p: SnapshotParticipant) {
    const self = p.id === meId ? " This phone stops working as you until you open the new link." : "";
    const ok = await confirm({
      title: `New link for ${p.displayName}?`,
      body: `Their current link stops working, on every phone they've used it on.${self}`,
      confirmLabel: "Make new link",
      tone: "danger",
    });
    if (!ok) return;
    startTransition(async () => {
      await run(reissueParticipantLink({ ...auth, participantId: p.id }), (data) => {
        remember(data.participantId, data.token);
        toast(`New link ready for ${p.displayName}`);
      });
    });
  }

  return (
    <section aria-labelledby="edit-people-heading">
      <h2 id="edit-people-heading" className={headingClass}>
        People
      </h2>
      {participants.length > 0 && (
        <ul className="flex flex-col">
          {participants.map((p) => (
            <li key={p.id} className={rowClass}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-3 truncate font-semibold text-ink">
                  <Avatar name={p.displayName} size="sm" />
                  {p.displayName}
                  {p.id === meId && <span className="font-normal text-ink-3"> (you)</span>}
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
                <div className="mt-3">
                  <p className="text-sm text-ink-2">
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
              toast(`Added ${data.participant.display_name}`);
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
    <form onSubmit={submit} className={`${panelClass} mt-4`}>
      <p className="mb-3 text-sm font-medium text-ink">Add someone who isn&apos;t on their phone</p>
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
      <p className="mt-3 text-xs text-ink-3">
        You can then tap items for them, or send them their personal link to do it themselves.
      </p>
    </form>
  );
}

