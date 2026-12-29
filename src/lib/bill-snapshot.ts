/**
 * The client-side shape of a bill, plus the row mappers shared by the server loader and the
 * realtime reducer so both always produce identical data.
 */
import { adjustmentFromColumns } from "./adjustments";
import type { Tables } from "./database.types";
import { type PaymentDetails, paymentFromColumns } from "./payment";
import type { Adjustment } from "./split";

export interface SnapshotBill {
  id: string;
  slug: string;
  title: string;
  payerName: string;
  surcharge: Adjustment | null;
  tax: Adjustment | null;
  discount: Adjustment | null;
  /** How friends pay the host, if they've said. Visible to everyone with the link. */
  payment: PaymentDetails | null;
  updatedAt: string;
}
export interface SnapshotParticipant {
  id: string;
  displayName: string;
  isPaid: boolean;
  createdAt: string;
}
export interface SnapshotItem {
  id: string;
  name: string;
  priceCents: number;
  position: number;
  createdAt: string;
}
export interface SnapshotClaim {
  itemId: string;
  participantId: string;
}

/** Everything a bill page needs. Never contains secrets. The shape plugs straight into splitBill(). */
export interface BillSnapshot {
  bill: SnapshotBill;
  participants: SnapshotParticipant[];
  items: SnapshotItem[];
  claims: SnapshotClaim[];
}

export const BILL_COLUMNS =
  "id, slug, title, payer_name, surcharge_kind, surcharge_value, tax_kind, tax_value, discount_kind, discount_value, payid, bank_bsb, bank_account_number, bank_account_name, updated_at";
export const PARTICIPANT_COLUMNS = "id, display_name, is_paid, created_at";
export const ITEM_COLUMNS = "id, name, price_cents, position, created_at";
export const CLAIM_COLUMNS = "item_id, participant_id";

type BillRow = Pick<
  Tables<"bills">,
  | "id"
  | "slug"
  | "title"
  | "payer_name"
  | "surcharge_kind"
  | "surcharge_value"
  | "tax_kind"
  | "tax_value"
  | "discount_kind"
  | "discount_value"
  | "payid"
  | "bank_bsb"
  | "bank_account_number"
  | "bank_account_name"
  | "updated_at"
>;
type ParticipantRow = Pick<Tables<"participants">, "id" | "display_name" | "is_paid" | "created_at">;
type ItemRow = Pick<Tables<"items">, "id" | "name" | "price_cents" | "position" | "created_at">;
type ClaimRow = Pick<Tables<"item_claims">, "item_id" | "participant_id">;

export function billFromRow(row: BillRow): SnapshotBill {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    payerName: row.payer_name,
    surcharge: adjustmentFromColumns(row.surcharge_kind, row.surcharge_value),
    tax: adjustmentFromColumns(row.tax_kind, row.tax_value),
    discount: adjustmentFromColumns(row.discount_kind, row.discount_value),
    payment: paymentFromColumns(row),
    updatedAt: row.updated_at,
  };
}

export function participantFromRow(row: ParticipantRow): SnapshotParticipant {
  return { id: row.id, displayName: row.display_name, isPaid: row.is_paid, createdAt: row.created_at };
}

export function itemFromRow(row: ItemRow): SnapshotItem {
  return { id: row.id, name: row.name, priceCents: row.price_cents, position: row.position, createdAt: row.created_at };
}

export function claimFromRow(row: ClaimRow): SnapshotClaim {
  return { itemId: row.item_id, participantId: row.participant_id };
}

// Same order as the server queries. Participant order decides who gets leftover cents and item
// order rotates it, so every device must sort identically.
const byTimeThenId = (a: { createdAt: string; id: string }, b: { createdAt: string; id: string }) =>
  Date.parse(a.createdAt) - Date.parse(b.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function sortParticipants(list: SnapshotParticipant[]): SnapshotParticipant[] {
  return [...list].sort(byTimeThenId);
}

export function sortItems(list: SnapshotItem[]): SnapshotItem[] {
  return [...list].sort((a, b) => a.position - b.position || byTimeThenId(a, b));
}
