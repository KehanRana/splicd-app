"use client";

import { useEffect, useRef, useState } from "react";
import { hostLink, shareLink } from "@/lib/bill-session";
import type { HostSession } from "./use-host-session";

/** Share and host links (FR-2, FR-9), plus the invalid host link banner (FR-10). */
export function SharePanel({ slug, host }: { slug: string; host: HostSession }) {
  return (
    <section aria-label="Share" className="flex flex-col gap-3">
      {host.status === "invalid" && (
        <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <strong className="font-semibold">That host link isn&apos;t valid for this bill.</strong> You can still
          view it and join as a guest. Ask the host to resend their host link if this is your bill.
        </p>
      )}

      {host.status === "host" ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950">
          <p className="font-semibold text-emerald-900 dark:text-emerald-100">You&apos;re the host</p>
          <p className="mt-1 text-sm text-emerald-900/80 dark:text-emerald-100/80">
            Send the share link to the group chat. Save your host link somewhere private. Anyone with it can
            edit the bill, and you&apos;ll need it to manage the bill from another device.
          </p>
          <div className="mt-3 flex flex-col gap-2">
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
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    const value = text();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked (e.g. some in-app browsers); let the person copy it by hand.
      window.prompt("Copy this link:", value);
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={`${
        primary
          ? "h-11 rounded-lg bg-emerald-700 font-semibold text-white hover:bg-emerald-800"
          : "h-11 rounded-lg border border-zinc-300 bg-white font-medium text-zinc-900 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
      } ${className}`}
    >
      <span aria-live="polite">{copied ? "Copied ✓" : label}</span>
    </button>
  );
}
