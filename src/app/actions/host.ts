"use server";

import { adjustmentToColumns } from "@/lib/adjustments";
import { BILL_COLUMNS } from "@/lib/bill-snapshot";
import { paymentToColumns } from "@/lib/payment";
import type { Tables, TablesUpdate } from "@/lib/database.types";
import {
  LIMITS,
  addItemSchema,
  itemActionSchema,
  participantActionSchema,
  updateAdjustmentsSchema,
  updateItemSchema,
  updatePaymentSchema,
} from "@/lib/schemas";
import { ActionError, type ActionResult, runAction } from "@/lib/server/action";
import { requireHost } from "@/lib/server/auth";
import { db } from "@/lib/server/supabase";

/** FR-7 host controls. Every action re-checks the host token; the UI hiding buttons is not security. */

const ITEM_RECORD = "id, bill_id, name, price_cents, position, created_at";
type ItemRecord = Pick<Tables<"items">, "id" | "bill_id" | "name" | "price_cents" | "position" | "created_at">;
type BillRecord = Omit<Tables<"bills">, "created_at">;

async function itemCount(billId: string): Promise<number> {
  const { count, error } = await db().from("items").select("*", { count: "exact", head: true }).eq("bill_id", billId);
  if (error) throw error;
  return count ?? 0;
}

async function assertRoomForItem(billId: string) {
  if ((await itemCount(billId)) >= LIMITS.maxItems) {
    throw new ActionError("conflict", `A bill can have at most ${LIMITS.maxItems} items.`);
  }
}

/** Adds an item to the end of the bill. */
export async function addItem(input: unknown): Promise<ActionResult<ItemRecord>> {
  return runAction(addItemSchema, input, async ({ billId, hostToken, name, priceCents }) => {
    await requireHost(billId, hostToken);
    await assertRoomForItem(billId);

    const { data: last, error: lastError } = await db()
      .from("items")
      .select("position")
      .eq("bill_id", billId)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lastError) throw lastError;

    const { data, error } = await db()
      .from("items")
      .insert({ bill_id: billId, name, price_cents: priceCents, position: (last?.position ?? -1) + 1 })
      .select(ITEM_RECORD)
      .single();
    if (error) throw error;
    return data;
  });
}

/** Renames and/or reprices an item. Its claims are kept and re-split at the new price. */
export async function updateItem(input: unknown): Promise<ActionResult<ItemRecord>> {
  return runAction(updateItemSchema, input, async ({ billId, hostToken, itemId, name, priceCents }) => {
    await requireHost(billId, hostToken);

    const patch: TablesUpdate<"items"> = {};
    if (name !== undefined) patch.name = name;
    if (priceCents !== undefined) patch.price_cents = priceCents;
    const { data, error } = await db()
      .from("items")
      .update(patch)
      .eq("id", itemId)
      .eq("bill_id", billId)
      .select(ITEM_RECORD)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new ActionError("not_found", "That item is no longer on this bill.");
    return data;
  });
}

/**
 * Copies an item (e.g. for 3 identical beers) without its claims. The copy keeps the same
 * position, so it sorts straight after the original (ties are broken by created_at).
 */
export async function duplicateItem(input: unknown): Promise<ActionResult<ItemRecord>> {
  return runAction(itemActionSchema, input, async ({ billId, hostToken, itemId }) => {
    await requireHost(billId, hostToken);
    await assertRoomForItem(billId);

    const { data: original, error: readError } = await db()
      .from("items")
      .select("name, price_cents, position")
      .eq("id", itemId)
      .eq("bill_id", billId)
      .maybeSingle();
    if (readError) throw readError;
    if (!original) throw new ActionError("not_found", "That item is no longer on this bill.");

    const { data, error } = await db()
      .from("items")
      .insert({ bill_id: billId, ...original })
      .select(ITEM_RECORD)
      .single();
    if (error) throw error;
    return data;
  });
}

/** Deletes an item and its claims. A bill always keeps at least one item, as at creation. */
export async function deleteItem(input: unknown): Promise<ActionResult<null>> {
  return runAction(itemActionSchema, input, async ({ billId, hostToken, itemId }) => {
    await requireHost(billId, hostToken);
    if ((await itemCount(billId)) <= 1) {
      throw new ActionError("conflict", "A bill needs at least one item. Edit this one instead.");
    }

    const { data, error } = await db()
      .from("items")
      .delete()
      .eq("id", itemId)
      .eq("bill_id", billId)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new ActionError("not_found", "That item is no longer on this bill.");
    return null;
  });
}

/** Changes surcharge, tax and/or discount. An omitted field is left as is; null clears it. */
export async function updateAdjustments(input: unknown): Promise<ActionResult<BillRecord>> {
  return runAction(updateAdjustmentsSchema, input, async ({ billId, hostToken, surcharge, tax, discount }) => {
    await requireHost(billId, hostToken);

    const patch: TablesUpdate<"bills"> = {};
    if (surcharge !== undefined) {
      const c = adjustmentToColumns(surcharge);
      patch.surcharge_kind = c.kind;
      patch.surcharge_value = c.value;
    }
    if (tax !== undefined) {
      const c = adjustmentToColumns(tax);
      patch.tax_kind = c.kind;
      patch.tax_value = c.value;
    }
    if (discount !== undefined) {
      const c = adjustmentToColumns(discount);
      patch.discount_kind = c.kind;
      patch.discount_value = c.value;
    }
    if (Object.keys(patch).length === 0) throw new ActionError("invalid_input", "Nothing to update.");

    const { data, error } = await db().from("bills").update(patch).eq("id", billId).select(BILL_COLUMNS).single();
    if (error) throw error;
    return data;
  });
}

/** How friends pay the host. null clears it. Everyone with the link sees it, live. */
export async function updatePayment(input: unknown): Promise<ActionResult<BillRecord>> {
  return runAction(updatePaymentSchema, input, async ({ billId, hostToken, payment }) => {
    await requireHost(billId, hostToken);
    const columns = paymentToColumns(payment && { payId: payment.payId ?? null, bank: payment.bank ?? null });
    const { data, error } = await db().from("bills").update(columns).eq("id", billId).select(BILL_COLUMNS).single();
    if (error) throw error;
    return data;
  });
}

/** Removes a participant along with their claims and personal link. */
export async function removeParticipant(input: unknown): Promise<ActionResult<null>> {
  return runAction(participantActionSchema, input, async ({ billId, hostToken, participantId }) => {
    await requireHost(billId, hostToken);

    const { data, error } = await db()
      .from("participants")
      .delete()
      .eq("id", participantId)
      .eq("bill_id", billId)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new ActionError("not_found", "That person is no longer on this bill.");
    return null;
  });
}
