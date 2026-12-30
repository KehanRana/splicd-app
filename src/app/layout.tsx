import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { FeedbackProvider } from "./feedback";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

/** The site's own address, so preview image URLs are absolute (chat apps require that). */
function siteUrl(): URL {
  const env = process.env;
  if (env.NEXT_PUBLIC_SITE_URL) return new URL(env.NEXT_PUBLIC_SITE_URL);
  if (env.VERCEL_ENV === "production" && env.VERCEL_PROJECT_PRODUCTION_URL) {
    return new URL(`https://${env.VERCEL_PROJECT_PRODUCTION_URL}`);
  }
  if (env.VERCEL_URL) return new URL(`https://${env.VERCEL_URL}`);
  return new URL(`http://localhost:${env.PORT ?? 3000}`);
}

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: { default: "splicd", template: "%s · splicd" },
  openGraph: { siteName: "splicd", type: "website" },
  twitter: { card: "summary_large_image" },
  description: "Split a bill with friends in seconds. Share a link, tap what you had, see what you owe.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en-AU"
      className={`${jakarta.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <FeedbackProvider>{children}</FeedbackProvider>
      </body>
    </html>
  );
}
