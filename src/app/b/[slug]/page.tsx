import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { billPreview } from "@/lib/preview";
import { slugSchema } from "@/lib/schemas";
import { getBillSnapshot } from "@/lib/server/bills";
import { BillView } from "./bill-view";

// Bill links are private capability links, so keep them out of search engines.
const robots: Metadata["robots"] = { index: false, follow: false };

/**
 * Title and description for link previews in chats. The preview image comes from
 * opengraph-image.tsx. Chat apps' preview fetchers get these tags in the initial <head>
 * (Next's htmlLimitedBots), even though the page itself streams.
 */
export async function generateMetadata({ params }: PageProps<"/b/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const snapshot = slugSchema.safeParse(slug).success ? await getBillSnapshot(slug) : null;
  if (!snapshot) return { title: "Bill not found", robots };

  const { title, description } = billPreview(snapshot);
  return {
    title,
    description,
    robots,
    openGraph: { title, description, type: "website", siteName: "splicd" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default function BillPage({ params }: PageProps<"/b/[slug]">) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 bg-surface px-5 pb-16 pt-4">
      <Suspense fallback={<BillSkeleton />}>
        <Bill params={params} />
      </Suspense>
    </main>
  );
}

async function Bill({ params }: Pick<PageProps<"/b/[slug]">, "params">) {
  const { slug } = await params;
  if (!slugSchema.safeParse(slug).success) notFound();
  const snapshot = await getBillSnapshot(slug);
  if (!snapshot) notFound();
  return <BillView snapshot={snapshot} />;
}

function BillSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-8" aria-busy="true" aria-label="Loading bill">
      <div className="flex flex-col gap-3">
        <div className="h-8 w-2/3 rounded-lg bg-raised" />
        <div className="h-4 w-1/3 rounded bg-raised" />
      </div>
      <div className="h-24 rounded-xl bg-raised" />
      <div className="flex flex-col gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-20 rounded-xl bg-raised" />
        ))}
      </div>
    </div>
  );
}
