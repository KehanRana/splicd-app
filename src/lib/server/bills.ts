import "server-only";

import { adjustmentFromColumns } from "../adjustments";
import type { Adjustment } from "../split";
import { db } from "./supabase";

/** Everything a bill page needs. The shape plugs straight into splitBill(). */
export interface BillSnapshot {
  bill: {
    id: string;
    slug: string;
    title: string;
    payerName: string;
    surcharge: Adjustment | null;
    tax: Adjustment | null;
    discount: Adjustment | null;
    updatedAt: string;
  };
  participants: Array<{ id: string; displayName: string; isPaid: boolean; createdAt: string }>;
  items: Array<{ id: string; name: string; priceCents: number; position: number }>;
  claims: Array<{ itemId: string; participantId: string }>;
}

/** Loads a bill by its public slug, or returns null if there is no such bill. Never returns secrets. */
export async function getBillSnapshot(slug: string): Promise<BillSnapshot | null> {
  const { data: bill, error } = await db()
    .from("bills")
    .select(
      "id, slug, title, payer_name, surcharge_kind, surcharge_value, tax_kind, tax_value, discount_kind, discount_value, updated_at",
    )
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  if (!bill) return null;

  // Ordering matters: participant order decides who gets leftover cents, item order rotates it.
  const [participants, items, claims] = await Promise.all([
    db()
      .from("participants")
      .select("id, display_name, is_paid, created_at")
      .eq("bill_id", bill.id)
      .order("created_at")
      .order("id"),
    db()
      .from("items")
      .select("id, name, price_cents, position")
      .eq("bill_id", bill.id)
      .order("position")
      .order("created_at")
      .order("id"),
    db().from("item_claims").select("item_id, participant_id").eq("bill_id", bill.id),
  ]);
  if (participants.error) throw participants.error;
  if (items.error) throw items.error;
  if (claims.error) throw claims.error;

  return {
    bill: {
      id: bill.id,
      slug: bill.slug,
      title: bill.title,
      payerName: bill.payer_name,
      surcharge: adjustmentFromColumns(bill.surcharge_kind, bill.surcharge_value),
      tax: adjustmentFromColumns(bill.tax_kind, bill.tax_value),
      discount: adjustmentFromColumns(bill.discount_kind, bill.discount_value),
      updatedAt: bill.updated_at,
    },
    participants: participants.data.map((p) => ({
      id: p.id,
      displayName: p.display_name,
      isPaid: p.is_paid,
      createdAt: p.created_at,
    })),
    items: items.data.map((i) => ({ id: i.id, name: i.name, priceCents: i.price_cents, position: i.position })),
    claims: claims.data.map((c) => ({ itemId: c.item_id, participantId: c.participant_id })),
  };
}
