"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import {
  captureParticipantFromHash,
  decodeIdentity,
  readParticipantRaw,
  subscribeToSession,
} from "@/lib/bill-session";

const noop = () => () => {};

/** False during server render and hydration, true afterwards. Avoids flashing the join form. */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

/** Who "you" are on this bill: from a personal link (`#p=`) or this device's saved identity (FR-3). */
export function useParticipantIdentity(slug: string) {
  useEffect(() => {
    captureParticipantFromHash(slug);
  }, [slug]);

  const raw = useSyncExternalStore(
    subscribeToSession,
    () => readParticipantRaw(slug),
    () => null,
  );
  return useMemo(() => decodeIdentity(raw), [raw]);
}
