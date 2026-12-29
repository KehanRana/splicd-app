import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

/**
 * The link-preview card shown when a splicd link is pasted into a chat: the bill's name on
 * the left, its totals printed on a docket on the right, like the app's own summary.
 */

export const OG_SIZE = { width: 1200, height: 630 };

// Fonts don't depend on the request, so load them once per server instance.
const fontFile = (name: string) => readFile(join(process.cwd(), "assets/fonts", name));
const fonts = Promise.all([fontFile("Geist-Regular.ttf"), fontFile("Geist-Medium.ttf"), fontFile("GeistMono-Medium.ttf")]);

// The app's light palette (src/app/globals.css). Previews are always light: chat apps show
// them on their own backgrounds, and a white docket reads on both.
const C = {
  page: "#f4f4f5",
  paper: "#ffffff",
  ink: "#171717",
  ink2: "#525252",
  ink3: "#737373",
  accent: "#047857",
  warn: "#b45309",
  line: "rgba(23, 23, 23, 0.16)",
};

export type CardLine = { label: string; amount: string; tone?: "warn" | "muted" };

export type CardContent = {
  title: string;
  subtitle: string;
  lines: CardLine[];
  total: string;
  /** A line under the total, e.g. how much is still unclaimed. */
  status?: CardLine;
  cta: string;
};

const DOCKET_WIDTH = 400;
const TOOTH = 16; // DOCKET_WIDTH must be a multiple of this.
const LINE_HEIGHT = 44;

/** A rectangle with a torn (zigzag) top and bottom edge, as an SVG path. */
function docketPath(width: number, height: number) {
  const half = TOOTH / 2;
  let d = `M0 ${half}`;
  for (let x = 0; x < width; x += TOOTH) d += ` L${x + half} 0 L${x + TOOTH} ${half}`;
  d += ` L${width} ${height - half}`;
  for (let x = width; x > 0; x -= TOOTH) d += ` L${x - half} ${height} L${x - TOOTH} ${height - half}`;
  return `${d} Z`;
}

/** Cuts long text at the last whole word that fits. */
function shorten(text: string, max: number) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max / 2 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

const toneColor = (tone?: CardLine["tone"]) => (tone === "warn" ? C.warn : tone === "muted" ? C.ink3 : C.ink2);

export async function renderCard(content: CardContent) {
  const [regular, medium, mono] = await fonts;
  const title = shorten(content.title, 60);
  const titleSize = title.length > 40 ? 56 : title.length > 22 ? 64 : 76;

  const docketHeight = 48 + content.lines.length * LINE_HEIGHT + 32 + 56 + (content.status ? LINE_HEIGHT : 0) + 40;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          gap: 64,
          padding: "64px 72px",
          background: C.page,
          fontFamily: "Geist",
          color: C.ink,
        }}
      >
        <div style={{ flex: 1, height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div style={{ fontSize: 32, fontWeight: 500 }}>splicd</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={{ fontSize: titleSize, fontWeight: 500, lineHeight: 1.08, letterSpacing: "-0.02em" }}>{title}</div>
            <div style={{ fontSize: 32, color: C.ink2 }}>{shorten(content.subtitle, 48)}</div>
          </div>
          <div style={{ fontSize: 30, fontWeight: 500, color: C.accent }}>{content.cta}</div>
        </div>

        <div style={{ position: "relative", display: "flex", width: DOCKET_WIDTH, height: docketHeight }}>
          <svg
            width={DOCKET_WIDTH}
            height={docketHeight}
            viewBox={`0 0 ${DOCKET_WIDTH} ${docketHeight}`}
            style={{ position: "absolute", top: 0, left: 0 }}
          >
            <path d={docketPath(DOCKET_WIDTH, docketHeight)} fill={C.paper} stroke={C.line} strokeWidth={2} />
          </svg>
          <div
            style={{
              // The image renderer doesn't support `inset`, so size the box explicitly.
              position: "absolute",
              top: 0,
              left: 0,
              width: DOCKET_WIDTH,
              height: docketHeight,
              display: "flex",
              flexDirection: "column",
              padding: "48px 36px 40px",
              fontFamily: "Geist Mono",
              fontSize: 26,
            }}
          >
            {content.lines.map((line, i) => (
              <div
                key={i}
                style={{ display: "flex", justifyContent: "space-between", gap: 24, height: LINE_HEIGHT, color: toneColor(line.tone) }}
              >
                <span style={{ fontFamily: "Geist" }}>{line.label}</span>
                <span>{line.amount}</span>
              </div>
            ))}
            <div style={{ display: "flex", borderTop: `2px dashed ${C.line}`, marginTop: 8, marginBottom: 24 }} />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", height: 56, fontSize: 38 }}>
              <span style={{ fontFamily: "Geist", fontWeight: 500, fontSize: 32 }}>Total</span>
              <span style={{ fontWeight: 500 }}>{content.total}</span>
            </div>
            {content.status && (
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 24,
                  height: LINE_HEIGHT,
                  alignItems: "flex-end",
                  color: toneColor(content.status.tone),
                }}
              >
                <span style={{ fontFamily: "Geist" }}>{content.status.label}</span>
                <span>{content.status.amount}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [
        { name: "Geist", data: regular, weight: 400, style: "normal" },
        { name: "Geist", data: medium, weight: 500, style: "normal" },
        { name: "Geist Mono", data: mono, weight: 500, style: "normal" },
      ],
      // Shown in chats long after the bill changes; let crawlers and CDNs refresh it hourly.
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=3600" },
    },
  );
}
