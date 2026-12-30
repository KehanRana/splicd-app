"use client";

import { ArrowRight, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { createBill } from "@/app/actions/bills";
import {
  AdjustmentFields,
  type AdjustmentDrafts,
  EMPTY_ADJUSTMENTS,
  EMPTY_PAYMENT,
  type PaymentDraft,
  type ParsedAdjustment,
  parseAdjustments,
  parsePaymentDraft,
} from "@/app/form-controls";
import { errorTextClass, inputClass, linkButtonClass, sectionLabelClass } from "@/app/styles";
import { saveHostToken } from "@/lib/bill-session";
import { formatBps, formatCents, parseDollarsToCents } from "@/lib/money";
import { LIMITS } from "@/lib/schemas";
import { type Adjustment, splitBill } from "@/lib/split";

type ItemDraft = { key: number; name: string; price: string };

export function CreateBillForm() {
  const router = useRouter();
  const formId = useId();
  const nextKey = useRef(2);
  const itemNameRefs = useRef(new Map<number, HTMLInputElement>());
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);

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
    // Open the sections with problems in them, so nothing blocking is hidden.
    if (parsedPayment.errors.bsb || parsedPayment.errors.accountNumber || parsedPayment.errors.accountName) setBankOpen(true);
    if (Object.values(parsedAdjustments).includes("invalid")) setExtrasOpen(true);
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

  const titleErrorId = `${formId}-title-error`;
  const payerErrorId = `${formId}-payer-error`;
  const headlineErrors = showErrors ? [errors.title && [titleErrorId, errors.title], errors.payerName && [payerErrorId, errors.payerName]].filter(Boolean) as Array<[string, string]> : [];
  const possessive = payerName.trim() ? `${payerName.trim()}’s` : "Your";
  const extras: Array<{ key: keyof AdjustmentDrafts; label: string; cents: number; adjustment: ParsedAdjustment }> = [
    { key: "surcharge", label: "Surcharge", cents: preview.surchargeCents, adjustment: parsedAdjustments.surcharge },
    { key: "tax", label: "Tax", cents: preview.taxCents, adjustment: parsedAdjustments.tax },
    { key: "discount", label: "Discount", cents: -preview.discountCents, adjustment: parsedAdjustments.discount },
  ];
  const setExtras = extras.filter((e) => e.cents !== 0);

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-8">
      <h1 className="sr-only">Create a bill</h1>

      {/* The headline is the form: "Let's split [bill] paid by [name] for $total". */}
      <div className="flex flex-col gap-3">
        <p className="text-[30px] font-bold leading-[1.25] tracking-tight text-ink">
          Let’s split{" "}
          <InlineInput
            label="Bill name"
            value={title}
            onChange={setTitle}
            placeholder="name the bill"
            maxLength={LIMITS.titleMax}
            invalid={showErrors && !!errors.title}
            describedBy={titleErrorId}
          />{" "}
          paid by{" "}
          <InlineInput
            label="Paid by"
            value={payerName}
            onChange={setPayerName}
            placeholder="your name"
            maxLength={LIMITS.nameMax}
            autoComplete="given-name"
            invalid={showErrors && !!errors.payerName}
            describedBy={payerErrorId}
          />{" "}
          for <span className="tabular-nums text-accent-ink">{formatCents(preview.billTotalCents)}</span>
        </p>
        {headlineErrors.map(([id, message]) => (
          <p key={id} id={id} className="-mt-1 text-sm text-danger">
            {message}
          </p>
        ))}

        <p className="text-base text-ink-3">
          Optional: {possessive} PayID{" "}
          <InlineInput
            label="PayID"
            value={payment.payId}
            onChange={(payId) => setPayment((prev) => ({ ...prev, payId }))}
            placeholder="email, mobile or ABN"
            inputMode="email"
            invalid={showErrors && !!parsedPayment.errors.payId}
            describedBy={`${formId}-payid-error`}
          />
        </p>
        {showErrors && parsedPayment.errors.payId && (
          <p id={`${formId}-payid-error`} className="-mt-1 text-sm text-danger">
            {parsedPayment.errors.payId}
          </p>
        )}
        {bankOpen ? (
          <>
            <BankFields
              idPrefix={`${formId}-bank`}
              draft={payment}
              errors={showErrors ? parsedPayment.errors : {}}
              onChange={(patch) => setPayment((prev) => ({ ...prev, ...patch }))}
            />
            <button
              type="button"
              onClick={() => {
                setBankOpen(false);
                setPayment((prev) => ({ ...prev, bsb: "", accountNumber: "", accountName: "" }));
              }}
              className={`${linkButtonClass} self-start text-ink-3`}
            >
              Don’t add a bank account
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setBankOpen(true)} className={`${linkButtonClass} self-start`}>
            Add a bank account instead
          </button>
        )}
        <p className="text-xs text-ink-3">Everyone with the bill link can see how to pay you.</p>
      </div>

      <section aria-labelledby={`${formId}-items`} className="flex flex-col">
        <h2 id={`${formId}-items`} className={sectionLabelClass}>
          Items
        </h2>
        <ul className="flex flex-col">
          {items.map((item, index) => {
            const error = showErrors ? itemErrors.get(item.key) : undefined;
            return (
              <li key={item.key} className="border-b border-line focus-within:border-accent">
                <div className="flex items-center gap-2">
                  <input
                    ref={(el) => {
                      if (el) itemNameRefs.current.set(item.key, el);
                      else itemNameRefs.current.delete(item.key);
                    }}
                    value={item.name}
                    onChange={(e) => updateItem(item.key, { name: e.target.value })}
                    placeholder={index === 0 ? "Kingfish sashimi" : "Another item"}
                    maxLength={LIMITS.itemNameMax}
                    autoComplete="off"
                    enterKeyHint="next"
                    aria-label={`Item ${index + 1} name`}
                    aria-invalid={!!error}
                    className="h-14 min-w-0 flex-1 bg-transparent text-base font-semibold text-ink outline-none placeholder:font-normal placeholder:text-ink-3"
                  />
                  <div className="relative w-24 shrink-0">
                    <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center text-ink-3">$</span>
                    <input
                      value={item.price}
                      onChange={(e) => updateItem(item.key, { price: e.target.value })}
                      // Tidy "28" into "28.00" once you move on, like a printed bill.
                      onBlur={() => {
                        const cents = parseDollarsToCents(item.price);
                        if (cents !== null) updateItem(item.key, { price: (cents / 100).toFixed(2) });
                      }}
                      placeholder="0.00"
                      inputMode="decimal"
                      autoComplete="off"
                      aria-label={`Item ${index + 1} price`}
                      aria-invalid={!!error}
                      className="h-14 w-full bg-transparent pl-4 text-right text-base font-semibold tabular-nums text-ink outline-none placeholder:font-normal placeholder:text-ink-3"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(item.key)}
                    aria-label={`Remove item ${index + 1}`}
                    className="-mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-3 transition-colors duration-150 hover:bg-raised hover:text-ink"
                  >
                    <X size={16} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
                {error && <p className={`${errorTextClass} mb-2 mt-0`}>{error}</p>}
              </li>
            );
          })}
          {setExtras.map((extra) => (
            <li key={extra.key} className="border-b border-line">
              <button
                type="button"
                onClick={() => setExtrasOpen(true)}
                className="flex h-14 w-full items-center justify-between gap-3 text-left text-base"
              >
                <span className="font-semibold text-ink">{extraLabel(extra.label, extra.adjustment)}</span>
                <span className="font-semibold tabular-nums text-ink">
                  {extra.cents < 0 ? `−${formatCents(-extra.cents)}` : formatCents(extra.cents)}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {fieldError(errors.items, `${formId}-items-error`)}
        <div className="flex flex-col items-start">
          {items.length < LIMITS.maxItems && (
            <button type="button" onClick={addItem} className={`${linkButtonClass} gap-1.5`}>
              <Plus size={16} strokeWidth={2} aria-hidden="true" />
              Add another item
            </button>
          )}
          {!extrasOpen && (
            <button type="button" onClick={() => setExtrasOpen(true)} className={`${linkButtonClass} gap-1.5`}>
              <Plus size={16} strokeWidth={2} aria-hidden="true" />
              {setExtras.length ? "Change surcharge, tax or discount" : "Surcharge, tax or discount"}
            </button>
          )}
        </div>
        {extrasOpen && (
          <div className="mt-3 flex flex-col gap-4 rounded-2xl bg-raised p-4">
            <AdjustmentFields
              idPrefix={formId}
              drafts={adjustments}
              parsed={parsedAdjustments}
              onChange={(key, patch) => setAdjustments((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }))}
            />
            <button type="button" onClick={() => setExtrasOpen(false)} className={`${linkButtonClass} self-start`}>
              Done
            </button>
          </div>
        )}
      </section>

      {serverError && (
        <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger">
          {serverError}
        </p>
      )}

      <div className="flex flex-col gap-3">
        {/* DESIGN.md's slide-to-create look, as a plain tap: quicker, and works with a keyboard. */}
        <button
          type="submit"
          disabled={pending}
          className="relative flex h-14 w-full items-center rounded-full bg-raised p-1.5 text-[15px] font-semibold text-ink transition-[background-color,transform] duration-150 ease-out hover:bg-line active:scale-[0.99] disabled:opacity-60"
        >
          <span className="relative z-10 flex h-11 w-11 items-center justify-center rounded-full bg-accent text-on-accent">
            <ArrowRight size={20} strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="absolute inset-0 flex items-center justify-center">{pending ? "Creating…" : "Create split"}</span>
        </button>
        <p className="text-center text-xs text-ink-3">You’ll get a link to share. No sign-up for anyone.</p>
      </div>
    </form>
  );
}

function extraLabel(name: string, adjustment: ParsedAdjustment) {
  const a = adjustment === "invalid" ? null : (adjustment as Adjustment | null);
  return a?.kind === "percent" ? `${name} ${formatBps(a.bps)}` : name;
}

/**
 * An input that reads as a word in the sentence: cobalt text on a dotted underline that grows
 * with what's typed. It sits on an invisible copy of its own text, which sets its width.
 */
function InlineInput({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  autoComplete = "off",
  inputMode,
  invalid,
  describedBy,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  maxLength?: number;
  autoComplete?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  invalid?: boolean;
  describedBy?: string;
}) {
  return (
    <span className="inline-grid max-w-full align-baseline">
      <span aria-hidden="true" className="invisible col-start-1 row-start-1 overflow-hidden whitespace-pre px-0.5">
        {value || placeholder}
      </span>
      <input
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        autoComplete={autoComplete}
        inputMode={inputMode}
        size={1}
        aria-invalid={invalid}
        aria-describedby={invalid ? describedBy : undefined}
        className="col-start-1 row-start-1 w-full min-w-[2ch] border-b-2 border-dotted border-accent/50 bg-transparent px-0.5 text-accent-ink outline-none transition-colors duration-150 placeholder:text-accent-ink/45 focus:border-solid focus:border-accent aria-[invalid=true]:border-danger"
      />
    </span>
  );
}

/** BSB, account number and name, when the host would rather be paid by bank transfer. */
function BankFields({
  idPrefix,
  draft,
  errors,
  onChange,
}: {
  idPrefix: string;
  draft: PaymentDraft;
  errors: Partial<Record<keyof PaymentDraft, string>>;
  onChange: (patch: Partial<PaymentDraft>) => void;
}) {
  const field = (key: "bsb" | "accountNumber" | "accountName", label: string, extra: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div className="min-w-0">
      <label htmlFor={`${idPrefix}-${key}`} className="mb-1 block text-xs text-ink-3">
        {label}
      </label>
      <input
        id={`${idPrefix}-${key}`}
        value={draft[key]}
        onChange={(e) => onChange({ [key]: e.target.value })}
        autoComplete="off"
        aria-invalid={!!errors[key]}
        className={inputClass}
        {...extra}
      />
      {errors[key] && <p className={errorTextClass}>{errors[key]}</p>}
    </div>
  );
  return (
    <fieldset className="flex flex-col gap-3 rounded-2xl bg-raised p-4">
      <legend className="sr-only">Bank account</legend>
      <div className="grid grid-cols-[7rem_1fr] gap-2">
        {field("bsb", "BSB", { inputMode: "numeric", placeholder: "062-000", className: `${inputClass} bg-surface tabular-nums` })}
        {field("accountNumber", "Account number", { inputMode: "numeric", placeholder: "12345678", className: `${inputClass} bg-surface tabular-nums` })}
      </div>
      {field("accountName", "Account name", { maxLength: 60, placeholder: "Name on the account", className: `${inputClass} bg-surface` })}
    </fieldset>
  );
}
