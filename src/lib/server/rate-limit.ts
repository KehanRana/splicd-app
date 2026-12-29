import "server-only";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { ActionError } from "./action";
import { db } from "./supabase";

/**
 * Rate limits for the server actions anyone can call without a token. Everything else needs
 * a 256-bit host or participant token, and bill slugs can't be guessed.
 */
type Rule = { scope: "ip" | "global"; limit: number; windowSeconds: number; message: string };

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

export const RATE_LIMITS = {
  createBill: [
    { scope: "ip", limit: 5, windowSeconds: MINUTE, message: "You're creating bills very quickly. Wait a minute and try again." },
    { scope: "ip", limit: 30, windowSeconds: DAY, message: "You've created a lot of bills today. Try again tomorrow." },
    // Keeps a flood from filling the free Supabase database.
    { scope: "global", limit: 2000, windowSeconds: DAY, message: "splicd is very busy right now. Please try again later." },
  ],
  joinBill: [
    { scope: "ip", limit: 20, windowSeconds: 10 * MINUTE, message: "Too many joins from this device. Wait a few minutes and try again." },
  ],
} satisfies Record<string, Rule[]>;

/**
 * Groups addresses the way a single user can rotate them: IPv4 as is, IPv6 by its /64 prefix
 * (one home or phone usually gets a whole /64).
 */
export function ipBucket(ip: string): string {
  const address = ip.trim().toLowerCase();
  if (!address.includes(":")) return address;
  if (address.startsWith("::ffff:") && address.includes(".")) return address.slice(7); // IPv4-mapped

  const [head, tail = ""] = address.split("::");
  const headParts = head ? head.split(":") : [];
  const tailParts = tail ? tail.split(":") : [];
  const missing = address.includes("::") ? 8 - headParts.length - tailParts.length : 0;
  const groups = [...headParts, ...Array(Math.max(missing, 0)).fill("0"), ...tailParts];
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}

/**
 * The caller's IP. On Vercel these headers are set by the platform and can't be spoofed by the
 * client. If you self-host without a proxy that sets them, a client could fake them.
 */
async function clientIp(): Promise<string> {
  try {
    const h = await headers();
    return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  } catch {
    // Outside a request (e.g. scripts and tests).
    return "unknown";
  }
}

/** Throws a "rate_limited" ActionError if any rule for `action` is exceeded. Fails open if the check itself errors. */
export async function enforceRateLimit(action: keyof typeof RATE_LIMITS): Promise<void> {
  const rules: Rule[] = RATE_LIMITS[action];
  const who = createHash("sha256").update(ipBucket(await clientIp())).digest("hex").slice(0, 32);

  const results = await Promise.all(
    rules.map(async (rule) => {
      const key = `${action}:${rule.scope === "ip" ? who : "all"}:${rule.windowSeconds}`;
      const { data, error } = await db().rpc("hit_rate_limit", {
        p_key: key,
        p_limit: rule.limit,
        p_window_seconds: rule.windowSeconds,
      });
      if (error) {
        // A broken limiter shouldn't take the app down with it.
        console.error("Rate limit check failed", error);
        return true;
      }
      return data;
    }),
  );

  const blocked = rules.find((_, i) => !results[i]);
  if (blocked) throw new ActionError("rate_limited", blocked.message);
}
