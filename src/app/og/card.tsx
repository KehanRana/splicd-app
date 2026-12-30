import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { PreviewCard } from "@/lib/preview";

/**
 * The link-preview card shown when a splicd link is pasted into a chat (DESIGN.md): black on
 * white, the bill as a "Let's split…" sentence with its values in cobalt, and a cobalt circle.
 */

export const OG_SIZE = { width: 1200, height: 630 };

// Fonts don't depend on the request, so load them once per server instance.
const fontFile = (name: string) => readFile(join(process.cwd(), "assets/fonts", name));
const fonts = Promise.all([fontFile("PlusJakartaSans-Regular.woff"), fontFile("PlusJakartaSans-Bold.woff")]);

// DESIGN.md's light palette. Previews are always light: chat apps show them on their own
// backgrounds, and black on white reads on all of them.
const C = { surface: "#ffffff", muted: "#f0ece6", ink: "#111111", inkMuted: "#7a7570", accent: "#1a4bff" };

type Word = { text: string; accent?: boolean };

/** Cuts long text at the last whole word that fits. */
function shorten(text: string, max: number) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max / 2 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

const words = (text: string, accent = false): Word[] =>
  text
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => ({ text: t, accent }));

/**
 * The image renderer can't flow mixed styles inline, so the sentence is laid out word by word
 * and wraps like ordinary text.
 */
function Sentence({ parts, size }: { parts: Word[]; size: number }) {
  return (
    // Narrow enough to stay clear of the cobalt circle in the top-right corner.
    <div style={{ display: "flex", flexWrap: "wrap", columnGap: size * 0.26, rowGap: size * 0.08, maxWidth: 780 }}>
      {parts.map((w, i) => (
        <span
          key={i}
          style={{ fontSize: size, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.1, color: w.accent ? C.accent : C.ink }}
        >
          {w.text}
        </span>
      ))}
    </div>
  );
}

export async function renderCard(card: PreviewCard) {
  const [regular, bold] = await fonts;

  const parts =
    card.kind === "bill"
      ? [
          ...words("Let’s split"),
          ...words(shorten(card.title, 48), true),
          ...words(`paid by ${shorten(card.payerName, 24)} for`),
          { text: card.total, accent: true },
        ]
      : words(card.headline);
  const length = parts.reduce((n, w) => n + w.text.length + 1, 0);
  const size = length > 70 ? 60 : length > 48 ? 68 : 80;
  const meta = card.kind === "bill" ? card.meta : card.subline;

  return new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: C.surface,
          fontFamily: "Plus Jakarta Sans",
          color: C.ink,
          overflow: "hidden",
        }}
      >
        {/* The cobalt circle from DESIGN.md's mockup, mostly off the top-right corner. */}
        <div
          style={{ position: "absolute", top: -170, right: -110, width: 420, height: 420, borderRadius: 9999, background: C.accent }}
        />

        <div style={{ fontSize: 36, fontWeight: 700, letterSpacing: "-0.02em" }}>splicd</div>

        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <Sentence parts={parts} size={size} />
          <div style={{ fontSize: 30, color: C.inkMuted }}>{meta}</div>
        </div>

        {/* The app's main button: a muted pill with the round cobalt arrow. */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 20,
            alignSelf: "flex-start",
            padding: "10px 36px 10px 10px",
            borderRadius: 9999,
            background: C.muted,
            fontSize: 30,
            fontWeight: 700,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 64,
              height: 64,
              borderRadius: 9999,
              background: C.accent,
            }}
          >
            <svg
              width="30"
              height="30"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#ffffff"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 12h14" />
              <path d="m12 5 7 7-7 7" />
            </svg>
          </div>
          {card.cta}
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [
        { name: "Plus Jakarta Sans", data: regular, weight: 400, style: "normal" },
        { name: "Plus Jakarta Sans", data: bold, weight: 700, style: "normal" },
      ],
      // Shown in chats long after the bill changes; let crawlers and CDNs refresh it hourly.
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=3600" },
    },
  );
}
