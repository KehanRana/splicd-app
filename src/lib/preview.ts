/**
 * What a bill link shows when it's pasted into a chat (title, description and the preview
 * card). Only the bill's name, the payer and amounts: never who has joined or what they owe.
 */
import type { BillSnapshot } from "./bill-snapshot";
import { formatCents } from "./money";
import { splitBill } from "./split";

/** What the preview card shows: a bill as a "Let's split…" sentence, or the home page. */
export type PreviewCard =
  | { kind: "bill"; title: string; payerName: string; total: string; meta: string; cta: string }
  | { kind: "home"; headline: string; subline: string; cta: string };

export type BillPreview = { title: string; description: string; card: PreviewCard };

export const PREVIEW_CTA = "Tap what you had";

export function billPreview(snapshot: BillSnapshot): BillPreview {
  const { bill, items, participants } = snapshot;
  const split = splitBill({ ...bill, ...snapshot });
  const total = formatCents(split.billTotalCents);

  const meta = [`${items.length} ${items.length === 1 ? "item" : "items"}`];
  if (split.unclaimedTotalCents > 0) meta.push(`${formatCents(split.unclaimedTotalCents)} still to claim`);
  else if (participants.length > 0) meta.push("everything’s claimed");

  return {
    title: bill.title,
    description: `Paid by ${bill.payerName} · ${total}. Tap what you had and see what you owe.`,
    card: { kind: "bill", title: bill.title, payerName: bill.payerName, total, meta: meta.join(" · "), cta: PREVIEW_CTA },
  };
}

/** The card for the home page and for links to bills that no longer exist (DESIGN.md's tagline). */
export const HOME_PREVIEW: PreviewCard = {
  kind: "home",
  headline: "Splitting bills as easily as splitting the dinner.",
  subline: "Zero sign-ups, real-time claiming, no awkward math.",
  cta: "Add the items, share the link",
};
