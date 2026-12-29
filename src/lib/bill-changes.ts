/**
 * Applies realtime broadcasts (from the broadcast_bill_change trigger) to a BillSnapshot.
 * Every change is idempotent, so replaying one (an optimistic update followed by its server
 * echo, or events buffered during a refetch) is harmless.
 */
import { z } from "zod";
import {
  type BillSnapshot,
  billFromRow,
  claimFromRow,
  itemFromRow,
  participantFromRow,
  sortItems,
  sortParticipants,
} from "./bill-snapshot";

const op = z.enum(["INSERT", "UPDATE", "DELETE"]);
const kind = z.enum(["fixed", "percent"]);

const billRecord = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  payer_name: z.string(),
  surcharge_kind: kind,
  surcharge_value: z.number(),
  tax_kind: kind,
  tax_value: z.number(),
  discount_kind: kind,
  discount_value: z.number(),
  // Optional so a broadcast from before the payment migration still parses.
  payid: z.string().nullish(),
  bank_bsb: z.string().nullish(),
  bank_account_number: z.string().nullish(),
  bank_account_name: z.string().nullish(),
  updated_at: z.string(),
});
const participantRecord = z.object({
  id: z.string(),
  bill_id: z.string(),
  display_name: z.string(),
  is_paid: z.boolean(),
  created_at: z.string(),
});
const itemRecord = z.object({
  id: z.string(),
  bill_id: z.string(),
  name: z.string(),
  price_cents: z.number(),
  position: z.number(),
  created_at: z.string(),
});
const claimRecord = z.object({ item_id: z.string(), participant_id: z.string(), bill_id: z.string() });

export const billChangeSchema = z.discriminatedUnion("table", [
  z.object({ table: z.literal("bills"), op, record: billRecord }),
  z.object({ table: z.literal("participants"), op, record: participantRecord }),
  z.object({ table: z.literal("items"), op, record: itemRecord }),
  z.object({ table: z.literal("item_claims"), op, record: claimRecord }),
]);

export type BillChange = z.infer<typeof billChangeSchema>;

/** Validates a broadcast payload. Returns null for anything unexpected so a bad message can't crash the page. */
export function parseBillChange(payload: unknown): BillChange | null {
  const parsed = billChangeSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

export function applyBillChange(snapshot: BillSnapshot, change: BillChange): BillSnapshot {
  const billId = snapshot.bill.id;

  switch (change.table) {
    case "bills": {
      // A deleted bill is handled by the caller; there is nothing left to show.
      if (change.record.id !== billId || change.op === "DELETE") return snapshot;
      const r = change.record;
      return {
        ...snapshot,
        bill: billFromRow({
          ...r,
          payid: r.payid ?? null,
          bank_bsb: r.bank_bsb ?? null,
          bank_account_number: r.bank_account_number ?? null,
          bank_account_name: r.bank_account_name ?? null,
        }),
      };
    }

    case "participants": {
      if (change.record.bill_id !== billId) return snapshot;
      const id = change.record.id;
      const others = snapshot.participants.filter((p) => p.id !== id);
      if (change.op === "DELETE") {
        return {
          ...snapshot,
          participants: others,
          claims: snapshot.claims.filter((c) => c.participantId !== id),
        };
      }
      return { ...snapshot, participants: sortParticipants([...others, participantFromRow(change.record)]) };
    }

    case "items": {
      if (change.record.bill_id !== billId) return snapshot;
      const id = change.record.id;
      const others = snapshot.items.filter((i) => i.id !== id);
      if (change.op === "DELETE") {
        return { ...snapshot, items: others, claims: snapshot.claims.filter((c) => c.itemId !== id) };
      }
      return { ...snapshot, items: sortItems([...others, itemFromRow(change.record)]) };
    }

    case "item_claims": {
      if (change.record.bill_id !== billId) return snapshot;
      const claim = claimFromRow(change.record);
      const others = snapshot.claims.filter(
        (c) => !(c.itemId === claim.itemId && c.participantId === claim.participantId),
      );
      if (change.op === "DELETE") {
        return others.length === snapshot.claims.length ? snapshot : { ...snapshot, claims: others };
      }
      return others.length < snapshot.claims.length ? snapshot : { ...snapshot, claims: [...others, claim] };
    }
  }
}
