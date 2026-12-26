"use client";

import { useEffect, useRef, useState } from "react";
import { checkHostToken } from "@/app/actions/bills";
import {
  captureHostTokenFromHash,
  forgetHostToken,
  hostLink,
  loadHostToken,
  shareLink,
} from "@/lib/host-session";

type HostStatus = "checking" | "host" | "invalid" | "guest";

/** Share and host links (FR-2, FR-9), plus the invalid host link banner (FR-10). */
export function SharePanel({ slug, billId }: { slug: string; billId: string }) {
  const [status, setStatus] = useState<HostStatus>("checking");
  const [hostToken, setHostToken] = useState<string | null>(null);
  // Capture the #host= fragment once. A ref survives React's dev double-run of effects, so
  // the token isn't lost if localStorage is unavailable.
  const fromHash = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    async function resolveHost() {
      if (fromHash.current === undefined) fromHash.current = captureHostTokenFromHash(slug);
      const token = fromHash.current ?? loadHostToken(slug);
      if (!token) {
        if (!cancelled) setStatus("guest");
        return;
      }

      const result = await checkHostToken({ billId, hostToken: token });
      if (cancelled) return;
      if (result.ok ? result.data.isHost : result.code !== "invalid_input") {
        // On a network or server error, keep the token: every host action re-checks it anyway.
        setHostToken(token);
        setStatus("host");
      } else {
        forgetHostToken(slug);
        setStatus("invalid");
      }
    }
    void resolveHost();
    return () => {
      cancelled = true;
    };
  }, [slug, billId]);

  return (
    <section aria-label="Share" className="flex flex-col gap-3">
      {status === "invalid" && (
        <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <strong className="font-semibold">That host link isn&apos;t valid for this bill.</strong> You can still
          view it and join as a guest. Ask the host to resend their host link if this is your bill.
        </p>
      )}

      {status === "host" && hostToken ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950">
          <p className="font-semibold text-emerald-900 dark:text-emerald-100">You&apos;re the host</p>
          <p className="mt-1 text-sm text-emerald-900/80 dark:text-emerald-100/80">
            Send the share link to the group chat. Save your host link somewhere private. Anyone with it can
            edit the bill, and you&apos;ll need it to manage the bill from another device.
          </p>
          <div className="mt-3 flex flex-col gap-2">
            <CopyButton text={() => shareLink(slug)} label="Copy share link" primary />
            <CopyButton text={() => hostLink(slug, hostToken)} label="Save host link" />
          </div>
        </div>
      ) : (
        status !== "checking" && <CopyButton text={() => shareLink(slug)} label="Copy share link" />
      )}
    </section>
  );
}

function CopyButton({ text, label, primary = false }: { text: () => string; label: string; primary?: boolean }) {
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
      className={
        primary
          ? "h-11 rounded-lg bg-emerald-700 font-semibold text-white hover:bg-emerald-800"
          : "h-11 rounded-lg border border-zinc-300 bg-white font-medium text-zinc-900 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
      }
    >
      <span aria-live="polite">{copied ? "Copied ✓" : label}</span>
    </button>
  );
}
