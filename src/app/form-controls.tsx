"use client";

import { formatBps, formatCents, parseDollarsToCents, parsePercentToBps } from "@/lib/money";
import { LIMITS } from "@/lib/schemas";
import type { Adjustment } from "@/lib/split";
import {
  type PaymentDetails,
  formatBsb,
  formatPayId,
  normalizeAccountNumber,
  normalizeBsb,
  normalizePayId,
} from "@/lib/payment";
import { errorTextClass, inputClass } from "./styles";

/** Shared by the create-bill form and the host's edit controls. */

export type AdjustmentKey = "surcharge" | "tax" | "discount";
export type AdjustmentDraft = { kind: Adjustment["kind"]; value: string };
export type AdjustmentDrafts = Record<AdjustmentKey, AdjustmentDraft>;
export type ParsedAdjustment = Adjustment | null | "invalid";

export const ADJUSTMENTS: Array<{ key: AdjustmentKey; label: string; hint: string }> = [
  { key: "surcharge", label: "Surcharge", hint: "e.g. weekend or card surcharge" },
  { key: "tax", label: "Tax (GST)", hint: "only if not already in the prices" },
  { key: "discount", label: "Discount", hint: "e.g. voucher or happy hour" },
];

export const EMPTY_ADJUSTMENTS: AdjustmentDrafts = {
  surcharge: { kind: "percent", value: "" },
  tax: { kind: "percent", value: "" },
  discount: { kind: "fixed", value: "" },
};

/** Blank or zero means "none". */
export function parseAdjustment(draft: AdjustmentDraft): ParsedAdjustment {
  if (draft.value.trim() === "") return null;
  if (draft.kind === "percent") {
    const bps = parsePercentToBps(draft.value);
    return bps === null || bps > LIMITS.maxBps ? "invalid" : bps === 0 ? null : { kind: "percent", bps };
  }
  const cents = parseDollarsToCents(draft.value);
  return cents === null || cents > LIMITS.maxCents ? "invalid" : cents === 0 ? null : { kind: "fixed", cents };
}

export function parseAdjustments(drafts: AdjustmentDrafts): Record<AdjustmentKey, ParsedAdjustment> {
  return {
    surcharge: parseAdjustment(drafts.surcharge),
    tax: parseAdjustment(drafts.tax),
    discount: parseAdjustment(drafts.discount),
  };
}

/** Turns a saved adjustment back into what the form shows, e.g. 1000 bps -> "10". */
export function draftFromAdjustment(adjustment: Adjustment | null, fallback: AdjustmentDraft): AdjustmentDraft {
  if (!adjustment) return fallback;
  return adjustment.kind === "percent"
    ? { kind: "percent", value: formatBps(adjustment.bps).replace("%", "") }
    : { kind: "fixed", value: formatCents(adjustment.cents).replace(/[$,]/g, "") };
}

export function AdjustmentFields({
  idPrefix,
  drafts,
  parsed,
  onChange,
}: {
  idPrefix: string;
  drafts: AdjustmentDrafts;
  parsed: Record<AdjustmentKey, ParsedAdjustment>;
  onChange: (key: AdjustmentKey, patch: Partial<AdjustmentDraft>) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      {ADJUSTMENTS.map(({ key, label, hint }) => {
        const draft = drafts[key];
        const invalid = parsed[key] === "invalid";
        return (
          <div key={key}>
            <label htmlFor={`${idPrefix}-${key}`} className="block text-sm font-medium text-ink">
              {label}
            </label>
            <p className="mb-2 text-xs text-ink-3">{hint}</p>
            <div className="flex gap-2">
              <div
                role="group"
                aria-label={`${label} type`}
                className="flex shrink-0 gap-0.5 rounded-lg border border-line-strong bg-surface p-0.5"
              >
                {(["percent", "fixed"] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => onChange(key, { kind })}
                    aria-pressed={draft.kind === kind}
                    className="h-10 w-11 rounded-md font-mono text-sm text-ink-3 transition-colors duration-150 hover:text-ink aria-pressed:bg-raised aria-pressed:font-medium aria-pressed:text-ink"
                  >
                    {kind === "percent" ? "%" : "$"}
                  </button>
                ))}
              </div>
              <input
                id={`${idPrefix}-${key}`}
                className={`${inputClass} text-right font-mono tabular-nums`}
                value={draft.value}
                onChange={(e) => onChange(key, { value: e.target.value })}
                placeholder={draft.kind === "percent" ? "10" : "0.00"}
                inputMode="decimal"
                autoComplete="off"
                aria-invalid={invalid}
              />
            </div>
            {invalid && (
              <p className={errorTextClass}>
                {draft.kind === "percent" ? "Enter a percentage from 0 to 100" : "Enter an amount like 5.00"}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

// Payment details ---------------------------------------------------------------------------

export type PaymentDraft = { payId: string; bsb: string; accountNumber: string; accountName: string };
export type PaymentErrors = Partial<Record<keyof PaymentDraft, string>>;

export const EMPTY_PAYMENT: PaymentDraft = { payId: "", bsb: "", accountNumber: "", accountName: "" };

export function draftFromPayment(payment: PaymentDetails | null): PaymentDraft {
  return {
    payId: payment?.payId ? formatPayId(payment.payId) : "",
    bsb: payment?.bank ? formatBsb(payment.bank.bsb) : "",
    accountNumber: payment?.bank?.accountNumber ?? "",
    accountName: payment?.bank?.accountName ?? "",
  };
}

/**
 * Turns what was typed into PaymentDetails (null when everything is blank). A bank account
 * is optional, but once any of its fields is filled, all three are needed.
 */
export function parsePaymentDraft(draft: PaymentDraft): { value: PaymentDetails | null; errors: PaymentErrors } {
  const errors: PaymentErrors = {};
  let payId: string | null = null;
  if (draft.payId.trim()) {
    payId = normalizePayId(draft.payId);
    if (!payId) errors.payId = "Enter an email, Australian mobile or ABN";
  }

  let bank: PaymentDetails["bank"] = null;
  const anyBank = [draft.bsb, draft.accountNumber, draft.accountName].some((v) => v.trim());
  if (anyBank) {
    const bsb = normalizeBsb(draft.bsb);
    const accountNumber = normalizeAccountNumber(draft.accountNumber);
    const accountName = draft.accountName.trim();
    if (!bsb) errors.bsb = "A BSB has 6 digits, like 062-000";
    if (!accountNumber) errors.accountNumber = "An account number has 4 to 10 digits";
    if (!accountName) errors.accountName = "Add the name on the account";
    else if (accountName.length > 60) errors.accountName = "Must be 60 characters or fewer";
    if (bsb && accountNumber && accountName && accountName.length <= 60) bank = { bsb, accountNumber, accountName };
  }

  return { value: payId || bank ? { payId, bank } : null, errors };
}

export function PaymentFields({
  idPrefix,
  draft,
  errors,
  onChange,
}: {
  idPrefix: string;
  draft: PaymentDraft;
  /** Only the errors to show right now. */
  errors: PaymentErrors;
  onChange: (patch: Partial<PaymentDraft>) => void;
}) {
  const field = (key: keyof PaymentDraft) => ({
    id: `${idPrefix}-${key}`,
    value: draft[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange({ [key]: e.target.value }),
    autoComplete: "off",
    "aria-invalid": !!errors[key],
    "aria-describedby": errors[key] ? `${idPrefix}-${key}-error` : undefined,
  });
  const error = (key: keyof PaymentDraft) =>
    errors[key] ? (
      <p id={`${idPrefix}-${key}-error`} className={errorTextClass}>
        {errors[key]}
      </p>
    ) : null;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-ink-3">Everyone with the bill link can see these.</p>
      <div>
        <label htmlFor={`${idPrefix}-payId`} className="mb-2 block text-sm font-medium text-ink">
          PayID
        </label>
        <input {...field("payId")} className={inputClass} placeholder="Email, mobile or ABN" inputMode="email" />
        {error("payId")}
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-medium text-ink">Or a bank account</legend>
        <div className="flex gap-2">
          <div className="w-28 shrink-0">
            <label htmlFor={`${idPrefix}-bsb`} className="mb-1 block text-xs text-ink-2">
              BSB
            </label>
            <input {...field("bsb")} className={`${inputClass} font-mono tabular-nums`} placeholder="062-000" inputMode="numeric" />
          </div>
          <div className="min-w-0 flex-1">
            <label htmlFor={`${idPrefix}-accountNumber`} className="mb-1 block text-xs text-ink-2">
              Account number
            </label>
            <input
              {...field("accountNumber")}
              className={`${inputClass} font-mono tabular-nums`}
              placeholder="12345678"
              inputMode="numeric"
            />
          </div>
        </div>
        {error("bsb")}
        {error("accountNumber")}
        <div>
          <label htmlFor={`${idPrefix}-accountName`} className="mb-1 block text-xs text-ink-2">
            Account name
          </label>
          <input {...field("accountName")} className={inputClass} placeholder="Name on the account" maxLength={60} />
          {error("accountName")}
        </div>
      </fieldset>
    </div>
  );
}
