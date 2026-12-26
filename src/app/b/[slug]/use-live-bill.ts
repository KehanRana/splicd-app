"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { refreshBill } from "@/app/actions/bills";
import { type BillChange, applyBillChange, parseBillChange } from "@/lib/bill-changes";
import type { BillSnapshot } from "@/lib/bill-snapshot";
import { browserSupabase } from "@/lib/supabase-browser";

export type Connection = "connecting" | "live" | "offline";

/**
 * Live copy of a bill (FR-5). Broadcasts are applied as they arrive. A full refetch runs each
 * time the channel (re)subscribes, since events sent just before that are missed, and when the
 * tab becomes visible again. Changes that land while a refetch is in flight are replayed on
 * top of its result, so a slow refetch never rolls the page back.
 */
export function useLiveBill(initial: BillSnapshot) {
  const { id: billId, slug } = initial.bill;
  const [snapshot, setSnapshot] = useState(initial);
  const [deleted, setDeleted] = useState(false);
  const [connection, setConnection] = useState<Connection>("connecting");
  const inFlight = useRef<BillChange[] | null>(null);

  /** Applies a change locally. Used for broadcasts and for optimistic updates. */
  const apply = useCallback((change: BillChange) => {
    inFlight.current?.push(change);
    setSnapshot((current) => applyBillChange(current, change));
  }, []);

  const refresh = useCallback(async () => {
    if (inFlight.current) return; // The running refetch will include everything up to now.
    inFlight.current = [];
    try {
      const result = await refreshBill({ slug });
      if (!result.ok) return;
      if (result.data === null) setDeleted(true);
      else setSnapshot(inFlight.current.reduce(applyBillChange, result.data));
    } finally {
      inFlight.current = null;
    }
  }, [slug]);

  useEffect(() => {
    const supabase = browserSupabase();
    const channel = supabase
      .channel(`bill:${billId}`)
      .on("broadcast", { event: "change" }, ({ payload }) => {
        const change = parseBillChange(payload);
        if (!change) return;
        if (change.table === "bills" && change.op === "DELETE") setDeleted(true);
        else apply(change);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setConnection("live");
          void refresh();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          // supabase-js keeps retrying; SUBSCRIBED fires again once it reconnects.
          setConnection("offline");
        }
      });

    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [billId, apply, refresh]);

  return { snapshot, deleted, connection, apply, refresh };
}
