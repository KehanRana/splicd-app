"use client";

import { formatBps, formatCents, parseDollarsToCents, parsePercentToBps } from "@/lib/money";
import { LIMITS } from "@/lib/schemas";
import type { Adjustment } from "@/lib/split";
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
