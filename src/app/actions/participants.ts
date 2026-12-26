"use server";

import { LIMITS, joinBillSchema, participantActionSchema, setClaimSchema, setPaidSchema } from "@/lib/schemas";
import { ActionError, type ActionResult, runAction } from "@/lib/server/action";
import { canActFor, isHost } from "@/lib/server/auth";
import { db } from "@/lib/server/supabase";
import { generateToken, hashToken } from "@/lib/server/tokens";

const PG_UNIQUE_VIOLATION = "23505";
const PG_FOREIGN_KEY_VIOLATION = "23503";

/** The participant row as broadcast by the realtime trigger, so the client can apply it straight away. */
type JoinedParticipant = { id: string; bill_id: string; display_name: string; is_paid: boolean; created_at: string };

/** Flow B: adds a named participant and returns their secret token. Only the token's hash is stored. */
export async function joinBill(
  input: unknown,
): Promise<ActionResult<{ participant: JoinedParticipant; token: string }>> {
  return runAction(joinBillSchema, input, async ({ billId, displayName }) => {
    const { count, error: countError } = await db()
      .from("participants")
      .select("*", { count: "exact", head: true })
      .eq("bill_id", billId);
    if (countError) throw countError;
    if ((count ?? 0) >= LIMITS.maxParticipants) {
      throw new ActionError("conflict", `This bill already has ${LIMITS.maxParticipants} people on it.`);
    }

    const { data: participant, error } = await db()
      .from("participants")
      .insert({ bill_id: billId, display_name: displayName })
      .select("id, bill_id, display_name, is_paid, created_at")
      .single();
    if (error?.code === PG_UNIQUE_VIOLATION) {
      throw new ActionError(
        "conflict",
        `Someone called “${displayName}” has already joined. If that's you, open your personal link, or ask the host for a new one. Otherwise, pick a different name.`,
      );
    }
    if (error?.code === PG_FOREIGN_KEY_VIOLATION) throw new ActionError("not_found", "This bill no longer exists.");
    if (error) throw error;

    const token = generateToken();
    const { error: secretError } = await db()
      .from("participant_secrets")
      .insert({ participant_id: participant.id, token_hash: hashToken(token) });
    if (secretError) {
      // Without a secret nobody could ever act as this participant, so undo the join.
      await db().from("participants").delete().eq("id", participant.id);
      throw secretError;
    }
    return { participant, token };
  });
}

/** FR-4: claim or unclaim an item. Allowed for the participant themself, or the host for anyone. */
export async function setClaim(input: unknown): Promise<ActionResult<null>> {
  return runAction(setClaimSchema, input, async ({ billId, itemId, participantId, claimed, actor }) => {
    if (!(await canActFor(billId, participantId, actor))) {
      throw new ActionError("unauthorized", "You can only change your own items.");
    }

    // The composite foreign keys reject an item or participant from another bill.
    const { error } = claimed
      ? await db()
          .from("item_claims")
          .upsert(
            { item_id: itemId, participant_id: participantId, bill_id: billId },
            { onConflict: "item_id,participant_id", ignoreDuplicates: true },
          )
      : await db()
          .from("item_claims")
          .delete()
          .eq("item_id", itemId)
          .eq("participant_id", participantId)
          .eq("bill_id", billId);
    if (error) throw error;
    return null;
  });
}

/** FR-8, host only: marks a participant as paid or unpaid. The change broadcasts to everyone. */
export async function setPaid(input: unknown): Promise<ActionResult<null>> {
  return runAction(setPaidSchema, input, async ({ billId, hostToken, participantId, isPaid }) => {
    if (!(await isHost(billId, hostToken))) throw new ActionError("unauthorized", "Only the host can mark people as paid.");

    const { data, error } = await db()
      .from("participants")
      .update({ is_paid: isPaid })
      .eq("id", participantId)
      .eq("bill_id", billId)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new ActionError("not_found", "That person is no longer on this bill.");
    return null;
  });
}

/**
 * Host only: replaces a participant's token and returns a new one for their personal link.
 * The old link stops working, which also locks out a device the participant no longer uses.
 */
export async function reissueParticipantLink(
  input: unknown,
): Promise<ActionResult<{ participantId: string; token: string }>> {
  return runAction(participantActionSchema, input, async ({ billId, hostToken, participantId }) => {
    if (!(await isHost(billId, hostToken))) throw new ActionError("unauthorized", "Only the host can do that.");

    const { data: participant, error } = await db()
      .from("participants")
      .select("id")
      .eq("id", participantId)
      .eq("bill_id", billId)
      .maybeSingle();
    if (error) throw error;
    if (!participant) throw new ActionError("not_found", "That person is no longer on this bill.");

    const token = generateToken();
    const { error: updateError } = await db()
      .from("participant_secrets")
      .upsert({ participant_id: participantId, token_hash: hashToken(token) });
    if (updateError) throw updateError;
    return { participantId, token };
  });
}
