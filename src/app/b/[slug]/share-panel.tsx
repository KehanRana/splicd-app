"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFeedback } from "@/app/feedback";
import { primaryButtonClass, secondaryButtonClass } from "@/app/styles";
import { hostLink, shareLink } from "@/lib/bill-session";
import type { HostSession } from "./use-host-session";

/** Share and host links (FR-2, FR-9), plus the invalid host link banner (FR-10). */
export function SharePanel({ slug, host }: { slug: string; host: HostSession }) {
  return (
    <section aria-label="Share" className="flex flex-col gap-3">
      {host.status === "invalid" && (
        <p role="alert" className="rounded-lg border border-warn-line bg-surface p-3 text-sm text-ink">
          <span className="font-medium">That host link isn&apos;t valid for this bill.</span>{" "}
          <span className="text-ink-2">
            You can still view it and join as a guest. Ask the host to resend their host link if this is your bill.
          </span>
        </p>
      )}

      {host.status === "host" ? (
        <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
          <div className="flex flex-col gap-1">
            <p className="font-medium text-ink">You&apos;re the host</p>
            <p className="text-sm text-ink-2">
              Send the share link to the group chat. Save your host link somewhere private. Anyone with it can edit
              the bill, and you&apos;ll need it to manage the bill from another device.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <CopyButton text={() => shareLink(slug)} label="Copy share link" primary />
            <CopyButton text={() => hostLink(slug, host.hostToken)} label="Save host link" />
          </div>
        </div>
      ) : (
        host.status !== "checking" && <CopyButton text={() => shareLink(slug)} label="Copy share link" />
      )}
    </section>
  );
}

/**
 * Copies text to the clipboard and remembers that it did for two seconds. Where the browser
 * blocks the clipboard (some in-app browsers), it shows the text to copy by hand instead.
 */
function useCopy() {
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
        {copied && <Check size={16} strokeWidth={1.5} aria-hidden="true" />}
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
  mono = true,
}: {
  label: string;
  value: string;
  copyValue?: string;
  mono?: boolean;
}) {
  const { copied, copy } = useCopy();
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs text-ink-3">{label}</p>
        <p className={`break-all text-ink ${mono ? "font-mono tabular-nums" : ""}`}>{value}</p>
      </div>
      <button
        type="button"
        onClick={() => copy(copyValue)}
        aria-label={copied ? `Copied ${label}` : `Copy ${label}`}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-line-strong transition-colors duration-150 hover:bg-raised ${
          copied ? "text-ok" : "text-ink-2"
        }`}
      >
        {copied ? (
          <Check size={16} strokeWidth={1.5} aria-hidden="true" />
        ) : (
          <Copy size={16} strokeWidth={1.5} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
