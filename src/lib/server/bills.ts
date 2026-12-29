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
  sortItems,
  sortParticipants,
} from "../bill-snapshot";
import { type BillSummary, summarizeBill } from "../bill-summary";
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

/**
 * Summaries for the "Your bills" list: up to 50 bills in four queries, newest first. Slugs
 * with no bill (deleted, or never existed) are simply missing from the result.
 */
export async function getBillSummaries(slugs: string[]): Promise<BillSummary[]> {
  if (slugs.length === 0) return [];
  const { data: bills, error } = await db()
    .from("bills")
    .select(
      "id, slug, title, payer_name, surcharge_kind, surcharge_value, tax_kind, tax_value, discount_kind, discount_value, payid, bank_bsb, bank_account_number, bank_account_name, updated_at, created_at",
    )
    .in("slug", slugs)
    .order("created_at", { ascending: false });
  if (error) throw error;
  if (bills.length === 0) return [];

  const ids = bills.map((b) => b.id);
  const [participants, items, claims] = await Promise.all([
    db().from("participants").select("id, bill_id, display_name, is_paid, created_at").in("bill_id", ids),
    db().from("items").select("id, bill_id, name, price_cents, position, created_at").in("bill_id", ids),
    db().from("item_claims").select("item_id, participant_id, bill_id").in("bill_id", ids),
  ]);
  if (participants.error) throw participants.error;
  if (items.error) throw items.error;
  if (claims.error) throw claims.error;

  return bills.map((bill) => {
    const snapshot: BillSnapshot = {
      bill: billFromRow(bill),
      // Same order as getBillSnapshot, since it decides who gets leftover cents.
      participants: sortParticipants(participants.data.filter((p) => p.bill_id === bill.id).map(participantFromRow)),
      items: sortItems(items.data.filter((i) => i.bill_id === bill.id).map(itemFromRow)),
      claims: claims.data.filter((c) => c.bill_id === bill.id).map(claimFromRow),
    };
    return summarizeBill(snapshot, bill.created_at);
  });
}
