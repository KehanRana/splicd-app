/**
 * Zod schemas for every mutation payload. Limits mirror the database checks in
 * supabase/migrations, so bad input is rejected with a friendly message before it gets there.
 */
import { z } from "zod";
import { normalizeAccountNumber, normalizeBsb, normalizePayId } from "./payment";
import type { Adjustment } from "./split";

export const LIMITS = {
  titleMax: 80,
  nameMax: 40,
  itemNameMax: 80,
  maxItems: 100,
  maxParticipants: 50,
  /** $100,000.00. */
  maxCents: 10_000_000,
  /** 100%. */
  maxBps: 10_000,
} as const;

const text = (max: number) =>
  z.string().trim().min(1, "Required").max(max, `Must be ${max} characters or fewer`);

export const idSchema = z.uuid({ message: "Invalid id" });
export const slugSchema = z.string().regex(/^[0-9A-Za-z]{8,24}$/, "Invalid bill link");
/** 32 random bytes as base64url, as produced by generateToken(). */
export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Invalid token");

export const centsSchema = z
  .int({ message: "Amount must be whole cents" })
  .min(0, "Amount can't be negative")
  .max(LIMITS.maxCents, "Amount is too large");

export const adjustmentSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("fixed"), cents: centsSchema }),
  z.object({
    kind: z.literal("percent"),
    bps: z.int().min(0, "Percentage can't be negative").max(LIMITS.maxBps, "Percentage can't be over 100%"),
  }),
]) satisfies z.ZodType<Adjustment>;

/** null or omitted means "no adjustment". */
const optionalAdjustment = adjustmentSchema.nullable().optional();

export const itemInputSchema = z.object({
  name: text(LIMITS.itemNameMax),
  priceCents: centsSchema,
});

/** How friends pay the host. Values come back normalised (digits only, lower-case email). */
export const paymentSchema = z.object({
  payId: z
    .string()
    .refine((v) => normalizePayId(v) !== null, "Enter an email, Australian mobile or ABN")
    .transform((v) => normalizePayId(v)!)
    .nullable()
    .optional(),
  bank: z
    .object({
      bsb: z
        .string()
        .refine((v) => normalizeBsb(v) !== null, "A BSB has 6 digits, like 062-000")
        .transform((v) => normalizeBsb(v)!),
      accountNumber: z
        .string()
        .refine((v) => normalizeAccountNumber(v) !== null, "An account number has 4 to 10 digits")
        .transform((v) => normalizeAccountNumber(v)!),
      accountName: text(60),
    })
    .nullable()
    .optional(),
});

// Bill creation (FR-1) -----------------------------------------------------------------------

export const createBillSchema = z.object({
  title: text(LIMITS.titleMax),
  payerName: text(LIMITS.nameMax),
  items: z
    .array(itemInputSchema)
    .min(1, "Add at least one item")
    .max(LIMITS.maxItems, `A bill can have at most ${LIMITS.maxItems} items`),
  surcharge: optionalAdjustment,
  tax: optionalAdjustment,
  discount: optionalAdjustment,
  payment: paymentSchema.nullable().optional(),
});

// Participants and claims (FR-3, FR-4) -------------------------------------------------------

export const joinBillSchema = z.object({
  billId: idSchema,
  displayName: text(LIMITS.nameMax),
});

/** Who is making a claim change: the participant themself, or the host on their behalf. */
export const actorSchema = z.discriminatedUnion("role", [
  z.object({ role: z.literal("participant"), participantToken: tokenSchema }),
  z.object({ role: z.literal("host"), hostToken: tokenSchema }),
]);

export const setClaimSchema = z.object({
  billId: idSchema,
  itemId: idSchema,
  participantId: idSchema,
  claimed: z.boolean(),
  actor: actorSchema,
});

// Host-only actions (FR-7, FR-8, FR-9) -------------------------------------------------------

export const hostAuthSchema = z.object({ billId: idSchema, hostToken: tokenSchema });

export const addItemSchema = hostAuthSchema.extend(itemInputSchema.shape);

export const updateItemSchema = hostAuthSchema
  .extend({
    itemId: idSchema,
    name: text(LIMITS.itemNameMax).optional(),
    priceCents: centsSchema.optional(),
  })
  .refine((v) => v.name !== undefined || v.priceCents !== undefined, "Nothing to update");

export const itemActionSchema = hostAuthSchema.extend({ itemId: idSchema });

export const updateAdjustmentsSchema = hostAuthSchema.extend({
  surcharge: optionalAdjustment,
  tax: optionalAdjustment,
  discount: optionalAdjustment,
});

export const participantActionSchema = hostAuthSchema.extend({ participantId: idSchema });

/** null clears the payment details. */
export const updatePaymentSchema = hostAuthSchema.extend({ payment: paymentSchema.nullable() });

export const setPaidSchema = participantActionSchema.extend({ isPaid: z.boolean() });

export type CreateBillInput = z.infer<typeof createBillSchema>;
export type JoinBillInput = z.infer<typeof joinBillSchema>;
export type SetClaimInput = z.infer<typeof setClaimSchema>;
export type AddItemInput = z.infer<typeof addItemSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
export type ItemActionInput = z.infer<typeof itemActionSchema>;
export type UpdateAdjustmentsInput = z.infer<typeof updateAdjustmentsSchema>;
export type ParticipantActionInput = z.infer<typeof participantActionSchema>;
export type SetPaidInput = z.infer<typeof setPaidSchema>;
