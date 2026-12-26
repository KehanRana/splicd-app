/** Parsing and formatting for AUD amounts and percentages, without floating-point maths. */

const AUD = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" });

export function formatCents(cents: number): string {
  return AUD.format(cents / 100);
}

/** Formats basis points as a percentage, e.g. 1000 -> "10%", 1250 -> "12.5%". */
export function formatBps(bps: number): string {
  const whole = Math.floor(bps / 100);
  const fraction = String(bps % 100).padStart(2, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}%` : `${whole}%`;
}

/**
 * Parses what someone typed as a dollar amount into integer cents.
 * Accepts "12", "12.5", "12.50", "$1,234.56" and " 12.50 ". Returns null for anything else,
 * including negatives and more than 2 decimal places.
 */
export function parseDollarsToCents(input: string): number | null {
  let cleaned = input.trim().replace(/^\$/, "");
  // Commas are only allowed as thousands separators: "1,234.56", not "12,34".
  if (cleaned.includes(",")) {
    if (!/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(cleaned)) return null;
    cleaned = cleaned.replaceAll(",", "");
  }
  return parseFixedPoint(cleaned);
}

/** Parses a percentage like "10", "12.5" or "12.5%" into basis points. Returns null if invalid. */
export function parsePercentToBps(input: string): number | null {
  return parseFixedPoint(input.trim().replace(/%$/, "").trimEnd());
}

/** Parses a non-negative decimal with up to 2 places into hundredths: "12.5" -> 1250, ".5" -> 50. */
function parseFixedPoint(value: string): number | null {
  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(value);
  if (!match || !/\d/.test(value)) return null;
  const [, whole = "", fraction = ""] = match;
  const hundredths = Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(hundredths) ? hundredths : null;
}
