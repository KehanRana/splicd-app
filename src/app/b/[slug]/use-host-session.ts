"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { checkHostToken } from "@/app/actions/bills";
import { captureHostTokenFromHash, forgetHostToken, loadHostToken, subscribeToSession } from "@/lib/bill-session";

export type HostSession =
  | { status: "checking" | "guest" | "invalid"; hostToken: null }
  | { status: "host"; hostToken: string };

/**
 * Whether this device holds a host link for the bill, known straight away (unlike
 * useHostSession, which waits for the server to confirm it). False during server render.
 */
export function useHasHostLink(slug: string): boolean {
  return useSyncExternalStore(
    subscribeToSession,
    () => !!loadHostToken(slug) || /(^#|&)host=/.test(window.location.hash),
    () => false,
  );
}

/** Picks up a host token from `#host=` or localStorage and checks it with the server (FR-2, FR-10). */
export function useHostSession(slug: string, billId: string): HostSession {
  const [session, setSession] = useState<HostSession>({ status: "checking", hostToken: null });
  // Capture the fragment once. A ref survives React's dev double-run of effects, so the token
  // isn't lost if localStorage is unavailable.
  const fromHash = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    async function resolve() {
      if (fromHash.current === undefined) fromHash.current = captureHostTokenFromHash(slug);
      const token = fromHash.current ?? loadHostToken(slug);
      if (!token) {
        if (!cancelled) setSession({ status: "guest", hostToken: null });
        return;
      }

      const result = await checkHostToken({ billId, hostToken: token });
      if (cancelled) return;
      if (result.ok ? result.data.isHost : result.code !== "invalid_input") {
        // On a network or server error, keep the token: every host action re-checks it anyway.
        setSession({ status: "host", hostToken: token });
      } else {
        forgetHostToken(slug);
        setSession({ status: "invalid", hostToken: null });
      }
    }
    void resolve();
    return () => {
      cancelled = true;
    };
  }, [slug, billId]);

  return session;
}
