"use server";

import { z } from "zod";
import { adjustmentToColumns } from "@/lib/adjustments";
import type { BillSummary } from "@/lib/bill-summary";
import { paymentToColumns } from "@/lib/payment";
import { createBillSchema, hostAuthSchema, slugSchema } from "@/lib/schemas";
import { type ActionResult, runAction } from "@/lib/server/action";
import { isHost } from "@/lib/server/auth";
import { type BillSnapshot, getBillSnapshot, getBillSummaries } from "@/lib/server/bills";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { db } from "@/lib/server/supabase";
import { generateSlug, generateToken, hashToken } from "@/lib/server/tokens";

const SLUG_ATTEMPTS = 3;

/** Flow A: creates a bill and returns its slug plus the host token. Only the token's hash is stored. */
export async function createBill(input: unknown): Promise<ActionResult<{ slug: string; hostToken: string }>> {
  return runAction(createBillSchema, input, async (data) => {
    await enforceRateLimit("createBill");
    const hostToken = generateToken();
    const surcharge = adjustmentToColumns(data.surcharge);
    const tax = adjustmentToColumns(data.tax);
    const discount = adjustmentToColumns(data.discount);
    const payment = paymentToColumns(data.payment && { payId: data.payment.payId ?? null, bank: data.payment.bank ?? null });

    // A slug collision is astronomically unlikely (62^10), but retry rather than fail if it happens.
    for (let attempt = 0; attempt < SLUG_ATTEMPTS; attempt++) {
      const slug = generateSlug();
      const { error } = await db().rpc("create_bill", {
        p_slug: slug,
        p_title: data.title,
        p_payer_name: data.payerName,
        p_host_token_hash: hashToken(hostToken),
        p_items: data.items.map((item) => ({ name: item.name, price_cents: item.priceCents })),
        p_surcharge_kind: surcharge.kind,
        p_surcharge_value: surcharge.value,
        p_tax_kind: tax.kind,
        p_tax_value: tax.value,
        p_discount_kind: discount.kind,
        p_discount_value: discount.value,
        p_payid: payment.payid ?? undefined,
        p_bank_bsb: payment.bank_bsb ?? undefined,
        p_bank_account_number: payment.bank_account_number ?? undefined,
        p_bank_account_name: payment.bank_account_name ?? undefined,
      });
      if (!error) return { slug, hostToken };
      if (!(error.code === "23505" && error.message.includes("bills_slug_key"))) throw error;
    }
    throw new Error("Could not generate a unique bill slug");
  });
}

/**
 * Fresh copy of a bill for the live page: on (re)subscribe and when the tab wakes up.
 * Public, like the page itself: knowing the slug is what grants access.
 */
export async function refreshBill(input: unknown): Promise<ActionResult<BillSnapshot | null>> {
  return runAction(z.object({ slug: slugSchema }), input, ({ slug }) => getBillSnapshot(slug));
}

/**
 * Summaries for the "Your bills" list on the home page. Public, like the bill pages: the
 * device already holds each slug, and the summaries name no participants.
 */
export async function listBills(input: unknown): Promise<ActionResult<BillSummary[]>> {
  return runAction(z.object({ slugs: z.array(slugSchema).max(50) }), input, ({ slugs }) => getBillSummaries(slugs));
}

/** Lets the page tell a valid host link from a stale or mistyped one (FR-10). */
export async function checkHostToken(input: unknown): Promise<ActionResult<{ isHost: boolean }>> {
  return runAction(hostAuthSchema, input, async ({ billId, hostToken }) => ({
    isHost: await isHost(billId, hostToken),
  }));
}
