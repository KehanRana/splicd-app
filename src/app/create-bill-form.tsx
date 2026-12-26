"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { createBill } from "@/app/actions/bills";
import { saveHostToken } from "@/lib/bill-session";
import { formatCents, parseDollarsToCents, parsePercentToBps } from "@/lib/money";
import { LIMITS } from "@/lib/schemas";
import { type Adjustment, splitBill } from "@/lib/split";

type AdjustmentKey = "surcharge" | "tax" | "discount";
type AdjustmentDraft = { kind: Adjustment["kind"]; value: string };
type ItemDraft = { key: number; name: string; price: string };

const ADJUSTMENTS: Array<{ key: AdjustmentKey; label: string; hint: string }> = [
  { key: "surcharge", label: "Surcharge", hint: "e.g. weekend or card surcharge" },
  { key: "tax", label: "Tax (GST)", hint: "only if not already in the prices" },
  { key: "discount", label: "Discount", hint: "e.g. voucher or happy hour" },
];

const inputClass =
  "h-11 w-full rounded-lg border border-zinc-300 bg-white px-3 text-base text-zinc-900 placeholder:text-zinc-400 " +
  "focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 " +
  "aria-[invalid=true]:border-red-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";

function parseAdjustment(draft: AdjustmentDraft): Adjustment | null | "invalid" {
  if (draft.value.trim() === "") return null;
  if (draft.kind === "percent") {
    const bps = parsePercentToBps(draft.value);
    return bps === null || bps > LIMITS.maxBps ? "invalid" : bps === 0 ? null : { kind: "percent", bps };
  }
  const cents = parseDollarsToCents(draft.value);
  return cents === null || cents > LIMITS.maxCents ? "invalid" : cents === 0 ? null : { kind: "fixed", cents };
}

export function CreateBillForm() {
  const router = useRouter();
  const formId = useId();
  const nextKey = useRef(2);
  const itemNameRefs = useRef(new Map<number, HTMLInputElement>());

  const [title, setTitle] = useState("");
  const [payerName, setPayerName] = useState("");
  const [items, setItems] = useState<ItemDraft[]>([{ key: 1, name: "", price: "" }]);
  const [adjustments, setAdjustments] = useState<Record<AdjustmentKey, AdjustmentDraft>>({
    surcharge: { kind: "percent", value: "" },
    tax: { kind: "percent", value: "" },
    discount: { kind: "fixed", value: "" },
  });
  const [showErrors, setShowErrors] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Rows left completely blank are ignored, so a trailing empty row never blocks submitting.
  const parsedItems = items
    .filter((item) => item.name.trim() !== "" || item.price.trim() !== "")
    .map((item) => ({ ...item, priceCents: parseDollarsToCents(item.price) }));
  const parsedAdjustments = {
    surcharge: parseAdjustment(adjustments.surcharge),
    tax: parseAdjustment(adjustments.tax),
    discount: parseAdjustment(adjustments.discount),
  };

  const errors = {
    title: title.trim() === "" ? "Give the bill a name" : null,
    payerName: payerName.trim() === "" ? "Who paid?" : null,
    items: parsedItems.length === 0 ? "Add at least one item" : null,
  };
  const itemErrors = new Map<number, string>();
  for (const item of parsedItems) {
    if (item.name.trim() === "") itemErrors.set(item.key, "Add a name");
    else if (item.priceCents === null || item.priceCents > LIMITS.maxCents) itemErrors.set(item.key, "Enter a price like 12.50");
  }
  const hasErrors =
    Object.values(errors).some(Boolean) ||
    itemErrors.size > 0 ||
    Object.values(parsedAdjustments).includes("invalid");

  // Same maths as the bill page, so the preview total always matches.
  const preview = (() => {
    const priced = parsedItems.flatMap((item) =>
      item.priceCents === null ? [] : [{ id: String(item.key), priceCents: item.priceCents }],
    );
    const valid = (a: Adjustment | null | "invalid") => (a === "invalid" ? null : a);
    return splitBill({
      participants: [],
      items: priced,
      claims: [],
      surcharge: valid(parsedAdjustments.surcharge),
      tax: valid(parsedAdjustments.tax),
      discount: valid(parsedAdjustments.discount),
    });
  })();

  function updateItem(key: number, patch: Partial<ItemDraft>) {
    setItems((prev) => prev.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }

  function addItem() {
    const key = nextKey.current++;
    setItems((prev) => [...prev, { key, name: "", price: "" }]);
    requestAnimationFrame(() => itemNameRefs.current.get(key)?.focus());
  }

  function removeItem(key: number) {
    setItems((prev) => (prev.length === 1 ? [{ key: nextKey.current++, name: "", price: "" }] : prev.filter((i) => i.key !== key)));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setShowErrors(true);
    setServerError(null);
    if (hasErrors) return;

    const asInput = (a: Adjustment | null | "invalid") => (a === "invalid" ? null : a);
    startTransition(async () => {
      const result = await createBill({
        title,
        payerName,
        items: parsedItems.map((item) => ({ name: item.name, priceCents: item.priceCents })),
        surcharge: asInput(parsedAdjustments.surcharge),
        tax: asInput(parsedAdjustments.tax),
        discount: asInput(parsedAdjustments.discount),
      });
      if (!result.ok) {
        setServerError(result.message);
        return;
      }
      saveHostToken(result.data.slug, result.data.hostToken);
      // The fragment is never sent to the server; the bill page stores it and strips it.
      router.push(`/b/${result.data.slug}#host=${result.data.hostToken}`);
    });
  }

  const fieldError = (message: string | null, id: string) =>
    showErrors && message ? (
      <p id={id} className="mt-1 text-sm text-red-600 dark:text-red-400">
        {message}
      </p>
    ) : null;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <section className="flex flex-col gap-4">
        <div>
          <label htmlFor={`${formId}-title`} className="mb-1 block text-sm font-medium">
            Bill name
          </label>
          <input
            id={`${formId}-title`}
            className={inputClass}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Friday dinner at Chin Chin"
            maxLength={LIMITS.titleMax}
            autoComplete="off"
            aria-invalid={showErrors && !!errors.title}
            aria-describedby={`${formId}-title-error`}
          />
          {fieldError(errors.title, `${formId}-title-error`)}
        </div>
        <div>
          <label htmlFor={`${formId}-payer`} className="mb-1 block text-sm font-medium">
            Paid by
          </label>
          <input
            id={`${formId}-payer`}
            className={inputClass}
            value={payerName}
            onChange={(e) => setPayerName(e.target.value)}
            placeholder="Your name"
            maxLength={LIMITS.nameMax}
            autoComplete="given-name"
            aria-invalid={showErrors && !!errors.payerName}
            aria-describedby={`${formId}-payer-error`}
          />
          {fieldError(errors.payerName, `${formId}-payer-error`)}
        </div>
      </section>

      <section aria-labelledby={`${formId}-items`} className="flex flex-col gap-3">
        <h2 id={`${formId}-items`} className="text-sm font-medium">
          Items
        </h2>
        <ul className="flex flex-col gap-3">
          {items.map((item, index) => {
            const error = showErrors ? itemErrors.get(item.key) : undefined;
            return (
              <li key={item.key}>
                <div className="flex gap-2">
                  <input
                    ref={(el) => {
                      if (el) itemNameRefs.current.set(item.key, el);
                      else itemNameRefs.current.delete(item.key);
                    }}
                    className={`${inputClass} flex-1`}
                    value={item.name}
                    onChange={(e) => updateItem(item.key, { name: e.target.value })}
                    placeholder={index === 0 ? "Dumplings" : "Item"}
                    maxLength={LIMITS.itemNameMax}
                    autoComplete="off"
                    aria-label={`Item ${index + 1} name`}
                    aria-invalid={!!error}
                  />
                  <div className="relative w-28 shrink-0">
                    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-zinc-500">$</span>
                    <input
                      className={`${inputClass} pl-7 text-right tabular-nums`}
                      value={item.price}
                      onChange={(e) => updateItem(item.key, { price: e.target.value })}
                      placeholder="0.00"
                      inputMode="decimal"
                      autoComplete="off"
                      aria-label={`Item ${index + 1} price`}
                      aria-invalid={!!error}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(item.key)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                    aria-label={`Remove item ${index + 1}`}
                  >
                    <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
                      <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
                    </svg>
                  </button>
                </div>
                {error && <p className="mt-1 text-sm text-red-600 dark:text-red-400">{error}</p>}
              </li>
            );
          })}
        </ul>
        {items.length < LIMITS.maxItems && (
          <button
            type="button"
            onClick={addItem}
            className="h-11 rounded-lg border border-dashed border-zinc-300 text-sm font-medium text-zinc-700 hover:border-emerald-600 hover:text-emerald-700 dark:border-zinc-700 dark:text-zinc-300 dark:hover:text-emerald-400"
          >
            + Add item
          </button>
        )}
        {fieldError(errors.items, `${formId}-items-error`)}
      </section>

      <details className="group rounded-lg border border-zinc-200 dark:border-zinc-800">
        <summary className="flex h-11 cursor-pointer list-none items-center justify-between px-3 text-sm font-medium">
          Surcharge, tax &amp; discount
          <span className="text-zinc-500 group-open:rotate-180" aria-hidden="true">
            ▾
          </span>
        </summary>
        <div className="flex flex-col gap-4 border-t border-zinc-200 p-3 dark:border-zinc-800">
          {ADJUSTMENTS.map(({ key, label, hint }) => {
            const draft = adjustments[key];
            const invalid = parsedAdjustments[key] === "invalid";
            const setDraft = (patch: Partial<AdjustmentDraft>) =>
              setAdjustments((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
            return (
              <div key={key}>
                <label htmlFor={`${formId}-${key}`} className="block text-sm font-medium">
                  {label}
                </label>
                <p className="mb-1 text-xs text-zinc-500">{hint}</p>
                <div className="flex gap-2">
                  <div role="group" aria-label={`${label} type`} className="flex shrink-0 rounded-lg border border-zinc-300 p-0.5 dark:border-zinc-700">
                    {(["percent", "fixed"] as const).map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => setDraft({ kind })}
                        aria-pressed={draft.kind === kind}
                        className="h-10 w-11 rounded-md text-sm font-medium text-zinc-600 aria-pressed:bg-zinc-900 aria-pressed:text-white dark:text-zinc-400 dark:aria-pressed:bg-zinc-100 dark:aria-pressed:text-zinc-900"
                      >
                        {kind === "percent" ? "%" : "$"}
                      </button>
                    ))}
                  </div>
                  <input
                    id={`${formId}-${key}`}
                    className={`${inputClass} text-right tabular-nums`}
                    value={draft.value}
                    onChange={(e) => setDraft({ value: e.target.value })}
                    placeholder={draft.kind === "percent" ? "10" : "0.00"}
                    inputMode="decimal"
                    autoComplete="off"
                    aria-invalid={invalid}
                  />
                </div>
                {invalid && (
                  <p className="mt-1 text-sm text-red-600 dark:text-red-400">
                    {draft.kind === "percent" ? "Enter a percentage from 0 to 100" : "Enter an amount like 5.00"}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </details>

      <section aria-label="Bill total" className="rounded-lg bg-zinc-100 p-4 text-sm dark:bg-zinc-900">
        <dl className="flex flex-col gap-1 tabular-nums">
          <div className="flex justify-between">
            <dt>Items</dt>
            <dd>{formatCents(preview.itemsSubtotalCents)}</dd>
          </div>
          {preview.surchargeCents > 0 && (
            <div className="flex justify-between">
              <dt>Surcharge</dt>
              <dd>{formatCents(preview.surchargeCents)}</dd>
            </div>
          )}
          {preview.taxCents > 0 && (
            <div className="flex justify-between">
              <dt>Tax</dt>
              <dd>{formatCents(preview.taxCents)}</dd>
            </div>
          )}
          {preview.discountCents > 0 && (
            <div className="flex justify-between">
              <dt>Discount</dt>
              <dd>−{formatCents(preview.discountCents)}</dd>
            </div>
          )}
          <div className="mt-1 flex justify-between border-t border-zinc-300 pt-2 text-base font-semibold dark:border-zinc-700">
            <dt>Total</dt>
            <dd>{formatCents(preview.billTotalCents)}</dd>
          </div>
        </dl>
      </section>

      {serverError && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {serverError}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="h-12 rounded-lg bg-emerald-700 text-base font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
      >
        {pending ? "Creating…" : "Create bill & get link"}
      </button>
    </form>
  );
}
