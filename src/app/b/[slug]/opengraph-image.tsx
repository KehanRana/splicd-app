import { renderCard, OG_SIZE } from "@/app/og/card";
import { HOME_PREVIEW, billPreview } from "@/lib/preview";
import { slugSchema } from "@/lib/schemas";
import { getBillSnapshot } from "@/lib/server/bills";

export const alt = "A splicd bill: its total and how much is still to claim";
export const size = OG_SIZE;
export const contentType = "image/png";

/** The preview card for a bill link pasted into a chat. Unknown bills get the generic card. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const snapshot = slugSchema.safeParse(slug).success ? await getBillSnapshot(slug) : null;
  return renderCard(snapshot ? billPreview(snapshot).card : HOME_PREVIEW);
}
