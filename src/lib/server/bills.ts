import "server-only";

import { cache } from "react";
import {
  BILL_COLUMNS,
  type BillSnapshot,
  CLAIM_COLUMNS,
  ITEM_COLUMNS,
  PARTICIPANT_COLUMNS,
  billFromRow,
  claimFromRow,
  itemFromRow,
  participantFromRow,
} from "../bill-snapshot";
import { db } from "./supabase";

export type { BillSnapshot };

/**
 * Loads a bill by its public slug, or returns null if there is no such bill. Never returns secrets.
 * Wrapped in React's cache() so the page and its metadata share one load per request.
 */
export const getBillSnapshot = cache(async function getBillSnapshot(slug: string): Promise<BillSnapshot | null> {
  const { data: bill, error } = await db().from("bills").select(BILL_COLUMNS).eq("slug", slug).maybeSingle();
  if (error) throw error;
  if (!bill) return null;

  // Ordering matters: participant order decides who gets leftover cents, item order rotates it.
  // sortParticipants/sortItems in bill-snapshot.ts must match.
  const [participants, items, claims] = await Promise.all([
    db().from("participants").select(PARTICIPANT_COLUMNS).eq("bill_id", bill.id).order("created_at").order("id"),
    db()
      .from("items")
      .select(ITEM_COLUMNS)
      .eq("bill_id", bill.id)
      .order("position")
      .order("created_at")
      .order("id"),
    db().from("item_claims").select(CLAIM_COLUMNS).eq("bill_id", bill.id),
  ]);
  if (participants.error) throw participants.error;
  if (items.error) throw items.error;
  if (claims.error) throw claims.error;

  return {
    bill: billFromRow(bill),
    participants: participants.data.map(participantFromRow),
    items: items.data.map(itemFromRow),
    claims: claims.data.map(claimFromRow),
  };
});
