"use client";

import { Check, Copy, Share } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFeedback } from "@/app/feedback";
import { primaryButtonClass, secondaryButtonClass } from "@/app/styles";

/** Sharing and copying: the bill link, personal links, summaries and payment details. */

/** Shown when a #host= link doesn't belong to this bill (FR-10). */
export function InvalidHostLinkBanner() {
  return (
    <p role="alert" className="rounded-2xl bg-raised px-4 py-3 text-sm text-ink">
      <span className="font-semibold">That host link isn&apos;t valid for this bill.</span>{" "}
      <span className="text-ink-2">
        You can still view it and join as a guest. Ask the host to resend their host link if this is your bill.
      </span>
    </p>
  );
}

/**
 * Copies text to the clipboard and remembers that it did for two seconds. Where the browser
 * blocks the clipboard (some in-app browsers), it shows the text to copy by hand instead.
 */
export function useCopy() {
  const { showText } = useFeedback();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      void showText({
        title: "Copy it from here",
        body: "This browser won't let splicd copy for you. Press and hold the text, then choose Copy.",
        text: value,
      });
    }
  }

  return { copied, copy };
}

/** Opens the phone's share sheet (WhatsApp, Messages…) where there is one, otherwise copies. */
export function useShare() {
  const { copy, copied } = useCopy();
  const { toast } = useFeedback();

  async function share(data: { url?: string; text?: string; title?: string }, copiedMessage: string) {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share(data);
        return;
      } catch (error) {
        // Closing the share sheet isn't an error worth reporting.
        if ((error as DOMException)?.name === "AbortError") return;
      }
    }
    await copy([data.text, data.url].filter(Boolean).join(" "));
    toast(copiedMessage);
  }

  return { share, copied };
}

/** The share icon in the top bar. */
export function ShareIconButton({ url, title }: { url: string; title: string }) {
  const { share, copied } = useShare();
  return (
    <button
      type="button"
      onClick={() => share({ url, title }, "Bill link copied")}
      aria-label={copied ? "Bill link copied" : "Share bill link"}
      className="flex h-11 w-11 items-center justify-center rounded-full text-ink transition-colors duration-150 hover:bg-raised"
    >
      {copied ? <Check size={20} strokeWidth={2} aria-hidden="true" /> : <Share size={20} strokeWidth={1.75} aria-hidden="true" />}
    </button>
  );
}

export function CopyButton({
  text,
  label,
  primary = false,
  className = "",
}: {
  text: () => string;
  label: string;
  primary?: boolean;
  className?: string;
}) {
  const { copied, copy } = useCopy();
  return (
    <button
      type="button"
      onClick={() => copy(text())}
      className={`${primary ? primaryButtonClass : secondaryButtonClass} ${className}`}
    >
      <span aria-live="polite" className="inline-flex items-center gap-2">
        {copied && <Check size={16} strokeWidth={2} aria-hidden="true" />}
        {copied ? "Copied" : label}
      </span>
    </button>
  );
}

/** A labelled value with a copy icon, e.g. a PayID or BSB. `copyValue` defaults to `value`. */
export function CopyField({
  label,
  value,
  copyValue = value,
}: {
  label: string;
  value: string;
  copyValue?: string;
}) {
  const { copied, copy } = useCopy();
  return (
    <div className="flex min-h-12 items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs text-ink-3">{label}</p>
        <p className="break-all font-semibold tabular-nums text-ink">{value}</p>
      </div>
      <button
        type="button"
        onClick={() => copy(copyValue)}
        aria-label={copied ? `Copied ${label}` : `Copy ${label}`}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-raised transition-colors duration-150 hover:bg-line ${
          copied ? "text-ok" : "text-ink-2"
        }`}
      >
        {copied ? <Check size={16} strokeWidth={2} aria-hidden="true" /> : <Copy size={16} strokeWidth={1.75} aria-hidden="true" />}
      </button>
    </div>
  );
}
