import "server-only";

import type { z } from "zod";
import type { actorSchema } from "../schemas";
import { ActionError } from "./action";
import { db } from "./supabase";
import { tokenMatchesHash } from "./tokens";

/** True if `hostToken` is the host token for `billId`. */
export async function isHost(billId: string, hostToken: string): Promise<boolean> {
  const { data, error } = await db()
    .from("bill_secrets")
    .select("host_token_hash")
    .eq("bill_id", billId)
    .maybeSingle();
  if (error) throw error;
  return data !== null && tokenMatchesHash(hostToken, data.host_token_hash);
}

/** Throws an "unauthorized" ActionError unless `hostToken` is the host token for `billId`. */
export async function requireHost(billId: string, hostToken: string, message = "Only the host can do that."): Promise<void> {
  if (!(await isHost(billId, hostToken))) throw new ActionError("unauthorized", message);
}

/** True if `token` belongs to `participantId` and that participant is on `billId`. */
export async function isParticipant(billId: string, participantId: string, token: string): Promise<boolean> {
  const [participant, secret] = await Promise.all([
    db().from("participants").select("bill_id").eq("id", participantId).maybeSingle(),
    db().from("participant_secrets").select("token_hash").eq("participant_id", participantId).maybeSingle(),
  ]);
  if (participant.error) throw participant.error;
  if (secret.error) throw secret.error;
  return (
    participant.data?.bill_id === billId &&
    secret.data !== null &&
    tokenMatchesHash(token, secret.data.token_hash)
  );
}

/** Claims can be changed by the participant themself, or by the host for anyone (FR-4). */
export async function canActFor(
  billId: string,
  participantId: string,
  actor: z.infer<typeof actorSchema>,
): Promise<boolean> {
  return actor.role === "host"
    ? isHost(billId, actor.hostToken)
    : isParticipant(billId, participantId, actor.participantToken);
}
