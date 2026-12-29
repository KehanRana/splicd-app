/**
 * What a bill link shows when it's pasted into a chat (title, description and the preview
 * card). Only the bill's name, the payer and amounts: never who has joined or what they owe.
 */
import type { BillSnapshot } from "./bill-snapshot";
import { formatBps, formatCents } from "./money";
import { splitBill } from "./split";

export type PreviewLine = { label: string; amount: string; tone?: "warn" | "muted" };

export type BillPreview = {
  title: string;
  description: string;
  card: {
    title: string;
    subtitle: string;
    lines: PreviewLine[];
    total: string;
    status?: PreviewLine;
    cta: string;
  };
};

export const PREVIEW_CTA = "Tap what you had, see what you owe";

export function billPreview(snapshot: BillSnapshot): BillPreview {
  const { bill, items, participants } = snapshot;
  const split = splitBill({ ...bill, ...snapshot });
  const total = formatCents(split.billTotalCents);

  const lines: PreviewLine[] = [
    { label: `${items.length} ${items.length === 1 ? "item" : "items"}`, amount: formatCents(split.itemsSubtotalCents) },
  ];
  if (split.surchargeCents > 0) {
    const pct = bill.surcharge?.kind === "percent" ? ` ${formatBps(bill.surcharge.bps)}` : "";
    lines.push({ label: `Surcharge${pct}`, amount: formatCents(split.surchargeCents) });
  }
  if (split.taxCents > 0) lines.push({ label: "Tax", amount: formatCents(split.taxCents) });
  if (split.discountCents > 0) lines.push({ label: "Discount", amount: `−${formatCents(split.discountCents)}` });

  let status: PreviewLine | undefined;
  if (split.unclaimedTotalCents > 0) status = { label: "Still to claim", amount: formatCents(split.unclaimedTotalCents), tone: "warn" };
  else if (participants.length > 0) status = { label: "Everything’s claimed", amount: "", tone: "muted" };

  return {
    title: bill.title,
    description: `Paid by ${bill.payerName} · ${total}. Tap what you had and see what you owe.`,
    card: { title: bill.title, subtitle: `Paid by ${bill.payerName}`, lines: lines.slice(0, 4), total, status, cta: PREVIEW_CTA },
  };
}

/** The card for the home page and for links to bills that no longer exist. */
export const HOME_PREVIEW: BillPreview["card"] = {
  title: "Split the bill by what everyone had",
  subtitle: "No sign-up, no app to install",
  lines: [
    { label: "Dumplings", amount: "$24.00" },
    { label: "Noodles", amount: "$18.00" },
    { label: "Surcharge 10%", amount: "$4.20" },
  ],
  total: "$46.20",
  cta: "Add the items, share the link",
};
