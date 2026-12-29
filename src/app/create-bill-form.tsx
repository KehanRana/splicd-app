"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { createBill } from "@/app/actions/bills";
import { saveHostToken } from "@/lib/bill-session";
import { ChevronDown, Plus, X } from "lucide-react";
import { Docket, DocketLine } from "@/app/docket";
import {
  AdjustmentFields,
  type AdjustmentDrafts,
  EMPTY_ADJUSTMENTS,
  EMPTY_PAYMENT,
  type PaymentDraft,
  PaymentFields,
  type ParsedAdjustment,
  parseAdjustments,
  parsePaymentDraft,
} from "@/app/form-controls";
import { errorTextClass, inputClass, moneyInputClass, primaryButtonClass } from "@/app/styles";
import { formatCents, parseDollarsToCents } from "@/lib/money";
import { LIMITS } from "@/lib/schemas";
import { splitBill } from "@/lib/split";

type ItemDraft = { key: number; name: string; price: string };

export function CreateBillForm() {
  const router = useRouter();
  const formId = useId();
  const nextKey = useRef(2);
  const itemNameRefs = useRef(new Map<number, HTMLInputElement>());
  const paymentRef = useRef<HTMLDetailsElement>(null);

  const [title, setTitle] = useState("");
  const [payerName, setPayerName] = useState("");
  const [items, setItems] = useState<ItemDraft[]>([{ key: 1, name: "", price: "" }]);
  const [adjustments, setAdjustments] = useState<AdjustmentDrafts>(EMPTY_ADJUSTMENTS);
  const [payment, setPayment] = useState<PaymentDraft>(EMPTY_PAYMENT);
  const [showErrors, setShowErrors] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Rows left completely blank are ignored, so a trailing empty row never blocks submitting.
  const parsedItems = items
    .filter((item) => item.name.trim() !== "" || item.price.trim() !== "")
    .map((item) => ({ ...item, priceCents: parseDollarsToCents(item.price) }));
  const parsedAdjustments = parseAdjustments(adjustments);
  const parsedPayment = parsePaymentDraft(payment);
  const paymentHasErrors = Object.keys(parsedPayment.errors).length > 0;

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
    Object.values(parsedAdjustments).includes("invalid") ||
    paymentHasErrors;

  // Same maths as the bill page, so the preview total always matches.
  const preview = (() => {
    const priced = parsedItems.flatMap((item) =>
      item.priceCents === null ? [] : [{ id: String(item.key), priceCents: item.priceCents }],
    );
    const valid = (a: ParsedAdjustment) => (a === "invalid" ? null : a);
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
    // Open the payment section if the problem is inside it, so it can't hide while blocking.
    if (paymentHasErrors && paymentRef.current) paymentRef.current.open = true;
    if (hasErrors) return;

    const asInput = (a: ParsedAdjustment) => (a === "invalid" ? null : a);
    startTransition(async () => {
      const result = await createBill({
        title,
        payerName,
        items: parsedItems.map((item) => ({ name: item.name, priceCents: item.priceCents })),
        surcharge: asInput(parsedAdjustments.surcharge),
        tax: asInput(parsedAdjustments.tax),
        discount: asInput(parsedAdjustments.discount),
        payment: parsedPayment.value,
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
      <p id={id} className={errorTextClass}>
        {message}
      </p>
    ) : null;

  const pricedCount = parsedItems.filter((item) => item.priceCents !== null).length;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-8">
      <section className="flex flex-col gap-4">
        <div>
          <label htmlFor={`${formId}-title`} className="mb-2 block text-sm font-medium text-ink">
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
          <label htmlFor={`${formId}-payer`} className="mb-2 block text-sm font-medium text-ink">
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
        <h2 id={`${formId}-items`} className="text-sm font-medium text-ink">
          Items
        </h2>
        <ul className="flex flex-col gap-2">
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
                    className={`${inputClass} min-w-0 flex-1`}
                    value={item.name}
                    onChange={(e) => updateItem(item.key, { name: e.target.value })}
                    placeholder={index === 0 ? "Dumplings" : "Item"}
                    maxLength={LIMITS.itemNameMax}
                    autoComplete="off"
                    aria-label={`Item ${index + 1} name`}
                    aria-invalid={!!error}
                  />
                  <div className="relative w-28 shrink-0">
                    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center font-mono text-ink-3">
                      $
                    </span>
                    <input
                      className={moneyInputClass}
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
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-3 transition-colors duration-150 hover:bg-raised hover:text-ink"
                    aria-label={`Remove item ${index + 1}`}
                  >
                    <X size={18} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </div>
                {error && <p className={errorTextClass}>{error}</p>}
              </li>
            );
          })}
        </ul>
        {items.length < LIMITS.maxItems && (
          <button
            type="button"
            onClick={addItem}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-dashed border-line-strong text-sm font-medium text-ink-2 transition-colors duration-150 hover:border-accent hover:text-accent-ink"
          >
            <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
            Add item
          </button>
        )}
        {fieldError(errors.items, `${formId}-items-error`)}
      </section>

      <details className="group rounded-xl border border-line bg-surface">
        <summary className="flex h-12 cursor-pointer list-none items-center justify-between rounded-xl px-4 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
          Surcharge, tax &amp; discount
          <ChevronDown
            size={16}
            strokeWidth={1.5}
            aria-hidden="true"
            className="text-ink-3 transition-transform duration-200 ease-out group-open:rotate-180"
          />
        </summary>
        <div className="border-t border-line p-4">
          <AdjustmentFields
            idPrefix={formId}
            drafts={adjustments}
            parsed={parsedAdjustments}
            onChange={(key, patch) => setAdjustments((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }))}
          />
        </div>
      </details>

      <details ref={paymentRef} className="group rounded-xl border border-line bg-surface">
        <summary className="flex h-12 cursor-pointer list-none items-center justify-between rounded-xl px-4 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
          <span>
            How friends pay you <span className="font-normal text-ink-3">(optional)</span>
          </span>
          <ChevronDown
            size={16}
            strokeWidth={1.5}
            aria-hidden="true"
            className="text-ink-3 transition-transform duration-200 ease-out group-open:rotate-180"
          />
        </summary>
        <div className="border-t border-line p-4">
          <PaymentFields
            idPrefix={`${formId}-pay`}
            draft={payment}
            errors={showErrors ? parsedPayment.errors : {}}
            onChange={(patch) => setPayment((prev) => ({ ...prev, ...patch }))}
          />
        </div>
      </details>

      <Docket label="Bill total">
        <dl className="flex flex-col gap-2">
          <DocketLine
            label={`${pricedCount} ${pricedCount === 1 ? "item" : "items"}`}
            amount={formatCents(preview.itemsSubtotalCents)}
          />
          {preview.surchargeCents > 0 && <DocketLine label="Surcharge" amount={formatCents(preview.surchargeCents)} />}
          {preview.taxCents > 0 && <DocketLine label="Tax" amount={formatCents(preview.taxCents)} />}
          {preview.discountCents > 0 && (
            <DocketLine label="Discount" amount={`−${formatCents(preview.discountCents)}`} />
          )}
          <hr className="docket-rule my-1" />
          <DocketLine label="Total" amount={formatCents(preview.billTotalCents)} total />
        </dl>
      </Docket>

      {serverError && (
        <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {serverError}
        </p>
      )}

      <button type="submit" disabled={pending} className={`${primaryButtonClass} w-full`}>
        {pending ? "Creating…" : "Create bill and get link"}
      </button>
    </form>
  );
}
